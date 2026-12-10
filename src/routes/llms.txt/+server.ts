// /llms.txt (https://llmstxt.org): points AI agents to /AI.md and lists the English docs pages.
import { base } from '#site/docs/base.js';
import { parseFrontMatter } from '#site/docs/content.server.js';
import { NAV_GROUPS, SVELTE_PAGES } from '#site/docs/nav.js';

export const prerender = true;

const SITE = 'https://umn-campus-map.vercel.app';
const pages = import.meta.glob('/docs/en-US/*.md', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const GET = () => {
	const root = `${SITE}${base}`;
	const lines = [
		'# umn-campus-map',
		'',
		'> Svelte 5 map component and TypeScript routing library for the University of Minnesota Twin Cities campus: Leaflet map with the Gopher Way (indoor tunnel and skyway network), Gopher Way-first walking routes, building search, position matching. Also routes on any campus data set in data format 2.x.',
		'',
		`For AI agents: ${root}/AI.md is the whole package in one file (usage facts, exact exports and codes, type-checked recipes, repository guide, every type declaration). The same file ships in the package as node_modules/umn-campus-map/AI.md.`,
		'',
		'## AI',
		'',
		`- [AI.md](${root}/AI.md): everything an agent needs to use or develop the package`,
		''
	];
	for (const group of NAV_GROUPS) {
		lines.push(`## ${group.title['en-US']}`, '');
		for (const slug of group.slugs) {
			if (slug in SVELTE_PAGES) continue;
			const raw = pages[`/docs/en-US/${slug || 'index'}.md`];
			if (!raw) continue;
			const { data } = parseFrontMatter(raw);
			lines.push(`- [${data.title}](${root}/docs/en-US${slug ? `/${slug}` : ''}): ${data.description}`);
		}
		lines.push('');
	}
	return new Response(lines.join('\n'), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
};
