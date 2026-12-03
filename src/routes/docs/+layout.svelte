<script lang="ts">
	// Docs-only global styles. Links between the map and the docs do a full page load
	// (data-sveltekit-reload), so these styles never reach the map page.
	import '#site/docs/styles.css';

	let { children } = $props();

	// Applies the saved colour scheme before the first paint (no flash).
	const themeScript = `<script>try{const s=localStorage.getItem('docs-theme');const d=s?s==='dark':matchMedia('(prefers-color-scheme: dark)').matches;document.documentElement.dataset.theme=d?'dark':'light'}catch{document.documentElement.dataset.theme='light'}<\/script>`;
</script>

<svelte:head>
	<!-- eslint-disable-next-line svelte/no-at-html-tags -- static inline script, no user data -->
	{@html themeScript}
</svelte:head>

{@render children()}
