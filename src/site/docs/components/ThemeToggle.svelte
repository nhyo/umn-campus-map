<script lang="ts">
	import { onMount } from 'svelte';
	import { t, type Lang } from '../i18n.js';

	let { lang }: { lang: Lang } = $props();
	let theme = $state<'light' | 'dark'>('light');

	onMount(() => {
		theme = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
	});

	function toggle() {
		theme = theme === 'dark' ? 'light' : 'dark';
		document.documentElement.dataset.theme = theme;
		try {
			localStorage.setItem('docs-theme', theme);
		} catch {
			// The choice then lasts for this page view only.
		}
	}
</script>

<button type="button" class="icon-button" onclick={toggle} aria-label={t(lang).toggleTheme} title={t(lang).toggleTheme}>
	{#if theme === 'dark'}
		<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2" /><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
	{:else}
		<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" /></svg>
	{/if}
	<span class="visually-hidden">{theme === 'dark' ? t(lang).themeDark : t(lang).themeLight}</span>
</button>
