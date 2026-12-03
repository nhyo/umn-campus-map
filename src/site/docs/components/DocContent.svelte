<script lang="ts">
	import { onMount } from 'svelte';
	import RouteDemo from '#site/components/RouteDemo.svelte';
	import { t, type Lang } from '../i18n.js';

	let { html, lang }: { html: string; lang: Lang } = $props();

	const EMBED = '<div data-embed="route-demo"></div>';
	const parts = $derived(html.split(EMBED));

	let root: HTMLElement;

	// Copy buttons of code blocks (one delegated listener).
	async function onClick(event: MouseEvent) {
		const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-copy]');
		if (!button) return;
		const code = button.closest('.code-block')?.querySelector('code')?.textContent ?? '';
		try {
			await navigator.clipboard.writeText(code);
			button.textContent = button.dataset.done ?? 'Copied';
		} catch {
			button.textContent = button.dataset.fail ?? 'Copy failed';
		}
		setTimeout(() => (button.textContent = button.dataset.label ?? 'Copy'), 1600);
	}

	// Mermaid is large: it is loaded only on pages that have a diagram.
	async function renderDiagrams() {
		const blocks = [...root.querySelectorAll<HTMLElement>('[data-mermaid]')];
		if (!blocks.length) return;
		try {
			const { default: mermaid } = await import('mermaid');
			const dark = document.documentElement.dataset.theme === 'dark';
			mermaid.initialize({ startOnLoad: false, theme: dark ? 'dark' : 'default', securityLevel: 'strict' });
			for (const [i, block] of blocks.entries()) {
				const source = block.querySelector('.mermaid-source code')?.textContent ?? '';
				const target = block.querySelector<HTMLElement>('.mermaid-render');
				if (!target) continue;
				const { svg } = await mermaid.render(`mermaid-${Date.now()}-${i}`, source);
				target.innerHTML = svg;
				target.removeAttribute('aria-hidden');
				target.setAttribute('role', 'img');
			}
		} catch (error) {
			console.error(error);
			for (const block of blocks) {
				const target = block.querySelector('.mermaid-render');
				if (target && !target.innerHTML) target.textContent = t(lang).mermaidError;
				block.querySelector('details')?.setAttribute('open', '');
			}
		}
	}

	onMount(() => {
		renderDiagrams();
		// Re-render diagrams when the colour scheme changes.
		const observer = new MutationObserver(() => renderDiagrams());
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
		return () => observer.disconnect();
	});

	// Client-side navigation to another page reuses this component: render its diagrams.
	$effect(() => {
		void html;
		if (root) queueMicrotask(renderDiagrams);
	});
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
<div class="prose" bind:this={root} onclick={onClick}>
	{#each parts as part, i (i)}
		<!-- eslint-disable-next-line svelte/no-at-html-tags -->
		{@html part}
		{#if i < parts.length - 1}
			<div class="embedded-demo"><RouteDemo {lang} compact /></div>
		{/if}
	{/each}
</div>
