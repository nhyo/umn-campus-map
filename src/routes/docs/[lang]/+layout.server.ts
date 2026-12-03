import { error } from '@sveltejs/kit';
import { base } from '#site/docs/base.js';
import { isLang } from '#site/docs/i18n.js';
import { getNav, getVersionInfo } from '#site/docs/content.server.js';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ params }) => {
	if (!isLang(params.lang)) error(404, 'Unknown language');
	return { lang: params.lang, nav: getNav(params.lang), version: getVersionInfo(), base };
};
