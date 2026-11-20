import assert from "node:assert/strict";
import { test } from "node:test";
import worker from "../src/worker/index.ts";
import { parseModelOutput } from "../src/worker/enrich.ts";

const ORIGIN = "https://example.test";

function makeEnv(overrides: Record<string, unknown> = {}) {
  const store = new Map<string, string>();
  const aiCalls: unknown[] = [];
  const env = {
    SITE_NAME: "Test Site",
    SITE_DESCRIPTION: "A site for tests.",
    AI_MODEL: "@cf/test/model",
    ENRICHMENT_CACHE_TTL: "3600",
    CONTENT_SIGNAL: "ai-input=yes, search=yes, ai-train=no",
    ENABLE_WEB_BOT_AUTH: "false",
    VISIBILITY_CACHE: {
      async get(key: string, type?: string) {
        const v = store.get(key);
        return v === undefined ? null : type === "json" ? JSON.parse(v) : v;
      },
      async put(key: string, value: string) {
        store.set(key, value);
      },
    },
    AI: {
      async run(model: string, input: unknown) {
        aiCalls.push({ model, input });
        return { response: { summary: "A test summary.", keywords: ["alpha", "beta"] } };
      },
    },
    ...overrides,
  };
  return { env, store, aiCalls };
}

async function get(path: string, env = makeEnv().env, init: RequestInit = {}) {
  return worker.fetch(new Request(ORIGIN + path, init) as never, env as never, {} as never);
}

test("robots.txt carries the configured content signal", async () => {
  const res = await get("/robots.txt");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type")!, /^text\/plain/);
  const body = await res.text();
  assert.match(body, /^User-agent: \*$/m);
  assert.match(body, /^Content-Signal: ai-input=yes, search=yes, ai-train=no$/m);
  assert.match(body, /https:\/\/example\.test\/llms\.txt/);
});

test("llms.txt follows the llms.txt layout with absolute Markdown links", async () => {
  const body = await (await get("/llms.txt")).text();
  const lines = body.split("\n");
  assert.equal(lines[0], "# Test Site");
  assert.equal(lines[2], "> A site for tests.");
  assert.match(body, /^- \[Home\]\(https:\/\/example\.test\/index\.md\): /m);
  assert.match(body, /^- \[About\]\(https:\/\/example\.test\/about\.md\): /m);
});

test("llms-full.txt includes every page", async () => {
  const body = await (await get("/llms-full.txt")).text();
  for (const title of ["Home", "About", "For AI agents"]) assert.match(body, new RegExp(`^# ${title}$`, "m"));
});

test("page Markdown has front matter and the page heading", async () => {
  const res = await get("/about.md");
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type")!, /^text\/markdown/);
  const body = await res.text();
  assert.match(body, /^---\ntitle: "About"\n/);
  assert.match(body, /^url: "https:\/\/example\.test\/about"$/m);
  assert.match(body, /^# About$/m);
});

test("unknown pages and paths return JSON 404s", async () => {
  for (const path of ["/nope.md", "/nope.jsonld", "/api/pages/nope", "/api/nope", "/something-else"]) {
    const res = await get(path);
    assert.equal(res.status, 404, path);
    assert.ok((await res.json()).error, path);
  }
});

test("index.json lists pages with links to each format", async () => {
  const data = await (await get("/index.json")).json();
  assert.equal(data.name, "Test Site");
  const about = data.pages.find((p: { slug: string }) => p.slug === "about");
  assert.deepEqual(
    [about.url, about.markdown, about.jsonld],
    ["https://example.test/about", "https://example.test/about.md", "https://example.test/about.jsonld"],
  );
});

test("JSON-LD is valid schema.org for the site and for a page", async () => {
  const res = await get("/jsonld");
  assert.match(res.headers.get("content-type")!, /^application\/ld\+json/);
  const site = await res.json();
  assert.equal(site["@context"], "https://schema.org");
  assert.equal(site["@graph"][0]["@type"], "WebSite");
  assert.ok(site["@graph"].filter((n: { "@type": string }) => n["@type"] === "WebPage").length >= 3);

  const page = await (await get("/index.jsonld")).json();
  const node = page["@graph"][1];
  assert.equal(node.url, "https://example.test/");
  assert.equal(node.encoding.contentUrl, "https://example.test/index.md");
  assert.equal(node.abstract, undefined);
});

test("enrichment calls the model once, then serves from KV", async () => {
  const { env, aiCalls } = makeEnv();
  const first = await (await get("/api/enrich/about", env)).json();
  assert.equal(first.summary, "A test summary.");
  assert.deepEqual(first.keywords, ["alpha", "beta"]);
  assert.equal(first.cached, false);
  assert.equal(first.model, "@cf/test/model");

  const second = await (await get("/api/enrich/about", env)).json();
  assert.equal(second.cached, true);
  assert.equal(aiCalls.length, 1);
});

test("JSON-LD with ?enrich=1 adds the AI abstract and keywords", async () => {
  const page = await (await get("/about.jsonld?enrich=1")).json();
  assert.equal(page["@graph"][1].abstract, "A test summary.");
  assert.equal(page["@graph"][1].keywords, "alpha, beta");
});

test("enrichment failures give a 502, and enriched JSON-LD falls back to plain", async () => {
  const { env } = makeEnv({
    AI: {
      async run() {
        throw new Error("model unavailable");
      },
    },
  });
  const original = console.error;
  console.error = () => {};
  try {
    const res = await get("/api/enrich/about", env);
    assert.equal(res.status, 502);
    const ld = await get("/about.jsonld?enrich=1", env);
    assert.equal(ld.status, 200);
    assert.equal((await ld.json())["@graph"][1].abstract, undefined);
  } finally {
    console.error = original;
  }
});

test("parseModelOutput handles objects, JSON strings and plain text", () => {
  assert.deepEqual(parseModelOutput({ response: { summary: " S ", keywords: ["a", 3, " b "] } }), {
    summary: "S",
    keywords: ["a", "b"],
  });
  assert.deepEqual(parseModelOutput({ response: 'Here: {"summary":"S","keywords":["k"]}' }), {
    summary: "S",
    keywords: ["k"],
  });
  assert.deepEqual(parseModelOutput({ response: "Just text." }), { summary: "Just text.", keywords: [] });
});

test("Web Bot Auth endpoint is off by default and reports headers when on", async () => {
  assert.equal((await get("/.well-known/web-bot-auth/inspect")).status, 404);

  const { env } = makeEnv({ ENABLE_WEB_BOT_AUTH: "true" });
  const res = await get("/.well-known/web-bot-auth/inspect", env, {
    headers: { signature: "sig1=:abc:", "signature-input": 'sig1=("@authority")', "signature-agent": '"https://bot.example"' },
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.signed, true);
  assert.equal(data.headers["signature-agent"], '"https://bot.example"');
});

test("HEAD has no body, other methods are rejected, CORS preflight works", async () => {
  const head = await get("/llms.txt", undefined, { method: "HEAD" });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), "");

  assert.equal((await get("/llms.txt", undefined, { method: "POST" })).status, 405);

  const pre = await get("/api/pages", undefined, { method: "OPTIONS" });
  assert.equal(pre.status, 204);
  assert.equal(pre.headers.get("access-control-allow-origin"), "*");
});
