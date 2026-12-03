<script lang="ts">
	import { onMount } from 'svelte';
	import LanguageSwitcher from '#site/docs/components/LanguageSwitcher.svelte';
	import SearchDialog from '#site/docs/components/SearchDialog.svelte';
	import Sidebar from '#site/docs/components/Sidebar.svelte';
	import ThemeToggle from '#site/docs/components/ThemeToggle.svelte';
	import VersionBadge from '#site/docs/components/VersionBadge.svelte';
	import { SITE_TITLE, t } from '#site/docs/i18n.js';
	import { pagePath } from '#site/docs/nav.js';
	import { docsState, rememberLang } from '#site/docs/state.svelte.js';

	let { data, children } = $props();
	const s = $derived(t(data.lang));

	// Opening a page in a language makes it the remembered one.
	onMount(() => rememberLang(data.lang));
	$effect(() => rememberLang(data.lang));
	// hooks.server.ts sets <html lang> on full page loads; keep it right after
	// client-side navigation (/docs → /docs/zh-CN, language switch) too.
	$effect(() => {
		document.documentElement.lang = data.lang;
	});
</script>

<a class="skip-link" href="#content">{s.skipToContent}</a>
<header class="topbar">
	<button type="button" class="icon-button menu-button" onclick={() => (docsState.sidebarOpen = true)} aria-label={s.menu}>
		<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
	</button>
	<a class="brand" href={pagePath(data.base, data.lang, '')} title={SITE_TITLE}>
		<span class="brand-mark" aria-hidden="true">M</span>
		<span class="brand-text">{s.siteShort}</span>
	</a>
	<div class="topbar-actions">
		<!-- Full page load back to the map: the docs styles stay out of the map page. -->
		<a class="demo-link map-link" href="{data.base}/" data-sveltekit-reload>{s.backToMap}</a>
		<SearchDialog lang={data.lang} base={data.base} />
		<a class="demo-link" href={pagePath(data.base, data.lang, 'demo')}>{s.demo}</a>
		<VersionBadge lang={data.lang} version={data.version} />
		<LanguageSwitcher lang={data.lang} />
		<ThemeToggle lang={data.lang} />
	</div>
</header>
<div class="shell">
	<Sidebar lang={data.lang} nav={data.nav} base={data.base} />
	{@render children()}
</div>
