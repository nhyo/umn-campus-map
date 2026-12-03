// Loads docs/<lang>/*.md at build time. Each language is its own source: a page
// missing in one language falls back to the other with `fallback: true` (shown with a
// banner), never to a machine translation.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LANGS, otherLang, type Lang } from '#site/docs/i18n.js';
import { renderMarkdown, type RenderedMarkdown, type SearchSection } from '#site/docs/markdown.js';
import { NAV_GROUPS, PAGE_ORDER, SVELTE_PAGES } from '#site/docs/nav.js';

const files = import.meta.glob('/docs/*/*.md', { query: '?raw', import: 'default', eager: true }) as Record<
	string,
	string
>;

export interface FrontMatter {
	title: string;
	description: string;
	/** Paths in the umn-campus-map repository this page documents. */
	sources: string[];
}

export interface DocPage extends FrontMatter, RenderedMarkdown {
	slug: string;
	/** Language of the content (differs from the requested one on a fallback). */
	contentLang: Lang;
	fallback: boolean;
	/** Docs source file, relative to the docs site. */
	file: string;
	/** The page embeds the route demo at `<div data-embed="route-demo"></div>`. */
	embedsDemo: boolean;
}

/** Tiny front matter reader: `key: value` lines and `key:` followed by `  - item` lists. */
export function parseFrontMatter(raw: string): { data: FrontMatter; body: string } {
	const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
	const data: FrontMatter = { title: '', description: '', sources: [] };
	if (!match) return { data, body: raw };
	let listKey: string | null = null;
	for (const line of match[1].split(/\r?\n/)) {
		const item = line.match(/^\s+-\s+(.*)$/);
		if (item && listKey === 'sources') {
			data.sources.push(item[1].trim());
			continue;
		}
		const pair = line.match(/^([a-zA-Z]+):\s*(.*)$/);
		if (!pair) continue;
		listKey = pair[1];
		const value = pair[2].trim().replace(/^['"]|['"]$/g, '');
		if (pair[1] === 'title') data.title = value;
		else if (pair[1] === 'description') data.description = value;
	}
	return { data, body: raw.slice(match[0].length) };
}

const fileOf = (lang: Lang, slug: string) => `/docs/${lang}/${slug || 'index'}.md`;

export const hasPage = (lang: Lang, slug: string) => fileOf(lang, slug) in files;

const cache = new Map<string, DocPage>();

/** The page in `lang`, or in the other language with `fallback: true`, or null. */
export function getPage(lang: Lang, slug: string, base: string): DocPage | null {
	const key = `${lang}|${slug}|${base}`;
	const cached = cache.get(key);
	if (cached) return cached;
	const contentLang = hasPage(lang, slug) ? lang : hasPage(otherLang(lang), slug) ? otherLang(lang) : null;
	if (!contentLang) return null;
	const file = fileOf(contentLang, slug);
	const { data, body } = parseFrontMatter(files[file]);
	// Links in a fallback page still point into the requested language.
	const rendered = renderMarkdown(body, lang, base);
	const page: DocPage = {
		...data,
		...rendered,
		slug,
		contentLang,
		fallback: contentLang !== lang,
		file: file.slice(1),
		embedsDemo: rendered.html.includes('data-embed="route-demo"')
	};
	cache.set(key, page);
	return page;
}

export interface NavItem {
	slug: string;
	title: string;
	/** Shown in the other language (not translated yet). */
	fallback: boolean;
}

export interface NavGroup {
	id: string;
	title: string;
	items: NavItem[];
}

function titleOf(lang: Lang, slug: string): { title: string; fallback: boolean } {
	if (SVELTE_PAGES[slug]) return { title: SVELTE_PAGES[slug][lang].title, fallback: false };
	const contentLang = hasPage(lang, slug) ? lang : otherLang(lang);
	const raw = files[fileOf(contentLang, slug)];
	return { title: raw ? parseFrontMatter(raw).data.title : slug, fallback: contentLang !== lang };
}

export function getNav(lang: Lang): NavGroup[] {
	return NAV_GROUPS.map((group) => ({
		id: group.id,
		title: group.title[lang],
		items: group.slugs.map((slug) => ({ slug, ...titleOf(lang, slug) }))
	}));
}

/** Previous and next pages in sidebar order. */
export function getNeighbours(lang: Lang, slug: string) {
	const i = PAGE_ORDER.indexOf(slug);
	const at = (j: number) => (j >= 0 && j < PAGE_ORDER.length ? { slug: PAGE_ORDER[j], title: titleOf(lang, PAGE_ORDER[j]).title } : null);
	return { previous: i < 0 ? null : at(i - 1), next: i < 0 ? null : at(i + 1) };
}

/** Every Markdown slug (for prerendering). */
export const markdownSlugs = (): string[] => PAGE_ORDER.filter((slug) => !SVELTE_PAGES[slug]);

export interface SearchEntry extends SearchSection {
	slug: string;
	title: string;
	/** Language of the text: the other language for a page not translated yet. */
	lang: Lang;
}

export function getSearchIndex(lang: Lang, base: string): SearchEntry[] {
	const entries: SearchEntry[] = [];
	for (const slug of markdownSlugs()) {
		const page = getPage(lang, slug, base);
		if (!page) continue;
		const contentLang = page.fallback ? otherLang(lang) : lang;
		for (const section of page.sections) entries.push({ ...section, slug, title: page.title, lang: contentLang });
	}
	for (const [slug, meta] of Object.entries(SVELTE_PAGES)) {
		entries.push({ slug, title: meta[lang].title, id: '', heading: '', text: meta[lang].description, lang });
	}
	return entries;
}

export interface VersionInfo {
	docsVersion: string;
	libraryVersion: string;
	repositoryUrl: string;
	/** Git tag the source links point at. */
	sourceRef: string;
	dataVersion: string;
	dataGeneratedAt: string;
	statusUpdatedAt: string | null;
}

let versionInfo: VersionInfo | null = null;

/** Versions read from this repository's package.json and the bundled routing manifest. */
export function getVersionInfo(): VersionInfo {
	if (versionInfo) return versionInfo;
	// Runs during the build (prerendering) from the repository root.
	const pkg = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
		version: string;
		repository?: { url?: string };
	};
	const manifest = JSON.parse(
		readFileSync(join(process.cwd(), 'src/lib/data/routing/manifest.json'), 'utf8')
	) as { version: string; generatedAt: string; sourceRetrievedAt?: string };
	const repo = (pkg.repository?.url ?? 'https://github.com/nhyo/umn-campus-map')
		.replace(/^git\+/, '')
		.replace(/\.git$/, '');
	versionInfo = {
		docsVersion: pkg.version,
		libraryVersion: pkg.version,
		repositoryUrl: repo,
		sourceRef: `v${pkg.version}`,
		dataVersion: manifest.version,
		dataGeneratedAt: manifest.generatedAt,
		statusUpdatedAt: manifest.sourceRetrievedAt ?? null
	};
	return versionInfo;
}

export const ALL_LANGS = LANGS;
