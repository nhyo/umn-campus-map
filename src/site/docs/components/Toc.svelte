<script lang="ts">
	import { onMount } from 'svelte';
	import { t, type Lang } from '../i18n.js';
	import type { TocEntry } from '../markdown.js';
	import { docsState } from '../state.svelte.js';

	let { lang, toc }: { lang: Lang; toc: TocEntry[] } = $props();

	// Scroll spy: the last heading above the top quarter of the window is the current one.
	onMount(() => {
		const update = () => {
			let current = '';
			for (const entry of toc) {
				const element = document.getElementById(entry.id);
				if (element && element.getBoundingClientRect().top < window.innerHeight * 0.25) current = entry.id;
			}
			docsState.activeHeading = current;
		};
		update();
		window.addEventListener('scroll', update, { passive: true });
		return () => window.removeEventListener('scroll', update);
	});
</script>

{#if toc.length}
	<nav class="toc" aria-label={t(lang).onThisPage}>
		<p class="toc-title">{t(lang).onThisPage}</p>
		<ul>
			{#each toc as entry (entry.id)}
				<li class="depth-{entry.depth}">
					<a href="#{entry.id}" class:active={docsState.activeHeading === entry.id}>{entry.text}</a>
				</li>
			{/each}
		</ul>
	</nav>
{/if}
