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
    description: "Sentient Carbon's website, written to be read by people and by AI agents.",
    updated: "2026-12-21",
    body: `Sentient Carbon is getting ready to launch. This site is where we'll share our work
as it takes shape: what we're building, why, and how it's going.

## What's here

- **[About](/about)**: who we are and how to reach us.
- **[For AI agents](/agents)**: this site in formats built for automated readers.

## Written for people and for machines

More and more people find things by asking an AI assistant rather than searching.
So every page here is written once and published two ways: as the page you're reading,
and as plain Markdown and structured data that assistants can read without guessing.

We also say plainly how our content may be used. AI assistants and search engines are
welcome to read and quote it. It may not be used to train AI models.`,
  },
  {
    slug: "about",
    title: "About",
    description: "Who Sentient Carbon is and how to get in touch.",
    updated: "2026-12-21",
    body: `Sentient Carbon is a small, independent company. We're putting our first projects
together now, and we'll publish the details here when they're ready rather than
before.

## How we work

- **In the open where we can.** Our code lives on
  [GitHub](https://github.com/sentientcarbon), and this site's source is public.
- **Plainly.** We'd rather say less and have it be true.
- **Built to last.** Simple tools, written down, so the work outlives any one person
  or platform.

## Get in touch

The best way to reach us right now is through
[GitHub](https://github.com/sentientcarbon). A direct contact address will be added
here at launch.`,
  },
  {
    slug: "agents",
    title: "For AI agents",
    description: "Machine-readable versions of this site and how to use them.",
    updated: "2026-12-21",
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
