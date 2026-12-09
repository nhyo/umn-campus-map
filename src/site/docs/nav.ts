import type { Lang } from './i18n.js';

/**
 * Order of the sidebar and of previous / next. Page titles come from each page's
 * front matter, so the two languages cannot drift apart here. `demo` is a Svelte
 * page (src/routes/docs/[lang]/demo), every other slug is docs/<lang>/<slug>.md
 * (`''` is index.md).
 */
export const NAV_GROUPS: { id: string; title: Record<Lang, string>; slugs: string[] }[] = [
	{
		id: 'start',
		title: { 'zh-CN': '开始', 'en-US': 'Start' },
		slugs: ['', 'getting-started', 'core-api', 'architecture']
	},
	{
		id: 'data',
		title: { 'zh-CN': '数据', 'en-US': 'Data' },
		slugs: ['data-model', 'data-spec', 'data-loading']
	},
	{
		id: 'routing',
		title: { 'zh-CN': '路线规划', 'en-US': 'Routing' },
		slugs: ['search', 'endpoints', 'routing', 'hybrid-routing', 'route-results']
	},
	{
		id: 'services',
		title: { 'zh-CN': '外部服务与状态', 'en-US': 'Services and status' },
		slugs: ['providers', 'route-status', 'device-navigation']
	},
	{
		id: 'ui',
		title: { 'zh-CN': '界面集成', 'en-US': 'UI integration' },
		slugs: ['campus-map', 'personal-data', 'demo']
	},
	{
		id: 'reference',
		title: { 'zh-CN': '参考', 'en-US': 'Reference' },
		slugs: ['api', 'data-fields', 'errors', 'testing', 'examples', 'checklist', 'troubleshooting', 'docs-site']
	}
];

export const PAGE_ORDER: string[] = NAV_GROUPS.flatMap((group) => group.slugs);

/** Pages that are Svelte routes rather than Markdown files. */
export const SVELTE_PAGES: Record<string, Record<Lang, { title: string; description: string }>> = {
	demo: {
		'zh-CN': {
			title: '路线规划交互 Demo',
			description: '只用包内数据（无 API Key）在浏览器中规划 Gopher Way 优先路线。'
		},
		'en-US': {
			title: 'Interactive route planning demo',
			description: 'Plan Gopher Way-first routes in the browser with the bundled data only (no API key).'
		}
	}
};

export const pagePath = (base: string, lang: Lang, slug: string) => `${base}/docs/${lang}${slug ? `/${slug}` : ''}`;
