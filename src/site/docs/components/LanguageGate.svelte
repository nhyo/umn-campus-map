<script lang="ts">
	// /docs: sends the reader to the language used last (localStorage / cookie),
	// otherwise to the default language, zh-CN.
	import { goto } from '$app/navigation';
	import { base } from '#site/docs/base.js';
	import { onMount } from 'svelte';
	import { DEFAULT_LANG, isLang, LANG_NAMES, LANGS, SITE_TITLE, STRINGS } from '../i18n.js';
	import { savedLang } from '../state.svelte.js';

	onMount(() => {
		const saved = savedLang();
		const lang = isLang(saved) ? saved : DEFAULT_LANG;
		goto(`${base}/docs/${lang}${location.search}${location.hash}`, { replace: true });
	});
</script>

<svelte:head>
	<title>{SITE_TITLE}</title>
	<noscript><meta http-equiv="refresh" content="0; url={base}/docs/{DEFAULT_LANG}" /></noscript>
</svelte:head>

<main class="gate">
	<h1>{SITE_TITLE}</h1>
	<p>{STRINGS['zh-CN'].redirecting}<br />{STRINGS['en-US'].redirecting}</p>
	<p>{STRINGS['zh-CN'].chooseLanguage} / {STRINGS['en-US'].chooseLanguage}:</p>
	<ul>
		{#each LANGS as lang (lang)}
			<li><a href="{base}/docs/{lang}" hreflang={lang}>{LANG_NAMES[lang]}</a></li>
		{/each}
	</ul>
</main>
