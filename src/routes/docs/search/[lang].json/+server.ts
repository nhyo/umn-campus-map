import { error, json } from '@sveltejs/kit';
import { base } from '#site/docs/base.js';
import { isLang, LANGS } from '#site/docs/i18n.js';
import { getSearchIndex } from '#site/docs/content.server.js';
import type { EntryGenerator, RequestHandler } from './$types';

export const prerender = true;
export const entries: EntryGenerator = () => LANGS.map((lang) => ({ lang }));

/** Full-text search index of one language (sections between h2 / h3 headings). */
export const GET: RequestHandler = ({ params }) => {
	if (!isLang(params.lang)) error(404, 'Unknown language');
	return json(getSearchIndex(params.lang, base));
};
