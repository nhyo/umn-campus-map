import type { Handle } from '@sveltejs/kit/hooks';

/** Sets <html lang> on the docs pages to their language (app.html defaults to "en"). */
export const handle: Handle = async ({ event, resolve }) => {
	const lang = /^\/docs\/(zh-CN|en-US)(\/|$)/.exec(event.url.pathname)?.[1];
	if (!lang) return resolve(event);
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('<html lang="en">', `<html lang="${lang}">`)
	});
};
