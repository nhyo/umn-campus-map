<script lang="ts">
	import { ArrowDownUp, LoaderCircle, X } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import {
		getRouteInstructions,
		planHybridRoute,
		type PlannedRoute,
		type RouteGraph,
		type RoutingBuilding
	} from '#lib/routing.js';
	import { getRouteGraph } from '#site/map/route-data.js';
	import { ROUTE_MODE_COLORS, ROUTE_MODE_LABELS } from '#lib';
	import { formatLength } from './config.js';

	let {
		route = $bindable(null),
		onClose
	}: {
		/** The planned route, shown on the map by the page. */
		route?: PlannedRoute | null;
		onClose?: () => void;
	} = $props();

	let graph = $state.raw<RouteGraph | null>(null);
	let loadError = $state<string | null>(null);
	let planning = $state(false);

	let fromId = $state('01-050');
	let toId = $state('01-068');
	let fromFloor = $state('');
	let toFloor = $state('');
	let requireAccessible = $state(false);
	let avoidStairs = $state(false);
	let allowFullExternalFallback = $state(false);
	let maxOutdoor = $state(350);

	const buildings = $derived(
		(graph?.buildings ?? [])
			.filter((b: RoutingBuilding) => b.gopherWay || b.entranceNodeIds.length > 0)
			.toSorted((a, b) => a.name.localeCompare(b.name))
	);

	/** Floors of a building that have route nodes. */
	function floorsOf(buildingId: string): string[] {
		if (!graph) return [];
		const floors = new Set<string>();
		for (const node of graph.nodes) {
			if (node.buildingId === buildingId && node.floor && node.type !== 'entrance') floors.add(node.floor);
		}
		return [...floors].sort();
	}

	const fromFloors = $derived(graph ? floorsOf(fromId) : []);
	const toFloors = $derived(graph ? floorsOf(toId) : []);

	onMount(() => {
		// The routing data (about 2 MB) is only fetched once the panel is opened.
		getRouteGraph()
			.then((value) => (graph = value))
			.catch((error: unknown) => {
				console.error('Unable to load the routing data.', error);
				loadError = 'The routing data could not be loaded.';
			});
	});

	function swap() {
		[fromId, toId] = [toId, fromId];
		[fromFloor, toFloor] = [toFloor, fromFloor];
	}

	async function plan(event: SubmitEvent) {
		event.preventDefault();
		if (!graph) return;
		planning = true;
		try {
			route = await planHybridRoute({
				graph,
				origin: { buildingId: fromId, floor: fromFloor || undefined },
				destination: { buildingId: toId, floor: toFloor || undefined },
				preferences: {
					requireAccessible,
					avoidStairs,
					maxOutdoorDistanceMeters: maxOutdoor
				},
				allowFullExternalFallback
			});
		} finally {
			planning = false;
		}
	}

	const strategyLabel: Record<string, string> = {
		'gopher-way-only': 'Gopher Way only',
		'gopher-way-with-outdoor-connector': 'Gopher Way with short outdoor walks',
		'outdoor-only': 'Outdoor walk only',
		'full-external-fallback': 'Outdoor route (does not use the Gopher Way)',
		none: 'No route'
	};
</script>

<div class="directions">
	<div class="head">
		<h2>Directions</h2>
		{#if onClose}
			<button type="button" class="icon" aria-label="Close directions" onclick={onClose}>
				<X size={18} />
			</button>
		{/if}
	</div>

	{#if loadError}
		<p class="error" role="alert">{loadError}</p>
	{:else if !graph}
		<p class="muted"><LoaderCircle size={16} class="spin" aria-hidden="true" /> Loading routing data…</p>
	{:else}
		<form onsubmit={plan}>
			<label>
				<span>From</span>
				<select bind:value={fromId} onchange={() => (fromFloor = '')}>
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}{building.gopherWay ? '' : ' (no Gopher Way)'}</option>
					{/each}
				</select>
			</label>
			{#if fromFloors.length > 1}
				<label class="floor">
					<span>Floor</span>
					<select bind:value={fromFloor}>
						<option value="">Any</option>
						{#each fromFloors as floor (floor)}<option value={floor}>{floor}</option>{/each}
					</select>
				</label>
			{/if}
			<button type="button" class="swap" onclick={swap} aria-label="Swap start and destination">
				<ArrowDownUp size={16} />
			</button>
			<label>
				<span>To</span>
				<select bind:value={toId} onchange={() => (toFloor = '')}>
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}{building.gopherWay ? '' : ' (no Gopher Way)'}</option>
					{/each}
				</select>
			</label>
			{#if toFloors.length > 1}
				<label class="floor">
					<span>Floor</span>
					<select bind:value={toFloor}>
						<option value="">Any</option>
						{#each toFloors as floor (floor)}<option value={floor}>{floor}</option>{/each}
					</select>
				</label>
			{/if}

			<fieldset>
				<legend>Preferences</legend>
				<label class="check"><input type="checkbox" bind:checked={requireAccessible} /> Step-free only</label>
				<label class="check"><input type="checkbox" bind:checked={avoidStairs} /> Avoid stairs</label>
				<label class="check">
					<input type="checkbox" bind:checked={allowFullExternalFallback} />
					Allow an outdoor-only route when the Gopher Way cannot be used
				</label>
				<label class="range">
					<span>Longest outdoor walk: {maxOutdoor} m</span>
					<input type="range" min="50" max="800" step="25" bind:value={maxOutdoor} />
				</label>
			</fieldset>

			<button type="submit" class="primary" disabled={planning || fromId === toId && fromFloor === toFloor}>
				{planning ? 'Planning…' : 'Find route'}
			</button>
		</form>

		{#if route}
			<section class="result" aria-live="polite">
				{#if route.status === 'success'}
					<p class="strategy">{strategyLabel[route.routeStrategy]}</p>
					<p class="total">
						{formatLength(route.distanceMeters)} · about {Math.max(1, Math.round(route.estimatedSeconds / 60))} min
						· {Math.round(route.summary.gopherWayShare * 100)}% Gopher Way
					</p>
					<ol class="legs">
						{#each route.legs as leg, i (i)}
							<li>
								<span
									class="swatch"
									class:external={leg.source === 'external'}
									style:background={ROUTE_MODE_COLORS[leg.mode]}
								></span>
								<div>
									<strong>{ROUTE_MODE_LABELS[leg.mode]}</strong>
									<small>{formatLength(leg.distanceMeters)}{leg.source === 'external' ? ` · ${leg.providerId}` : ''}</small>
									{#each leg.instructions as line, j (j)}<p>{line}</p>{/each}
								</div>
							</li>
						{/each}
					</ol>
					{#if route.warnings.length}
						<ul class="warnings">
							{#each route.warnings as warning, i (i)}
								<li class={warning.severity}>{warning.message}</li>
							{/each}
						</ul>
					{/if}
				{:else}
					<p class="strategy">No route</p>
					<ul class="warnings">
						{#each getRouteInstructions(route).concat(route.reasons ?? []) as line, i (i)}
							<li class="warning">{line}</li>
						{/each}
					</ul>
				{/if}
				<button type="button" class="link" onclick={() => (route = null)}>Clear route</button>
			</section>
		{/if}
	{/if}
</div>

<style>
	.directions {
		display: grid;
		gap: 0.8rem;
		font-size: 0.9rem;
	}

	.head {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}

	h2 {
		margin: 0;
		color: #7a0019;
		font-size: 1.1rem;
	}

	form {
		display: grid;
		gap: 0.55rem;
	}

	label {
		display: grid;
		gap: 0.2rem;
		font-weight: 650;
	}

	label span {
		color: #5b5254;
		font-size: 0.8rem;
	}

	select {
		width: 100%;
		padding: 0.45rem;
		border: 1px solid #d8d2d3;
		border-radius: 0.5rem;
		font: inherit;
	}

	.floor {
		margin-left: 1rem;
	}

	fieldset {
		display: grid;
		gap: 0.35rem;
		margin: 0.2rem 0 0;
		padding: 0.55rem 0.7rem;
		border: 1px solid #e4dfe0;
		border-radius: 0.6rem;
	}

	legend {
		color: #5b5254;
		font-size: 0.8rem;
		font-weight: 700;
	}

	.check {
		display: flex;
		gap: 0.45rem;
		align-items: flex-start;
		font-weight: 500;
	}

	.range input {
		width: 100%;
	}

	button {
		font: inherit;
		cursor: pointer;
	}

	.icon,
	.swap {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		border: 1px solid #d8d2d3;
		border-radius: 999px;
		color: #7a0019;
		background: #fff;
	}

	.swap {
		justify-self: end;
		margin: -0.2rem 0;
	}

	.primary {
		padding: 0.6rem;
		border: 0;
		border-radius: 0.6rem;
		color: #fff;
		background: #7a0019;
		font-weight: 750;
	}

	.primary:disabled {
		opacity: 0.55;
		cursor: default;
	}

	.link {
		justify-self: start;
		padding: 0;
		border: 0;
		color: #7a0019;
		background: none;
		text-decoration: underline;
	}

	.result {
		display: grid;
		gap: 0.5rem;
		padding-top: 0.6rem;
		border-top: 1px solid #e4dfe0;
	}

	.strategy {
		margin: 0;
		color: #7a0019;
		font-weight: 800;
	}

	.total,
	.muted {
		margin: 0;
		color: #5b5254;
	}

	.muted :global(.spin) {
		vertical-align: -0.2rem;
		animation: spin 900ms linear infinite;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}

	.legs {
		display: grid;
		gap: 0.6rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.legs li {
		display: grid;
		grid-template-columns: 0.4rem 1fr;
		gap: 0.6rem;
	}

	.swatch {
		border-radius: 999px;
	}

	.swatch.external {
		opacity: 0.55;
	}

	.legs small {
		margin-left: 0.35rem;
		color: #6b6567;
	}

	.legs p {
		margin: 0.15rem 0 0;
		color: #4b4244;
	}

	.warnings {
		display: grid;
		gap: 0.3rem;
		margin: 0;
		padding-left: 1.1rem;
		color: #5b5254;
		font-size: 0.82rem;
	}

	.warnings .warning,
	.warnings .error {
		color: #8a3b00;
	}

	.error {
		color: #7a0019;
	}
</style>
