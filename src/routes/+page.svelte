<script lang="ts">
	import { BookOpen, ChevronDown, ChevronUp, Info, Route, Search } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import {
		CampusMap,
		type CampusBuilding,
		type CampusMapIndex,
		type GopherWaySegment,
		type GopherWayStatus
	} from '#lib';
	import AboutPanel from '../site/AboutPanel.svelte';
	import DetailsPanel from '../site/DetailsPanel.svelte';
	import DirectionsPanel from '../site/DirectionsPanel.svelte';
	import type { PlannedRoute } from '#lib/routing.js';
	import { getBuildingInfo } from '#lib/building-info.js';
	import { gopherWaySources } from '../site/config.js';
	import { createMapPicker } from '#site/map/map-picker.js';
	import { parseRouteLink } from '#site/map/route-link.js';

	const picker = createMapPicker();

	let index = $state.raw<CampusMapIndex | null>(null);
	let status = $state<GopherWayStatus>(gopherWaySources ? 'loading' : 'unconfigured');
	let gopherWayMode = $state(false);
	let selectedBuildingId = $state<string | null>(null);
	let selectedFloor = $state<string | null>(null);
	let selectedSegmentId = $state<string | null>(null);

	let query = $state('');
	let resultsOpen = $state(false);
	let activeResult = $state(0);
	let showAbout = $state(false);
	let showDirections = $state(false);
	let plannedRoute = $state.raw<PlannedRoute | null>(null);
	let sheetExpanded = $state(false);
	let sheetHeight = $state(0);
	let viewportWidth = $state(0);

	const wide = $derived(viewportWidth >= 768);
	const buildingsById = $derived(new Map(index?.buildings.map((b) => [b.id, b]) ?? []));
	const segmentsById = $derived(
		new Map<string, GopherWaySegment>(index?.segments.map((s) => [s.id, s]) ?? [])
	);
	const searchable = $derived(index?.buildings.filter((building) => building.inCoverage) ?? []);
	const selectedBuilding = $derived(
		selectedBuildingId ? buildingsById.get(selectedBuildingId) : undefined
	);

	const results = $derived.by(() => {
		const text = query.trim().toLowerCase();
		if (!text) return [];
		return searchable.filter((building) => searchText(building).includes(text)).slice(0, 8);
	});

	/** Name, data ID, official name, abbreviation and street address, lower-cased. */
	function searchText(building: CampusBuilding): string {
		const info = getBuildingInfo(building.code);
		return [
			building.name,
			building.code,
			info?.officialName,
			info?.abbreviation,
			info?.address?.street
		]
			.filter(Boolean)
			.join(' | ')
			.toLowerCase();
	}

	const focusPadding = $derived(wide ? {} : { bottom: sheetHeight });
	const searchPlaceholder = $derived(
		status === 'ready'
			? `Search ${searchable.length} Gopher Way buildings`
			: status === 'loading'
				? 'Loading buildings…'
				: 'Building search needs Gopher Way data'
	);

	function chooseBuilding(building: CampusBuilding) {
		selectedBuildingId = building.id;
		selectedFloor = null;
		selectedSegmentId = null;
		gopherWayMode = true;
		showAbout = false;
		showDirections = false;
		sheetExpanded = true;
		query = '';
		resultsOpen = false;
	}

	function clearSelection() {
		selectedBuildingId = null;
		selectedFloor = null;
		selectedSegmentId = null;
	}

	function onSearchKeydown(event: KeyboardEvent) {
		if (!results.length) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			resultsOpen = true;
			activeResult = (activeResult + 1) % results.length;
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			activeResult = (activeResult - 1 + results.length) % results.length;
		} else if (event.key === 'Enter') {
			event.preventDefault();
			chooseBuilding(results[activeResult] ?? results[0]);
		} else if (event.key === 'Escape') {
			resultsOpen = false;
		}
	}

	/** A link to a route opens the directions, which read and plan it. */
	function openRouteLink() {
		if (!parseRouteLink(location.hash)) return;
		showDirections = true;
		showAbout = false;
		sheetExpanded = true;
	}
	onMount(openRouteLink);

	// Map clicks open the sheet so the selection's details are visible.
	$effect(() => {
		if (selectedBuildingId && !showDirections) {
			sheetExpanded = true;
			showAbout = false;
		}
	});
</script>

<svelte:window bind:innerWidth={viewportWidth} onhashchange={openRouteLink} />

<svelte:head>
	<title>UMN Campus Explorer | Gopher Way map</title>
	<meta
		name="description"
		content="Explore the University of Minnesota Twin Cities Gopher Way: search buildings, pick floors and inspect indoor route segments."
	/>
</svelte:head>

<div class="app">
	<header class="topbar">
		<div class="brand">
			<h1>UMN Campus Explorer</h1>
			<nav class="actions" aria-label="Site">
				<button
					type="button"
					class="about-button"
					aria-pressed={showAbout}
					onclick={() => {
						showAbout = !showAbout;
						showDirections = false;
						sheetExpanded = true;
					}}
				>
					<Info size={16} aria-hidden="true" />
					About &amp; legend
				</button>
				<button
					type="button"
					class="about-button"
					aria-pressed={showDirections}
					onclick={() => {
						showDirections = !showDirections;
						showAbout = false;
						sheetExpanded = true;
					}}
				>
					<Route size={16} aria-hidden="true" />
					Directions
				</button>
				<!-- Full page load: the docs bring their own global styles. -->
				<a
					class="about-button"
					href={resolve('/docs')}
					aria-label="Documentation"
					title="Technical documentation (中文 / English)"
					data-sveltekit-reload
				>
					<BookOpen size={16} aria-hidden="true" />
					Docs
				</a>
			</nav>
		</div>

		<div class="search">
			<Search size={18} aria-hidden="true" />
			<input
				type="search"
				role="combobox"
				aria-label="Search buildings"
				aria-expanded={resultsOpen && results.length > 0}
				aria-controls="search-results"
				aria-autocomplete="list"
				aria-activedescendant={resultsOpen && results.length
					? `result-${activeResult}`
					: undefined}
				placeholder={searchPlaceholder}
				disabled={status !== 'ready'}
				bind:value={query}
				oninput={() => {
					resultsOpen = true;
					activeResult = 0;
				}}
				onfocus={() => (resultsOpen = true)}
				onblur={() => setTimeout(() => (resultsOpen = false), 150)}
				onkeydown={onSearchKeydown}
			/>
			{#if resultsOpen && query.trim()}
				<ul id="search-results" role="listbox" aria-label="Matching buildings">
					{#each results as building, i (building.id)}
						<li
							id={`result-${i}`}
							role="option"
							aria-selected={i === activeResult}
							class:active={i === activeResult}
							onmousedown={(event) => {
								event.preventDefault();
								chooseBuilding(building);
							}}
						>
							<span>{building.name}</span>
							<small>
								{[getBuildingInfo(building.code)?.abbreviation, ...building.floors.map((f) => f.label)]
									.filter(Boolean)
									.join(' · ')}
							</small>
						</li>
					{:else}
						<li class="empty" role="presentation">No Gopher Way building matches “{query}”.</li>
					{/each}
				</ul>
			{/if}
		</div>
	</header>

	<div class="map-area">
		<CampusMap
			{gopherWaySources}
			variant="fill"
			selectable
			showLegend={false}
			label="UMN Twin Cities campus map with Gopher Way layer"
			{focusPadding}
			bind:gopherWayMode
			bind:selectedBuildingId
			bind:selectedFloor
			bind:selectedSegmentId
			onIndexReady={(value) => (index = value)}
			onStatusChange={(value) => (status = value)}
			{plannedRoute}
			onMapReady={picker.attach}
		/>
	</div>

	<section
		class="sheet"
		class:expanded={sheetExpanded || wide}
		aria-label="Details"
		bind:clientHeight={sheetHeight}
	>
		{#if !wide}
			<button
				type="button"
				class="sheet-toggle"
				aria-expanded={sheetExpanded}
				onclick={() => (sheetExpanded = !sheetExpanded)}
			>
				<span class="grip" aria-hidden="true"></span>
				<span class="sheet-title">
					{#if showDirections}
						Directions
					{:else if selectedBuilding && !showAbout}
						{sheetExpanded ? 'Building details' : selectedBuilding.name}
					{:else if showAbout}
						About this map
					{:else if status === 'ready'}
						Search or tap a building in Gopher Way mode
					{:else if status === 'loading'}
						Loading Gopher Way data…
					{:else if status === 'error'}
						Gopher Way data unavailable · base map only
					{:else}
						Base map only · Gopher Way data not configured
					{/if}
				</span>
				{#if sheetExpanded}
					<ChevronDown size={18} aria-hidden="true" />
				{:else}
					<ChevronUp size={18} aria-hidden="true" />
				{/if}
			</button>
		{/if}

		{#if sheetExpanded || wide}
			<div class="sheet-body">
				{#if showDirections}
					<DirectionsPanel bind:route={plannedRoute} {picker} onClose={() => (showDirections = false)} />
				{:else if selectedBuilding && !showAbout}
					<DetailsPanel
						building={selectedBuilding}
						{segmentsById}
						bind:selectedFloor
						bind:selectedSegmentId
						onClose={clearSelection}
					/>
				{:else}
					{#if !showAbout && status === 'ready'}
						<p class="hint">
							Search for a building, or turn on Gopher Way mode and tap a building or route on
							the map. Then pick a floor and a segment to see its details.
						</p>
					{/if}
					<AboutPanel {status} {index} dataConfigured={!!gopherWaySources} />
				{/if}
			</div>
		{/if}
	</section>
</div>

<style>
	:global(*) {
		box-sizing: border-box;
	}

	:global(body) {
		margin: 0;
		color: #211a1c;
		background: #e9e6e2;
		font-family:
			Inter,
			ui-sans-serif,
			system-ui,
			-apple-system,
			'Segoe UI',
			sans-serif;
	}

	.app {
		position: relative;
		display: grid;
		grid-template-rows: auto 1fr;
		grid-template-areas: 'top' 'map';
		height: 100dvh;
		overflow: hidden;
	}

	.topbar {
		z-index: 2;
		display: grid;
		gap: 0.5rem;
		padding: 0.6rem 0.75rem 0.7rem;
		background: #7a0019;
		grid-area: top;
	}

	.brand {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	h1 {
		margin: 0;
		white-space: nowrap;
		color: #fff;
		font-size: 1.05rem;
		letter-spacing: 0.01em;
	}

	.about-button {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		min-height: 2rem;
		padding: 0 0.7rem;
		border: 1px solid rgb(255 255 255 / 45%);
		border-radius: 999px;
		color: #fff;
		background: transparent;
		font: inherit;
		font-size: 0.8rem;
		font-weight: 650;
		white-space: nowrap;
		cursor: pointer;
	}

	a.about-button {
		text-decoration: none;
	}

	.about-button[aria-pressed='true'] {
		color: #7a0019;
		background: #ffcc33;
		border-color: #ffcc33;
	}

	.search {
		position: relative;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0 0.75rem;
		border-radius: 0.7rem;
		color: #6b6164;
		background: #fff;
	}

	.search input {
		flex: 1;
		min-width: 0;
		height: 2.6rem;
		border: 0;
		outline: 0;
		color: #211a1c;
		background: transparent;
		font: inherit;
		font-size: 1rem;
	}

	.search:focus-within {
		box-shadow: 0 0 0 3px #ffcc33;
	}

	.search ul {
		position: absolute;
		z-index: 10;
		top: calc(100% + 0.35rem);
		right: 0;
		left: 0;
		max-height: 18rem;
		margin: 0;
		padding: 0.3rem;
		overflow: auto;
		border-radius: 0.7rem;
		background: #fff;
		box-shadow: 0 0.75rem 2rem rgb(40 20 25 / 22%);
		list-style: none;
	}

	.search li {
		display: grid;
		gap: 0.1rem;
		padding: 0.55rem 0.65rem;
		border-radius: 0.5rem;
		color: #211a1c;
		cursor: pointer;
	}

	.search li small {
		color: #6b6164;
	}

	.search li.active {
		background: #fbecef;
	}

	.search li.empty {
		color: #6b6164;
		cursor: default;
	}

	.map-area {
		position: relative;
		z-index: 0;
		min-height: 0;
		grid-area: map;
	}

	.sheet {
		position: absolute;
		z-index: 1;
		right: 0.5rem;
		bottom: 1.35rem;
		left: 0.5rem;
		display: grid;
		max-height: 50dvh;
		overflow: hidden;
		border-radius: 1rem;
		background: #fff;
		box-shadow: 0 -0.25rem 1.5rem rgb(40 20 25 / 20%);
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto minmax(0, 1fr);
	}

	.sheet-toggle {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		min-height: 3.25rem;
		padding: 0.5rem 0.9rem;
		border: 0;
		color: #211a1c;
		background: transparent;
		font: inherit;
		font-weight: 700;
		text-align: left;
		cursor: pointer;
	}

	.grip {
		flex: none;
		width: 0.3rem;
		height: 1.6rem;
		border-radius: 999px;
		background: #d8d2d3;
	}

	.sheet-title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.sheet-body {
		display: grid;
		gap: 1.1rem;
		padding: 0.25rem 0.9rem 1rem;
		overflow: auto;
		font-size: 0.92rem;
		line-height: 1.45;
		align-content: start;
	}

	.hint {
		margin: 0;
		color: #4b4244;
	}

	button:focus-visible {
		outline: 2px solid #ffcc33;
		outline-offset: 2px;
	}

	@media (min-width: 768px) {
		.app {
			grid-template-columns: 24rem 1fr;
			grid-template-rows: auto 1fr;
			grid-template-areas: 'top map' 'sheet map';
		}

		.sheet {
			position: static;
			max-height: none;
			border-radius: 0;
			box-shadow: 1px 0 0 #d8d2d3;
			grid-area: sheet;
		}

		.sheet-body {
			padding-top: 1rem;
		}
	}
</style>
