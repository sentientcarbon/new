/**
 * Agent-visibility Worker.
 *
 * Static assets (the human-facing site in dist/client) are served by Cloudflare directly.
 * The paths listed under `assets.run_worker_first` in wrangler.jsonc come here instead,
 * and this Worker answers them with machine-readable versions of the same content.
 */
import { findPage } from "../content/pages.ts";
import { enrichPage } from "./enrich.ts";
import {
  llmsFullTxt,
  llmsTxt,
  pageIndex,
  pageJsonLd,
  pageMarkdown,
  robotsTxt,
  siteJsonLd,
  type SiteInfo,
} from "./formats.ts";

const CACHE_CONTROL = "public, max-age=300";

function respond(body: string, contentType: string, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", contentType);
  headers.set("Access-Control-Allow-Origin", "*");
  if (!headers.has("Cache-Control")) headers.set("Cache-Control", CACHE_CONTROL);
  return new Response(body, { ...init, headers });
}

const text = (body: string, init?: ResponseInit) => respond(body, "text/plain; charset=utf-8", init);
const markdown = (body: string, init?: ResponseInit) => respond(body, "text/markdown; charset=utf-8", init);
const json = (data: unknown, init?: ResponseInit) =>
  respond(JSON.stringify(data, null, 2), "application/json; charset=utf-8", init);
const jsonLd = (data: unknown, init?: ResponseInit) =>
  respond(JSON.stringify(data, null, 2), "application/ld+json; charset=utf-8", init);

const notFound = (what = "Not found") =>
  json({ error: what }, { status: 404, headers: { "Cache-Control": "no-store" } });

function siteInfo(env: Env, url: URL): SiteInfo {
  return {
    name: env.SITE_NAME,
    description: env.SITE_DESCRIPTION,
    origin: url.origin,
    contentSignal: env.CONTENT_SIGNAL,
  };
}

/** Matches /<slug>.<ext> at the site root. */
function slugWithExtension(pathname: string, ext: string): string | null {
  const m = pathname.match(new RegExp(`^/([a-z0-9][a-z0-9-]*)\\.${ext}$`, "i"));
  return m ? m[1].toLowerCase() : null;
}

async function handleApi(request: Request, env: Env, site: SiteInfo, url: URL): Promise<Response> {
  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);

  if (parts.length === 0) {
    return json({
      name: site.name,
      endpoints: {
        "GET /api/pages": "List all pages",
        "GET /api/pages/{slug}": "One page, including its Markdown body",
        "GET /api/enrich/{slug}": "AI-generated summary and keywords for a page (cached)",
      },
    });
  }

  if (parts[0] === "pages" && parts.length === 1) return json(pageIndex(site).pages);

  if (parts[0] === "pages" && parts.length === 2) {
    const page = findPage(parts[1]);
    if (!page) return notFound("No page with that slug");
    const entry = pageIndex(site).pages.find((p) => p.slug === page.slug);
    return json({ ...entry, body: page.body });
  }

  if (parts[0] === "enrich" && parts.length === 2) {
    const page = findPage(parts[1]);
    if (!page) return notFound("No page with that slug");
    try {
      const result = await enrichPage(env, page, pageMarkdown(site, page));
      return json(result, { headers: { "Cache-Control": "public, max-age=60" } });
    } catch (err) {
      console.error("enrichment failed", page.slug, err);
      return json(
        { error: "Could not generate a summary right now" },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  return notFound();
}

/**
 * Web Bot Auth lets automated agents sign their requests (HTTP Message Signatures) so
 * sites can tell who they are. This endpoint shows what a request carried, to help test
 * an agent's setup. It reports headers and Cloudflare's own bot verdict; it does not
 * verify signatures itself.
 */
function handleWebBotAuth(request: Request, env: Env, url: URL): Response {
  if (env.ENABLE_WEB_BOT_AUTH !== "true") return notFound("Web Bot Auth is disabled on this site");

  const sub = url.pathname.replace(/^\/\.well-known\/web-bot-auth\/?/, "");
  if (sub === "") {
    return json({
      endpoints: { "GET /.well-known/web-bot-auth/inspect": "Show the signature headers this request carried" },
    });
  }
  if (sub !== "inspect") return notFound();

  const cf = (request as Request & { cf?: Record<string, unknown> }).cf ?? {};
  const botManagement = cf.botManagement as { verifiedBot?: boolean } | undefined;
  return json(
    {
      signed: request.headers.has("signature") && request.headers.has("signature-input"),
      headers: {
        signature: request.headers.get("signature"),
        "signature-input": request.headers.get("signature-input"),
        "signature-agent": request.headers.get("signature-agent"),
        "user-agent": request.headers.get("user-agent"),
      },
      cloudflare: {
        verifiedBot: botManagement?.verifiedBot ?? null,
        verifiedBotCategory: cf.verifiedBotCategory ?? null,
      },
      note: "Signatures are reported, not verified, by this endpoint.",
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}

async function route(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const site = siteInfo(env, url);
  const path = url.pathname;

  if (path === "/robots.txt") return text(robotsTxt(site));
  if (path === "/llms.txt") return text(llmsTxt(site));
  if (path === "/llms-full.txt") return text(llmsFullTxt(site));
  if (path === "/index.json") return json(pageIndex(site));
  if (path === "/jsonld") return jsonLd(siteJsonLd(site));
  if (path === "/api" || path.startsWith("/api/")) return handleApi(request, env, site, url);
  if (path.startsWith("/.well-known/web-bot-auth")) return handleWebBotAuth(request, env, url);

  const mdSlug = slugWithExtension(path, "md");
  if (mdSlug) {
    const page = findPage(mdSlug);
    return page ? markdown(pageMarkdown(site, page)) : notFound("No page with that slug");
  }

  const ldSlug = slugWithExtension(path, "jsonld");
  if (ldSlug) {
    const page = findPage(ldSlug);
    if (!page) return notFound("No page with that slug");
    if (url.searchParams.get("enrich") === "1") {
      try {
        const enrichment = await enrichPage(env, page, pageMarkdown(site, page));
        return jsonLd(pageJsonLd(site, page, enrichment));
      } catch (err) {
        console.error("enrichment failed", page.slug, err);
        // Fall through to the plain version rather than failing the request.
      }
    }
    return jsonLd(pageJsonLd(site, page));
  }

  return notFound();
}

export default {
  async fetch(request, env): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
          "Access-Control-Max-Age": "86400",
        },
      });
    }
    if (request.method !== "GET" && request.method !== "HEAD") {
      return json({ error: "Method not allowed" }, { status: 405, headers: { Allow: "GET, HEAD, OPTIONS" } });
    }
    const response = await route(request, env);
    return request.method === "HEAD" ? new Response(null, response) : response;
  },
} satisfies ExportedHandler<Env>;

