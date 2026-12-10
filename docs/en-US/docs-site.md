---
title: Docs site development, build and deployment
description: Where the technical docs live in the umn-campus-map website repository, local development, rules for writing both languages, check commands, building, and deploying with the online map.
---

# Docs site development, build and deployment

The technical docs are part of the online map website [umn-campus-map.vercel.app](https://umn-campus-map.vercel.app/): the same repository (`nhyo/umn-campus-map`), the same SvelteKit app, the same build command and the same Vercel deployment. The map is at `/` and the docs are at `/docs`.

## Layout {#layout}

```text
umn-campus-map/
  docs/
    zh-CN/*.md                 Chinese pages (default language)
    en-US/*.md                 English pages (same file names, heading anchors and code blocks as Chinese)
  scripts/docs/
    check-docs.mjs             checks that pages, anchors and code blocks match in both languages
    extract-snippets.mjs       extracts code blocks into .snippets/ for type checking
    code-strings.mjs           English wording of the Chinese strings in code blocks
    build-en.mjs               fills English code blocks from the Chinese page
  src/
    lib/                       the library (packaged for npm; no docs code here)
    routes/+page.svelte        map home page
    routes/docs/               docs routes: /docs, /docs/[lang]/[...slug], /docs/[lang]/demo, /docs/search/[lang].json
    hooks.server.ts            sets <html lang> to the docs language (zh-CN / en-US)
    site/AboutPanel.svelte     map home page, About panel (with the docs links)
    site/docs/                 docs shell: i18n, navigation, Markdown rendering, search, components, styles
    site/docs/content.server.ts reads Markdown at build time; navigation, search index, version info
    site/map/                  wrapper module examples (route-data, route-planner, …)
    site/components/           UI component examples and the route demo
```

All docs code lives in `src/site/` and `src/routes/docs/`. `svelte-package` only packages `src/lib/`, so the npm package is unaffected. The Markdown, `marked`, `highlight.js` and `mermaid` are `devDependencies` only.

## Local development {#dev}

```powershell
cd umn-campus-map
npm install
npm run dev
```

`http://localhost:5173/` is the map and `http://localhost:5173/docs` the docs (Chinese the first time, then the language you used last). Editing `docs/**/*.md` reloads the page.

## Writing content {#writing}

- Every page has two files: `docs/zh-CN/<slug>.md` and `docs/en-US/<slug>.md`, **written separately**, not machine-translated.
- Page order and groups are in `NAV_GROUPS` in `src/site/docs/nav.ts`; add new pages there.
- Front matter at the top: `title`, `description`, `sources` (the library source files the page describes; they become GitHub links at the bottom).
- Heading anchors go after the heading: `## Install {#install}`. **Both languages use the same anchor**, so switching language stays in the same section.
- Code blocks are the same in both languages. Chinese comments and strings in the code of a Chinese page become English on the English page through the table in `scripts/docs/code-strings.mjs`; `node scripts/docs/build-en.mjs` fills the English code blocks, and `check:docs` checks them.
- Callouts: `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`, `> [!DANGER]`, `> [!IMPORTANT]`.
- Diagrams: a ` ```mermaid ` code block, rendered in the browser with its source kept in an expandable panel.
- Internal links use relative slugs: `[Endpoint resolution](endpoints#floors)`; rendering adds `/docs/<current language>/`.
- Embedding the route demo: `<div data-embed="route-demo"></div>` on a line of its own.
- Code blocks are type-checked by default (`ts`, `svelte`); write fragments that cannot compile alone as ` ```ts no-check `.

## Checks {#checks}

| Command | Checks |
|---|---|
| `npm run check:docs` | Every navigation page exists in both languages; both languages have the same heading anchors; English code blocks equal the Chinese ones after the table is applied; internal links point to pages and anchors that exist |
| `npm run check:snippets` | Extracts every `ts` / `svelte` code block (except `no-check`) into `.snippets/` and type-checks it against the library source with `tsc` and `svelte-check`; the recipes in `ai/recipes/` are checked too |
| `npm run check` | `svelte-check` of the whole app (map, docs, library) |
| `npm test` | The library's route tests |
| `npm run check:ai` | Packages `dist/` again and checks that `AI.md` at the repository root is what would be generated; that the paths listed in `ai/repo.yaml` exist and its `commands` match the `package.json` scripts one to one |
| `npm run build` | Builds the website (prerendering every docs page; any 404 link or missing anchor fails the build), then packages the library with `svelte-package` |

## Build and deployment {#deploy}

The docs have no deployment of their own. After a push to `main`, Vercel builds the whole website with the repository's existing settings (`npm run build`; `@sveltejs/adapter-auto` picks the Vercel adapter on Vercel), and the map and the docs go live together:

| Address | Content |
|---|---|
| `https://umn-campus-map.vercel.app/` | The online map |
| `https://umn-campus-map.vercel.app/docs` | The language used last, Chinese by default |
| `https://umn-campus-map.vercel.app/docs/zh-CN` | Chinese docs home |
| `https://umn-campus-map.vercel.app/docs/en-US` | English documentation |
| `https://umn-campus-map.vercel.app/docs/zh-CN/api` | API reference |
| `https://umn-campus-map.vercel.app/AI.md` | The single file for AI agents (see [Files for AI agents](#ai)) |
| `https://umn-campus-map.vercel.app/llms.txt` | Index in the llmstxt.org format, pointing to `AI.md` and every English docs page |

Docs pages are prerendered static HTML; the search indexes are the prerendered `/docs/search/zh-CN.json` and `/docs/search/en-US.json`. The docs need no environment variables or API keys.

## Files for AI agents {#ai}

`AI.md` is the whole package as one file of code blocks only, for AI coding tools that use the library or work on this repository. It is not written for people. Its blocks, in order:

| Block | Source | Content |
|---|---|---|
| `facts.yaml` | `ai/facts.yaml` (hand-written) | Installing, choosing an entry, the planning stages, reading results, the data, the map component, deployment and common problems |
| `generated.yaml` | the build, `dist/` | Every export of each entry; route statuses, strategies, stages, modes, error codes, warning codes, step kinds and their fields; default preferences and cost constants; the bundled data files and their sizes |
| `recipes/*` | `ai/recipes/` (hand-written) | Complete examples of common tasks, type-checked by `check:snippets` (except those with a `// check: off` line) |
| `repo.yaml` | `ai/repo.yaml` (hand-written) | Repository layout, commands, release steps and the files each common change touches |
| `api.d.ts` | the build, `dist/` | Every type declaration, JSDoc included |

The same `AI.md` is in three places: the repository root, the npm package (`node_modules/umn-campus-map/AI.md`) and the website at `/AI.md`; `/llms.txt` points to it.

- Generating: `npm run ai:build` (`prepack` runs it too, so the package from `npm pack` is always current).
- After changing the API, a file under `ai/` or the version, run `npm run ai:build` and commit `AI.md`; `npm run check:ai` fails while it is out of date.
- New facts about usage go into `ai/facts.yaml`; a new common task becomes a file in `ai/recipes/`.

## How the site features work {#features}

| Feature | Implementation |
|---|---|
| Map ↔ docs | Documentation in the map's top bar and Technical documentation in the About panel; "Back to map" in the docs top bar. These links load the full page (`data-sveltekit-reload`), so the docs' global styles never reach the map page |
| Language routes | `/docs/[lang]/[...slug]`; `lang` must be `zh-CN` / `en-US`, anything else is a 404 |
| Default language | `/docs` reads `docs-lang` from `localStorage` (or the cookie of the same name) and falls back to `zh-CN` |
| Switching language | "中文 / English" in the top bar keeps the page, the visible section (anchor) and `?q=`, and writes `localStorage` and the cookie |
| `<html lang>` | `hooks.server.ts` sets `zh-CN` / `en-US` on docs pages, prerendered ones included; the docs layout keeps it in step after switching language in the browser |
| Untranslated pages | If a page is missing in one language, the other language's content is shown with a note (every page currently exists in both) |
| Search | At build time each page is split at h2 / h3 into a JSON index per language; matching runs in the browser over several words; results show their language; opens with `Ctrl+K` or `/`, and `?q=` can be shared |
| Table of contents | On the right of the page, highlighting the current section while scrolling; hidden on narrow screens |
| Code | Highlighted at build time with highlight.js; copy buttons |
| Dark mode | Follows the system, can be switched and is remembered (`docs-theme` in `localStorage`) |
| Version | The top bar shows the library version and the route data version (read at build time from `package.json` and `src/lib/data/routing/manifest.json`) |
| Route demo | `/docs/[lang]/demo`, also embedded in [Hybrid routing](hybrid-routing#demo). It uses `CampusMap`, `loadRouteGraph`, `planHybridRoute`, `getRouteInstructions`, `validatePlannedRoute` and the bundled data straight from `src/lib` |

## Import paths {#imports}

Examples in the docs import the way an app does (`umn-campus-map/routing`), because apps use the library through its npm package. The docs code inside this repository follows the repository's own convention of subpath imports from `imports` in `package.json`:

| Written as | Points to |
|---|---|
| `#lib`, `#lib/routing.js` | `src/lib/` (library source) |
| `#site/map/route-data.js` and so on | `src/site/` (website and docs code) |

When copying `src/site/map/*.ts` into your app, change `#lib/routing.js` to `umn-campus-map/routing`, `#lib` to `umn-campus-map`, and `#site/` to your own path (`$lib/` in Kit 2).
