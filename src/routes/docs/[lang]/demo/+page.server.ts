import { getNeighbours } from '#site/docs/content.server.js';
import { isLang, LANGS } from '#site/docs/i18n.js';
import type { EntryGenerator, PageServerLoad } from './$types';

export const entries: EntryGenerator = () => LANGS.map((lang) => ({ lang }));

export const load: PageServerLoad = ({ params }) => ({
	neighbours: isLang(params.lang) ? getNeighbours(params.lang, 'demo') : { previous: null, next: null }
});
