<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { LANG_NAMES, LANGS, t, type Lang } from '../i18n.js';
	import { docsState, rememberLang } from '../state.svelte.js';

	let { lang }: { lang: Lang } = $props();

	/**
	 * The section being read: the last heading above the top quarter of the window.
	 * Measured on click, because diagrams and the demo change the layout after the
	 * last scroll event.
	 */
	function visibleSection(): string {
		let current = '';
		for (const heading of document.querySelectorAll<HTMLElement>('article h2[id], article h3[id], article h4[id]')) {
			if (heading.getBoundingClientRect().top >= window.innerHeight * 0.25) break;
			current = heading.id;
		}
		return current;
	}

	/** Same page, section and search in the other language: /docs/zh-CN/x?q=…#y → /docs/en-US/x?q=…#y. */
	function targetHref(target: Lang, measure = false): string {
		const url = new URL(page.url.href);
		url.pathname = url.pathname.replace(`/docs/${lang}`, `/docs/${target}`);
		if (docsState.searchOpen && docsState.searchQuery) url.searchParams.set('q', docsState.searchQuery);
		const anchor = (measure ? visibleSection() : docsState.activeHeading) || page.url.hash.slice(1);
		url.hash = anchor ? `#${anchor}` : '';
		return url.pathname + url.search + url.hash;
	}

	async function choose(event: MouseEvent, target: Lang) {
		if (target === lang || event.metaKey || event.ctrlKey || event.shiftKey) return;
		event.preventDefault();
		rememberLang(target);
		const href = targetHref(target, true);
		// goto() scrolls to the element of the #hash (or to the top without one).
		await goto(href);
	}
</script>

<div class="lang-switch" role="group" aria-label={t(lang).language}>
	{#each LANGS as option (option)}
		<a
			href={targetHref(option)}
			hreflang={option}
			lang={option}
			aria-current={option === lang ? 'true' : undefined}
			class:active={option === lang}
			onclick={(event) => choose(event, option)}>{LANG_NAMES[option]}</a
		>
	{/each}
</div>
