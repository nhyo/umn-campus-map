<script lang="ts">
	import { base } from '#site/docs/base.js';
	import { page } from '$app/state';
	import { DEFAULT_LANG, isLang, SITE_TITLE, t } from '#site/docs/i18n.js';

	const segments = $derived(page.url.pathname.split('/'));
	const candidate = $derived(segments[segments.indexOf('docs') + 1]);
	const lang = $derived(isLang(candidate) ? candidate : DEFAULT_LANG);
	const s = $derived(t(lang));
</script>

<svelte:head><title>{page.status} · {SITE_TITLE}</title></svelte:head>

<main class="gate">
	<h1>{page.status === 404 ? s.notFoundTitle : page.status}</h1>
	<p>{page.status === 404 ? s.notFoundBody : page.error?.message}</p>
	<p><a href="{base}/docs/{lang}">{s.backHome}</a></p>
</main>
