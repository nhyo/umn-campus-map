import { error } from '@sveltejs/kit';
import { base } from '#site/docs/base.js';
import { isLang, LANGS } from '#site/docs/i18n.js';
import { getNeighbours, getPage, markdownSlugs } from '#site/docs/content.server.js';
import type { EntryGenerator, PageServerLoad } from './$types';

export const entries: EntryGenerator = () =>
	LANGS.flatMap((lang) => markdownSlugs().map((slug) => ({ lang, slug })));

export const load: PageServerLoad = ({ params }) => {
	if (!isLang(params.lang)) error(404, 'Unknown language');
	const page = getPage(params.lang, params.slug, base);
	if (!page) error(404, 'Page not found');
	return { page, neighbours: getNeighbours(params.lang, params.slug) };
};
