/**
 * Pure functions that turn site content into agent-facing formats.
 * No Cloudflare APIs here, so they're easy to test.
 */
import { pages, pathFor, type Page } from "../content/pages.ts";

export interface SiteInfo {
  name: string;
  description: string;
  /** Origin of the incoming request, e.g. https://example.com */
  origin: string;
  contentSignal: string;
}

export interface Enrichment {
  summary: string;
  keywords: string[];
}

const url = (site: SiteInfo, path: string) => new URL(path, site.origin).toString();

export function markdownUrl(site: SiteInfo, page: Page): string {
  return url(site, `/${page.slug}.md`);
}

export function jsonLdUrl(site: SiteInfo, page: Page): string {
  return url(site, `/${page.slug}.jsonld`);
}

/** Escapes a value for a double-quoted YAML string. */
function yamlString(value: string): string {
  return JSON.stringify(value);
}

export function pageMarkdown(site: SiteInfo, page: Page): string {
  return [
    "---",
    `title: ${yamlString(page.title)}`,
    `description: ${yamlString(page.description)}`,
    `url: ${yamlString(url(site, pathFor(page)))}`,
    `updated: ${yamlString(page.updated)}`,
    "---",
    "",
    `# ${page.title}`,
    "",
    page.body.trim(),
    "",
  ].join("\n");
}

/** llms.txt, following https://llmstxt.org/ */
export function llmsTxt(site: SiteInfo): string {
  const lines = [
    `# ${site.name}`,
    "",
    `> ${site.description}`,
    "",
    "## Pages",
    "",
    ...pages.map((p) => `- [${p.title}](${markdownUrl(site, p)}): ${p.description}`),
    "",
    "## Optional",
    "",
    `- [Full text](${url(site, "/llms-full.txt")}): Every page in one Markdown file`,
    `- [Page index](${url(site, "/index.json")}): JSON list of pages and their formats`,
    `- [Structured data](${url(site, "/jsonld")}): Schema.org JSON-LD for the whole site`,
    `- [API](${url(site, "/api")}): JSON API, including AI-generated page summaries`,
    "",
  ];
  return lines.join("\n");
}

export function llmsFullTxt(site: SiteInfo): string {
  const header = `# ${site.name}\n\n> ${site.description}\n`;
  return [header, ...pages.map((p) => pageMarkdown(site, p))].join("\n---\n\n");
}

export function robotsTxt(site: SiteInfo): string {
  return [
    "# Content signals: how this site's content may be used.",
    "#   search   - building a search index and showing links and short excerpts",
    "#   ai-input - using content as input to AI-generated answers",
    "#   ai-train - training or fine-tuning AI models",
    "# See https://contentsignals.org/",
    "",
    "User-agent: *",
    `Content-Signal: ${site.contentSignal}`,
    "Allow: /",
    "",
    `# Agent-friendly summary of this site: ${url(site, "/llms.txt")}`,
    "",
  ].join("\n");
}

export function pageIndex(site: SiteInfo) {
  return {
    name: site.name,
    description: site.description,
    url: url(site, "/"),
    pages: pages.map((p) => ({
      slug: p.slug,
      title: p.title,
      description: p.description,
      updated: p.updated,
      url: url(site, pathFor(p)),
      markdown: markdownUrl(site, p),
      jsonld: jsonLdUrl(site, p),
    })),
  };
}

function webPageNode(site: SiteInfo, page: Page, enrichment?: Enrichment) {
  return {
    "@type": "WebPage",
    "@id": `${url(site, pathFor(page))}#webpage`,
    url: url(site, pathFor(page)),
    name: page.title,
    description: page.description,
    dateModified: page.updated,
    inLanguage: "en",
    isPartOf: { "@id": `${url(site, "/")}#website` },
    encoding: {
      "@type": "MediaObject",
      encodingFormat: "text/markdown",
      contentUrl: markdownUrl(site, page),
    },
    ...(enrichment
      ? { abstract: enrichment.summary, keywords: enrichment.keywords.join(", ") }
      : {}),
  };
}

function webSiteNode(site: SiteInfo) {
  return {
    "@type": "WebSite",
    "@id": `${url(site, "/")}#website`,
    url: url(site, "/"),
    name: site.name,
    description: site.description,
  };
}

export function siteJsonLd(site: SiteInfo) {
  return {
    "@context": "https://schema.org",
    "@graph": [webSiteNode(site), ...pages.map((p) => webPageNode(site, p))],
  };
}

export function pageJsonLd(site: SiteInfo, page: Page, enrichment?: Enrichment) {
  return {
    "@context": "https://schema.org",
    "@graph": [webSiteNode(site), webPageNode(site, page, enrichment)],
  };
}
