<script lang="ts">
	// Building search box: local exact / fuzzy search (plus an optional remote provider),
	// keyboard navigation, and the chosen BuildingSearchResult as the value.
	import type { BuildingSearchProvider, BuildingSearchResult } from '#lib/routing.js';
	import type { UiLang } from '#site/map/route-format.js';

	let {
		lang,
		label,
		provider,
		value = $bindable(null),
		onSelect
	}: {
		lang: UiLang;
		label: string;
		provider: BuildingSearchProvider | null;
		value?: BuildingSearchResult | null;
		onSelect?: (result: BuildingSearchResult) => void;
	} = $props();

	const id = `search-${Math.random().toString(36).slice(2, 8)}`;
	let query = $state('');
	let results = $state.raw<BuildingSearchResult[]>([]);
	let open = $state(false);
	let active = $state(0);
	let searching = 0;

	$effect(() => {
		// Show the chosen building's name in the box.
		if (value && !open) query = value.name;
	});

	async function search(text: string) {
		const ticket = ++searching;
		if (!provider || !text.trim()) {
			results = [];
			return;
		}
		const found = await provider.search({ query: text, limit: 8 });
		if (ticket === searching) {
			results = found;
			active = 0;
		}
	}

	function choose(result: BuildingSearchResult) {
		value = result;
		query = result.name;
		open = false;
		onSelect?.(result);
	}

	function onKeydown(event: KeyboardEvent) {
		if (!open || !results.length) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			active = (active + 1) % results.length;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			active = (active - 1 + results.length) % results.length;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			choose(results[active]);
		} else if (event.key === 'Escape') {
			open = false;
		}
	}

	const matchLabel = (result: BuildingSearchResult) =>
		result.matchType === 'exact'
			? lang === 'zh-CN'
				? '精确'
				: 'exact'
			: result.matchType === 'fuzzy'
				? lang === 'zh-CN'
					? '模糊'
					: 'fuzzy'
				: lang === 'zh-CN'
					? '外部'
					: 'external';
</script>

<div class="building-search">
	<label for={id}>{label}</label>
	<input
		{id}
		type="text"
		role="combobox"
		autocomplete="off"
		aria-expanded={open && results.length > 0}
		aria-controls="{id}-list"
		placeholder={lang === 'zh-CN' ? '输入建筑名称或编号，如 Keller、01-165' : 'Building name or code, e.g. Keller, 01-165'}
		bind:value={query}
		oninput={() => {
			open = true;
			search(query);
		}}
		onfocus={() => {
			open = true;
			search(query);
		}}
		onblur={() => setTimeout(() => (open = false), 150)}
		onkeydown={onKeydown}
	/>
	{#if open && results.length}
		<ul id="{id}-list" role="listbox">
			{#each results as result, i (result.buildingId + result.providerId)}
				<li role="option" aria-selected={i === active}>
					<button type="button" class:active={i === active} onmousedown={(event) => event.preventDefault()} onclick={() => choose(result)}>
						<span class="name">{result.name}</span>
						<span class="meta"><code>{result.buildingId}</code> · {matchLabel(result)} · {result.score}</span>
					</button>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.building-search {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}
	label {
		font-size: 13px;
		font-weight: 600;
	}
	input {
		height: 38px;
		padding: 0 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 14px;
	}
	ul {
		position: absolute;
		top: 100%;
		left: 0;
		right: 0;
		z-index: 1000;
		margin: 4px 0 0;
		padding: 4px;
		list-style: none;
		background: var(--bg);
		border: 1px solid var(--border);
		border-radius: 8px;
		box-shadow: var(--shadow);
		max-height: 280px;
		overflow-y: auto;
	}
	button {
		display: flex;
		flex-direction: column;
		width: 100%;
		padding: 6px 8px;
		border: none;
		border-radius: 6px;
		background: none;
		color: var(--text);
		text-align: left;
		font: inherit;
		cursor: pointer;
	}
	button.active {
		background: color-mix(in srgb, var(--accent) 14%, transparent);
	}
	.name {
		font-size: 14px;
	}
	.meta {
		font-size: 12px;
		color: var(--muted);
	}
</style>
