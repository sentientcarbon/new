/**
 * Site content, shared by the browser client and the Worker.
 *
 * Each page is written once in Markdown. The client renders it as HTML for people;
 * the Worker serves the same text as Markdown, llms.txt, JSON and JSON-LD for agents.
 * Add, edit or remove pages here; everything else follows automatically.
 */

export interface Page {
  /** URL-safe identifier. "index" is the home page. Used for /<slug>.md and /<slug>.jsonld. */
  slug: string;
  title: string;
  /** One sentence, used in llms.txt, meta tags and structured data. */
  description: string;
  /** ISO date (YYYY-MM-DD) the content last changed. */
  updated: string;
  /** Page body in Markdown, without the top-level heading (the title is added for you). */
  body: string;
}

export const pages: Page[] = [
  {
    slug: "index",
    title: "Home",
    description: "Welcome to Sentient Carbon.",
    updated: "2026-11-20",
    body: `Welcome to Sentient Carbon.

This site is built to be readable by people and by AI agents. Every page you see here
is also available as plain Markdown and as structured data. See
[For AI agents](/agents) for the details.

*Replace this text with your own introduction in \`src/content/pages.ts\`.*`,
  },
  {
    slug: "about",
    title: "About",
    description: "About Sentient Carbon.",
    updated: "2026-11-20",
    body: `*Replace this page with information about Sentient Carbon: who you are,
what you do and how to get in touch.*`,
  },
  {
    slug: "agents",
    title: "For AI agents",
    description: "Machine-readable versions of this site and how to use them.",
    updated: "2026-11-20",
    body: `Everything on this site is available in formats built for automated readers.

| Resource | What it is |
|---|---|
| [/llms.txt](/llms.txt) | Site summary and page list in the [llms.txt](https://llmstxt.org/) format |
| [/llms-full.txt](/llms-full.txt) | The full text of every page in one Markdown file |
| [/index.json](/index.json) | JSON list of pages with links to each format |
| [/jsonld](/jsonld) | Schema.org structured data for the whole site |
| \`/<page>.md\` | Any single page as Markdown, for example [/about.md](/about.md) |
| \`/<page>.jsonld\` | Any single page as JSON-LD, for example [/about.jsonld](/about.jsonld) |
| [/api](/api) | JSON API, including AI-generated summaries of each page |
| [/robots.txt](/robots.txt) | Crawler rules and [content signals](https://contentsignals.org/) |

The content signals in robots.txt say how this content may be used: as input to AI
answers, for search, and whether it may be used for AI training.`,
  },
];

export function pathFor(page: Page): string {
  return page.slug === "index" ? "/" : `/${page.slug}`;
}

export function findPage(slug: string): Page | undefined {
  return pages.find((p) => p.slug === slug);
}

export function findPageByPath(path: string): Page | undefined {
  const clean = path.replace(/\/+$/, "") || "/";
  return pages.find((p) => pathFor(p) === clean);
}
