# Agent visibility

A Cloudflare Worker site that people can read in a browser and AI agents can read as
structured text. Each page is written once, in Markdown, in `src/content/pages.ts`, and served as:

| Path | Format |
|---|---|
| `/`, `/about`, … | The website, for people (single-page app in `src/client`) |
| `/llms.txt` | Site summary and page list in the [llms.txt](https://llmstxt.org/) format |
| `/llms-full.txt` | Every page in one Markdown file |
| `/<slug>.md` | One page as Markdown with front matter |
| `/index.json` | JSON list of pages and links to each format |
| `/jsonld`, `/<slug>.jsonld` | Schema.org JSON-LD for the site, or one page. Add `?enrich=1` for an AI abstract and keywords |
| `/api/pages`, `/api/pages/<slug>` | JSON API |
| `/api/enrich/<slug>` | AI summary and keywords from Workers AI, cached in KV |
| `/robots.txt` | Crawler rules plus a [content signal](https://contentsignals.org/) line |
| `/.well-known/web-bot-auth/inspect` | Shows the Web Bot Auth signature headers a request carried. Off unless `ENABLE_WEB_BOT_AUTH` is `"true"`. It reports headers but doesn't verify signatures |

Based on the `wrangler.jsonc` from the `SCPartnerd/agent-visibility-template` repository.

## Layout

```
src/content/pages.ts    the site's pages (edit this)
src/worker/index.ts     Worker: routing for every path in run_worker_first
src/worker/formats.ts   llms.txt, Markdown, JSON and JSON-LD generators
src/worker/enrich.ts    Workers AI summaries with a KV cache
src/client/             browser app (Vite)
test/                   tests for the Worker (node --test)
wrangler.jsonc          Cloudflare config
```

## Commands

```bash
npm install
npm test            # Worker tests, no Cloudflare account needed
npm run check       # type-check
npm run dev         # local dev server (needs `npx wrangler login`, because Workers AI always runs remotely)
npm run deploy      # build and deploy
```

After editing `wrangler.jsonc`, run `npm run cf-typegen` to refresh `worker-configuration.d.ts`.

## Before the first deploy

1. Log in with `npx wrangler login`.
2. Create the KV namespace by running `npx wrangler kv namespace create VISIBILITY_CACHE`, then put the ID it prints into `wrangler.jsonc` in place of `00000000000000000000000000000000`.
3. Check the `vars` in `wrangler.jsonc`:
   - `SITE_NAME` and `SITE_DESCRIPTION` appear in llms.txt, JSON-LD and the API.
   - `CONTENT_SIGNAL` is your AI usage policy. The default allows search and AI answers but not AI training.
   - `AI_MODEL` and `ENRICHMENT_CACHE_TTL` (seconds) control summaries. Each page version is sent to the model at most once per TTL, but Workers AI usage is billed to your account.
4. Replace the sample text in `src/content/pages.ts`, and the site name in `index.html`.
5. Run `npm run deploy`.

## Deploying from GitHub Actions

`.github/workflows/deploy.yml` deploys on every push to `main`, or when run by hand from the Actions tab. It runs the type check and tests, finds or creates a KV namespace called `agent-visibility-cache` and fills in its ID, then runs `npm run deploy`. You don't need to edit the KV ID in `wrangler.jsonc` yourself.

It needs a repository secret named `CLOUDFLARE_API_TOKEN` (Settings > Secrets and variables > Actions). Create the token at https://dash.cloudflare.com/profile/api-tokens from the **Edit Cloudflare Workers** template, and add **Account > Workers AI > Edit** and **Account > Workers KV Storage > Edit**. If the token can see more than one account, also add a `CLOUDFLARE_ACCOUNT_ID` secret. Until the token is set, the workflow does nothing and leaves a warning.
