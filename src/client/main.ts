import { marked } from "marked";
import { findPageByPath, pages, pathFor, type Page } from "../content/pages.ts";
import "./style.css";

const content = document.getElementById("content")!;
const nav = document.getElementById("nav")!;
const mdLink = document.getElementById("md-link") as HTMLAnchorElement;

const siteName = document.querySelector(".brand")?.textContent ?? document.title;

function setHeadLink(id: string, attrs: Record<string, string>) {
  let el = document.getElementById(id) as HTMLLinkElement | null;
  if (!el) {
    el = document.createElement("link");
    el.id = id;
    document.head.appendChild(el);
  }
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
}

function setMeta(name: string, value: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.name = name;
    document.head.appendChild(el);
  }
  el.content = value;
}

/** Points agents at this page's Markdown and JSON-LD, and embeds the JSON-LD inline. */
async function updateHead(page: Page) {
  document.title = page.slug === "index" ? siteName : `${page.title} | ${siteName}`;
  setMeta("description", page.description);
  setHeadLink("alt-md", { rel: "alternate", type: "text/markdown", href: `/${page.slug}.md` });
  setHeadLink("alt-jsonld", { rel: "alternate", type: "application/ld+json", href: `/${page.slug}.jsonld` });
  mdLink.href = `/${page.slug}.md`;

  let script = document.getElementById("page-jsonld") as HTMLScriptElement | null;
  try {
    const res = await fetch(`/${page.slug}.jsonld`);
    if (!res.ok) return;
    const data = await res.text();
    if (!script) {
      script = document.createElement("script");
      script.id = "page-jsonld";
      script.type = "application/ld+json";
      document.head.appendChild(script);
    }
    script.textContent = data;
  } catch {
    // Structured data is a nice-to-have; the page still works without it.
  }
}

function renderNav(current: Page | undefined) {
  nav.replaceChildren(
    ...pages.map((p) => {
      const a = document.createElement("a");
      a.href = pathFor(p);
      a.textContent = p.title;
      a.dataset.link = "";
      if (p === current) a.setAttribute("aria-current", "page");
      return a;
    }),
  );
}

function summaryBox(page: Page): HTMLElement {
  const box = document.createElement("aside");
  box.className = "summary";
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Summarise this page with AI";
  const out = document.createElement("div");
  out.setAttribute("aria-live", "polite");
  button.addEventListener("click", async () => {
    button.disabled = true;
    out.textContent = "Working…";
    try {
      const res = await fetch(`/api/enrich/${page.slug}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? res.statusText);
      const p = document.createElement("p");
      p.textContent = data.summary;
      const kw = document.createElement("p");
      kw.className = "keywords";
      kw.textContent = data.keywords.length ? `Keywords: ${data.keywords.join(", ")}` : "";
      out.replaceChildren(p, kw);
    } catch (err) {
      out.textContent = `Couldn't get a summary: ${(err as Error).message}`;
    } finally {
      button.disabled = false;
    }
  });
  box.append(button, out);
  return box;
}

function render() {
  const page = findPageByPath(location.pathname);
  renderNav(page);
  if (!page) {
    document.title = `Page not found | ${siteName}`;
    content.innerHTML = `<h1>Page not found</h1><p>That page doesn't exist. <a href="/" data-link>Go to the home page</a>.</p>`;
    return;
  }
  // Content comes from this repository's own pages.ts, not from visitors, so rendering it as HTML is safe.
  const article = document.createElement("article");
  article.innerHTML = `<h1></h1>` + (marked.parse(page.body, { async: false }) as string);
  article.querySelector("h1")!.textContent = page.title;
  content.replaceChildren(article, summaryBox(page));
  void updateHead(page);
}

// Client-side navigation for links inside the site.
document.addEventListener("click", (e) => {
  const a = (e.target as Element).closest("a");
  if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || !findPageByPath(url.pathname)) return;
  e.preventDefault();
  if (url.pathname !== location.pathname) history.pushState(null, "", url.pathname);
  render();
  window.scrollTo(0, 0);
});
window.addEventListener("popstate", render);

render();
