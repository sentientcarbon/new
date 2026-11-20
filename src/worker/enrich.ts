/**
 * AI enrichment: a short summary and keywords for a page, generated with Workers AI
 * and cached in KV so each page version is only sent to the model once per TTL.
 */
import type { Page } from "../content/pages.ts";
import type { Enrichment } from "./formats.ts";

const MIN_TTL_SECONDS = 60; // the KV minimum

export interface EnrichmentResult extends Enrichment {
  slug: string;
  model: string;
  cached: boolean;
  generatedAt: string;
}

/** Short, stable hash of the page text, so edited pages get a fresh summary. */
async function contentHash(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest).slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function cacheTtl(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isFinite(n) && n >= MIN_TTL_SECONDS ? Math.floor(n) : 3600;
}

/** Pulls {summary, keywords} out of whatever the model returned. */
export function parseModelOutput(output: unknown): Enrichment {
  const raw = (output as { response?: unknown } | null)?.response ?? output;
  let data: unknown = raw;
  if (typeof raw === "string") {
    const json = raw.match(/\{[\s\S]*\}/);
    try {
      data = json ? JSON.parse(json[0]) : null;
    } catch {
      data = null;
    }
    if (!data) return { summary: raw.trim(), keywords: [] };
  }
  const obj = (data ?? {}) as { summary?: unknown; keywords?: unknown };
  const summary = typeof obj.summary === "string" ? obj.summary.trim() : "";
  const keywords = Array.isArray(obj.keywords)
    ? obj.keywords.filter((k): k is string => typeof k === "string").map((k) => k.trim()).filter(Boolean).slice(0, 10)
    : [];
  return { summary, keywords };
}

const SYSTEM_PROMPT =
  "You write metadata for web pages. Read the page and reply with JSON only: " +
  '{"summary": "<one or two plain sentences describing what the page is about>", ' +
  '"keywords": ["<3 to 8 short topic keywords>"]}. ' +
  "Describe only what the page says. Do not add facts that are not in the page.";

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string" },
    keywords: { type: "array", items: { type: "string" } },
  },
  required: ["summary", "keywords"],
};

export async function enrichPage(env: Env, page: Page, markdown: string): Promise<EnrichmentResult> {
  const model = env.AI_MODEL;
  const key = `enrich:v1:${model}:${page.slug}:${await contentHash(markdown)}`;

  const cached = await env.VISIBILITY_CACHE.get<EnrichmentResult>(key, "json");
  if (cached) return { ...cached, cached: true };

  const output = await env.AI.run(model as keyof AiModels, {
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: markdown },
    ],
    response_format: { type: "json_schema", json_schema: RESPONSE_SCHEMA },
    max_tokens: 300,
  } as never);

  const { summary, keywords } = parseModelOutput(output);
  if (!summary) throw new Error("The model returned no summary");

  const result: EnrichmentResult = {
    slug: page.slug,
    model,
    summary,
    keywords,
    cached: false,
    generatedAt: new Date().toISOString(),
  };
  await env.VISIBILITY_CACHE.put(key, JSON.stringify(result), {
    expirationTtl: cacheTtl(env.ENRICHMENT_CACHE_TTL),
  });
  return result;
}
