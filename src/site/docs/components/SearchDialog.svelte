<script lang="ts">
	import { goto, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import { onMount, tick } from 'svelte';
	import { LANG_NAMES, t, type Lang } from '../i18n.js';
	import { pagePath } from '../nav.js';
	import { docsState } from '../state.svelte.js';

	interface Entry {
		slug: string;
		title: string;
		id: string;
		heading: string;
		text: string;
		lang: Lang;
	}
	interface Hit {
		entry: Entry;
		score: number;
		snippet: string;
	}

	let { lang, base }: { lang: Lang; base: string } = $props();
	const s = $derived(t(lang));

	let dialog: HTMLDialogElement;
	let input: HTMLInputElement | undefined = $state();
	let index = $state.raw<Entry[] | null>(null);
	let loadedLang: Lang | null = null;
	let loadError = $state(false);
	let selected = $state(0);

	async function loadIndex() {
		if (index && loadedLang === lang) return;
		loadError = false;
		try {
			const response = await fetch(`${base}/docs/search/${lang}.json`);
			if (!response.ok) throw new Error(String(response.status));
			index = (await response.json()) as Entry[];
			loadedLang = lang;
		} catch {
			loadError = true;
		}
	}

	const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

	function snippetOf(text: string, terms: string[]): string {
		const lower = text.toLowerCase();
		const at = Math.max(0, Math.min(...terms.map((term) => lower.indexOf(term)).filter((i) => i >= 0)));
		const start = Math.max(0, at - 50);
		let piece = escape((start > 0 ? '…' : '') + text.slice(start, start + 170) + (start + 170 < text.length ? '…' : ''));
		for (const term of terms) {
			if (!term) continue;
			piece = piece.replace(new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), (m) => `<mark>${m}</mark>`);
		}
		return piece;
	}

	// Every term must appear (case-insensitive substring, so Chinese works without word
	// splitting); headings and titles weigh more than body text.
	const hits = $derived.by((): Hit[] => {
		const query = docsState.searchQuery.trim().toLowerCase();
		if (!index || !query) return [];
		const terms = query.split(/\s+/).filter(Boolean);
		const results: Hit[] = [];
		for (const entry of index) {
			const heading = `${entry.title} ${entry.heading}`.toLowerCase();
			const body = entry.text.toLowerCase();
			if (!terms.every((term) => heading.includes(term) || body.includes(term))) continue;
			let score = 0;
			for (const term of terms) {
				if (entry.heading.toLowerCase().includes(term)) score += 6;
				if (entry.title.toLowerCase().includes(term)) score += 3;
				if (body.includes(term)) score += 1 + Math.min(3, body.split(term).length - 1) * 0.3;
			}
			results.push({ entry, score, snippet: snippetOf(entry.text || entry.heading, terms) });
		}
		return results.sort((a, b) => b.score - a.score).slice(0, 30);
	});

	const hrefOf = (entry: Entry) => `${pagePath(base, lang, entry.slug)}${entry.id ? `#${entry.id}` : ''}`;

	function syncUrl() {
		const url = new URL(page.url.href);
		if (docsState.searchOpen && docsState.searchQuery) url.searchParams.set('q', docsState.searchQuery);
		else url.searchParams.delete('q');
		if (url.href !== page.url.href) replaceState(url, page.state);
	}

	export async function open() {
		docsState.searchOpen = true;
		if (!dialog.open) dialog.showModal();
		await loadIndex();
		await tick();
		input?.focus();
		input?.select();
		syncUrl();
	}

	function close() {
		if (dialog.open) dialog.close();
	}

	function onClose() {
		docsState.searchOpen = false;
		syncUrl();
	}

	async function openHit(hit: Hit | undefined) {
		if (!hit) return;
		close();
		await goto(hrefOf(hit.entry));
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			selected = Math.min(selected + 1, hits.length - 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			selected = Math.max(selected - 1, 0);
		} else if (event.key === 'Enter') {
			event.preventDefault();
			openHit(hits[selected]);
		}
	}

	onMount(() => {
		// ?q= in the address (for example after a language switch) reopens the search.
		const q = page.url.searchParams.get('q');
		if (q) {
			docsState.searchQuery = q;
			open();
		}
		const shortcut = (event: KeyboardEvent) => {
			const typing = event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName);
			if ((event.key === 'k' && (event.ctrlKey || event.metaKey)) || (event.key === '/' && !typing)) {
				event.preventDefault();
				open();
			}
		};
		window.addEventListener('keydown', shortcut);
		return () => window.removeEventListener('keydown', shortcut);
	});

	// The language changed while the dialog is open: load that language's index.
	$effect(() => {
		if (docsState.searchOpen && loadedLang && loadedLang !== lang) loadIndex();
	});
</script>

<button type="button" class="search-button" onclick={open}>
	<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2" /><path d="m20 20-3.5-3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" /></svg>
	<span>{s.search}</span><kbd>Ctrl K</kbd>
</button>

<dialog bind:this={dialog} class="search-dialog" onclose={onClose} aria-label={s.search}>
	<div class="search-box">
		<input
			bind:this={input}
			type="search"
			placeholder={s.searchPlaceholder}
			aria-label={s.search}
			bind:value={docsState.searchQuery}
			oninput={() => {
				selected = 0;
				syncUrl();
			}}
			onkeydown={onKeydown}
		/>
		<button type="button" class="icon-button" onclick={close} aria-label="Esc">Esc</button>
	</div>
	<div class="search-results" role="listbox" aria-label={s.search}>
		{#if loadError}
			<p class="search-note">{s.searchError}</p>
		{:else if !index}
			<p class="search-note">{s.searchLoading}</p>
		{:else if !docsState.searchQuery.trim()}
			<p class="search-note">{s.searchHint}</p>
		{:else if !hits.length}
			<p class="search-note">{s.searchNoResults}</p>
		{:else}
			<p class="search-note">{s.searchResults(hits.length)} · {s.searchKeys}</p>
			{#each hits as hit, i (hrefOf(hit.entry) + i)}
				<a
					href={hrefOf(hit.entry)}
					class="search-hit"
					class:selected={i === selected}
					role="option"
					aria-selected={i === selected}
					onclick={(event) => {
						event.preventDefault();
						openHit(hit);
					}}
					onmouseenter={() => (selected = i)}
				>
					<span class="hit-title" lang={hit.entry.lang}
						>{hit.entry.title}{hit.entry.heading ? ` › ${hit.entry.heading}` : ''}<span
							class="hit-lang"
							class:other={hit.entry.lang !== lang}
							lang={hit.entry.lang}>{LANG_NAMES[hit.entry.lang]}</span
						></span
					>
					<!-- eslint-disable-next-line svelte/no-at-html-tags -->
					<span class="hit-snippet">{@html hit.snippet}</span>
				</a>
			{/each}
		{/if}
	</div>
</dialog>
