<script module lang="ts">
	import type { MapPoint } from '#site/map/map-picker.js';

	type Side = 'origin' | 'destination';
	/** `located`: the device's own position. It is never put in a link. */
	type Point = MapPoint & { located?: boolean };

	// The form outlives the panel: the page removes the panel when it is closed (or the
	// sheet is folded) but keeps showing the planned route, and the two must agree.
	let fromId = $state('01-050');
	let toId = $state('01-068');
	let fromFloor = $state('');
	let toFloor = $state('');
	let requireAccessible = $state(false);
	let avoidStairs = $state(false);
	let allowFullExternalFallback = $state(false);
	let maxOutdoor = $state(350);
	let destinationChosen = $state(false);
	/** Clicked places without a building under them: the endpoint is the point itself. */
	let points = $state<Record<Side, Point | null>>({ origin: null, destination: null });
	/** Clicked places, building or not, for the A / B pins. */
	let pins = $state<Record<Side, MapPoint | null>>({ origin: null, destination: null });
	/** Ends that came from the device's position, whether that gave a building or a point. */
	let located = $state<Record<Side, boolean>>({ origin: false, destination: false });
	/** Counts changes, so a plan that was overtaken by one is dropped. */
	let revision = 0;
	/** The route link in the address bar that the form already stands for. */
	let currentLink = '';
</script>

<script lang="ts">
	import { ArrowDownUp, Link, LoaderCircle, LocateFixed, MapPin, X } from '@lucide/svelte';
	import { onDestroy, onMount } from 'svelte';
	import { replaceState } from '$app/navigation';
	import {
		getRouteInstructions,
		planHybridRoute,
		type HybridRouteEndpoint,
		type PlannedRoute,
		type RouteGraph,
		type RoutingBuilding
	} from '#lib/routing.js';
	import { getRouteGraph } from '#site/map/route-data.js';
	import { ROUTE_MODE_COLORS, ROUTE_MODE_LABELS } from '#lib';
	import type { FeatureCollection } from 'geojson';
	import { buildingsAt, type MapPicker } from '#site/map/map-picker.js';
	import { checkEndpoint } from '#site/map/route-endpoints.js';
	import { getCurrentLocation } from '#site/map/location-tracker.js';
	import { formatRouteLink, parseRouteLink, type LinkPlace } from '#site/map/route-link.js';
	import { formatLength, gopherWaySources } from './config.js';

	/** Select value of an endpoint that is a point on the map, not a building. */
	const ON_MAP = '@map';

	let {
		route = $bindable(null),
		picker,
		onClose
	}: {
		/** The planned route, shown on the map by the page. */
		route?: PlannedRoute | null;
		/** Picks places on the page's map. */
		picker: MapPicker;
		onClose?: () => void;
	} = $props();

	let graph = $state.raw<RouteGraph | null>(null);
	let loadError = $state<string | null>(null);
	let planning = $state(false);

	// Choosing the start and destination by clicking the map.
	let picking = $state<Side | null>(null);
	let pickError = $state<{ side: Side; text: string } | null>(null);
	let footprints = $state.raw<FeatureCollection | null>(null);

	let locating = $state(false);
	let locationNote = $state('');
	let linkError = $state(false);
	let copied = $state<'yes' | 'failed' | null>(null);
	let destroyed = false;
	onDestroy(() => (destroyed = true));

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
			.then((value) => {
				graph = value;
				// The defaults are UMN buildings; another campus's data does not have them.
				const known = new Set(value.buildings?.map((b) => b.id));
				if (!known.has(fromId)) fromId = '';
				if (!known.has(toId)) toId = '';
				if (!destroyed) openLink();
			})
			.catch((error: unknown) => {
				console.error('Unable to load the routing data.', error);
				loadError = 'The routing data could not be loaded.';
			});
		// Without footprints a click still gives a point.
		if (gopherWaySources) {
			fetch(gopherWaySources.buildings)
				.then((response) => (response.ok ? response.json() : null))
				.then((value) => (footprints = value))
				.catch((error: unknown) => console.warn('No building footprints for map clicks.', error));
		}
	});

	$effect(() => {
		picker.listen(picking ? pick : null);
		return () => picker.listen(null);
	});

	// The planned route draws its own A and B.
	$effect(() => {
		picker.showPins(route?.status === 'success' ? {} : { ...pins });
		return () => picker.showPins({});
	});

	function togglePick(side: Side) {
		picking = picking === side ? null : side;
		pickError = null;
		locationNote = '';
	}

	/** The planned route answers the form as it was: any change to the form takes it away. */
	function clearRoute() {
		dropPlan();
		showLink('');
	}

	function dropPlan() {
		revision += 1;
		planning = false;
		route = null;
		copied = null;
		linkError = false;
	}

	/** Puts a route link (or nothing) in the address bar, in place of the one there. */
	function showLink(link: string) {
		if (link === currentLink) return;
		currentLink = link;
		// Another `#…` than a route link is not ours to remove.
		if (link || parseRouteLink(location.hash)) replaceState(location.pathname + location.search + link, {});
	}

	/** One end for the link; nothing when it is where the user is. */
	function linkPlace(side: Side): LinkPlace | undefined {
		if (located[side]) return undefined;
		const id = side === 'origin' ? fromId : toId;
		const floor = side === 'origin' ? fromFloor : toFloor;
		const point = points[side];
		if (id === ON_MAP) return point ? { lat: point.lat, lng: point.lng } : undefined;
		return floor ? { buildingId: id, floor } : { buildingId: id };
	}

	/** Fills in the form from the route link in the address bar, and plans when both ends are there. */
	function openLink() {
		const link = parseRouteLink(location.hash);
		if (!graph || !link || location.hash === currentLink) return;
		const g = graph;
		let bad = false;
		const read = (side: Side, place: LinkPlace | undefined) => {
			let id = '';
			let floor = '';
			points[side] = null;
			pins[side] = null;
			located[side] = false;
			if (place && 'buildingId' in place) {
				if (buildings.some((b) => b.id === place.buildingId)) {
					id = place.buildingId;
					if (place.floor && floorsOf(id).includes(place.floor)) floor = place.floor;
				} else bad = true;
			} else if (place) {
				if (checkEndpoint(g, place).ok) {
					id = ON_MAP;
					points[side] = place;
					pins[side] = place;
				} else bad = true;
			}
			if (side === 'origin') [fromId, fromFloor] = [id, floor];
			else [toId, toFloor] = [id, floor];
		};
		picking = null;
		pickError = null;
		locationNote = '';
		dropPlan();
		// From here on the form stands for this link; the first change to the form removes it.
		currentLink = location.hash;
		read('origin', link.from);
		read('destination', link.to);
		destinationChosen = !!toId;
		requireAccessible = !!link.stepFree;
		avoidStairs = !!link.avoidStairs;
		allowFullExternalFallback = false;
		maxOutdoor = Math.min(800, Math.max(50, Math.round((link.maxWalk ?? 350) / 25) * 25));
		linkError = bad;
		if (fromId && toId && !samePlace) plan(link.outdoors);
	}

	async function copyLink() {
		try {
			await navigator.clipboard.writeText(location.href);
			copied = 'yes';
		} catch {
			copied = 'failed';
		}
	}

	/** A building was chosen from the list. */
	function changed(side: Side) {
		if (side === 'origin') fromFloor = '';
		else {
			toFloor = '';
			destinationChosen = true;
		}
		pins[side] = (side === 'origin' ? fromId : toId) === ON_MAP ? points[side] : null;
		located[side] = !!pins[side] && !!points[side]?.located;
		locationNote = '';
		pickError = null;
	}

	/** The map was clicked: the building there, or else the point itself. */
	function pick(point: MapPoint) {
		if (!picking) return;
		const side = picking;
		if (!choose(side, point)) return;
		// Start first, then straight on to the destination unless there is one already.
		picking = side === 'origin' && !destinationChosen ? 'destination' : null;
	}

	/** Starts from where the device is. */
	async function useMyLocation() {
		picking = null;
		pickError = null;
		locationNote = '';
		const current = revision;
		locating = true;
		try {
			const { accuracyMeters, ...point } = await getCurrentLocation();
			// The user has moved on meanwhile.
			if (destroyed || current !== revision || picking) return;
			if (choose('origin', { ...point, located: true }) && accuracyMeters > 100) {
				locationNote = `Your location is only accurate to about ${formatLength(accuracyMeters)}. Check the start on the map.`;
			}
		} catch (error) {
			if (!destroyed) pickError = { side: 'origin', text: (error as Error).message };
		} finally {
			locating = false;
		}
	}

	/** Sets one end to a place: the building there, or else the point itself. False when it is too far from any path. */
	function choose(side: Side, point: Point): boolean {
		if (!graph) return false;
		const g = graph;
		const buildingId = buildingsAt(footprints, point).find(
			(id) => buildings.some((b) => b.id === id) && checkEndpoint(g, { buildingId: id }).ok
		);
		if (!buildingId) {
			const check = checkEndpoint(g, point);
			if (!check.ok) {
				pickError = {
					side,
					text: point.located
						? 'There is no campus walkway or entrance near you. Choose the start on the map.'
						: 'No walkway or entrance near that point. Click closer to a path or building.'
				};
				return false;
			}
			points[side] = point;
		}
		if (side === 'origin') {
			fromId = buildingId ?? ON_MAP;
			fromFloor = '';
		} else {
			toId = buildingId ?? ON_MAP;
			toFloor = '';
			destinationChosen = true;
		}
		pins[side] = point;
		located[side] = !!point.located;
		pickError = null;
		locationNote = '';
		clearRoute();
		return true;
	}

	function endpoint(side: Side): HybridRouteEndpoint {
		const id = side === 'origin' ? fromId : toId;
		const floor = side === 'origin' ? fromFloor : toFloor;
		const point = points[side];
		if (id === ON_MAP && point) return { lat: point.lat, lng: point.lng, label: point.located ? 'your location' : 'the point on the map' };
		return { buildingId: id, floor: floor || undefined };
	}

	const samePlace = $derived(fromId === toId && fromId !== ON_MAP && fromFloor === toFloor);

	function swap() {
		points = { origin: points.destination, destination: points.origin };
		pins = { origin: pins.destination, destination: pins.origin };
		located = { origin: located.destination, destination: located.origin };
		destinationChosen = true;
		pickError = null;
		locationNote = '';
		clearRoute();
		[fromId, toId] = [toId, fromId];
		[fromFloor, toFloor] = [toFloor, fromFloor];
	}

	/** `walkOutdoors`: the user asked for an outdoor route this once, after there was no other. */
	async function plan(walkOutdoors = false) {
		if (!graph) return;
		picking = null;
		dropPlan();
		const current = revision;
		planning = true;
		try {
			const planned = await planHybridRoute({
				graph,
				origin: endpoint('origin'),
				destination: endpoint('destination'),
				preferences: {
					requireAccessible,
					avoidStairs,
					maxOutdoorDistanceMeters: maxOutdoor
				},
				allowFullExternalFallback: allowFullExternalFallback || walkOutdoors
			});
			if (current !== revision) return;
			route = planned;
			showLink(
				formatRouteLink({
					from: linkPlace('origin'),
					to: linkPlace('destination'),
					stepFree: requireAccessible,
					avoidStairs,
					outdoors: allowFullExternalFallback || walkOutdoors,
					maxWalk: maxOutdoor === 350 ? undefined : maxOutdoor
				})
			);
		} finally {
			if (current === revision) planning = false;
		}
	}

	/** No route, but only because walking outdoors all the way was not allowed. */
	const canWalkOutdoors = $derived(
		route?.status === 'no-route' && !!route.reasonDetails?.some((reason) => reason.kind === 'full-fallback-not-allowed')
	);
	const failureLines = $derived.by(() => {
		if (!route || route.status === 'success') return [];
		const details = route.reasonDetails;
		const reasons = (route.reasons ?? []).filter((_, i) => details?.[i]?.kind !== 'full-fallback-not-allowed');
		return canWalkOutdoors ? reasons : [...getRouteInstructions(route), ...reasons];
	});

	const strategyLabel: Record<string, string> = {
		'gopher-way-only': 'Gopher Way only',
		'gopher-way-with-outdoor-connector': 'Gopher Way with short outdoor walks',
		'outdoor-only': 'Outdoor walk only',
		'full-external-fallback': 'Outdoor route (does not use the Gopher Way)',
		none: 'No route'
	};
</script>

<svelte:window onkeydown={(event) => event.key === 'Escape' && (picking = null)} onhashchange={openLink} />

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
		<form
			onsubmit={(event) => {
				event.preventDefault();
				plan();
			}}
			onchange={clearRoute}
		>
			{#if linkError}<p class="error" role="alert">A place in this link is not on this map. Choose it again.</p>{/if}
			<label>
				<span>From</span>
				<select bind:value={fromId} onchange={() => changed('origin')}>
					<option value="" disabled>Choose a building</option>
					{#if points.origin}<option value={ON_MAP}>{points.origin.located ? 'My location' : 'Point on the map'}</option>{/if}
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}{building.gopherWay ? '' : ' (no Gopher Way)'}</option>
					{/each}
				</select>
			</label>
			<button type="button" class="pick" disabled={locating} onclick={useMyLocation}>
				<LocateFixed size={15} aria-hidden="true" />
				{locating ? 'Finding your location…' : 'Start from my location'}
			</button>
			<button
				type="button"
				class="pick"
				aria-pressed={picking === 'origin'}
				onclick={() => togglePick('origin')}
			>
				<MapPin size={15} aria-hidden="true" />
				{picking === 'origin' ? 'Click the map… (Esc to cancel)' : 'Choose start on the map'}
			</button>
			{#if pickError?.side === 'origin'}<p class="error" role="alert">{pickError.text}</p>{/if}
			{#if locationNote}<p class="muted" role="status">{locationNote}</p>{/if}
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
				<select bind:value={toId} onchange={() => changed('destination')}>
					<option value="" disabled>Choose a building</option>
					{#if points.destination}<option value={ON_MAP}>{points.destination.located ? 'My location' : 'Point on the map'}</option>{/if}
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}{building.gopherWay ? '' : ' (no Gopher Way)'}</option>
					{/each}
				</select>
			</label>
			<button
				type="button"
				class="pick"
				aria-pressed={picking === 'destination'}
				onclick={() => togglePick('destination')}
			>
				<MapPin size={15} aria-hidden="true" />
				{picking === 'destination' ? 'Click the map… (Esc to cancel)' : 'Choose destination on the map'}
			</button>
			{#if pickError?.side === 'destination'}<p class="error" role="alert">{pickError.text}</p>{/if}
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

			<button type="submit" class="primary" disabled={planning || !fromId || !toId || samePlace}>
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
					<button type="button" class="pick" onclick={copyLink}>
						<Link size={15} aria-hidden="true" />
						{copied === 'yes' ? 'Link copied' : 'Copy link to this route'}
					</button>
					{#if copied === 'failed'}<p class="muted" role="status">Copy the address from the address bar instead.</p>{/if}
					{#if located.origin || located.destination}
						<p class="muted">Your location is left out of the link.</p>
					{/if}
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
					<p class="strategy">{canWalkOutdoors ? 'No Gopher Way route between these places' : 'No route'}</p>
					{#if canWalkOutdoors}
						<button type="button" class="primary" onclick={() => plan(true)}>Walk outdoors instead</button>
					{/if}
					{#if failureLines.length}
						<ul class="warnings">
							{#each failureLines as line, i (i)}
								<li class="warning">{line}</li>
							{/each}
						</ul>
					{/if}
				{/if}
				<button type="button" class="link" onclick={clearRoute}>Clear route</button>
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

	.pick {
		display: inline-flex;
		align-items: center;
		justify-self: start;
		gap: 0.3rem;
		padding: 0.25rem 0.65rem;
		border: 1px solid #d8d2d3;
		border-radius: 999px;
		color: #7a0019;
		background: #fff;
		font-size: 0.8rem;
		font-weight: 650;
	}

	.pick[aria-pressed='true'] {
		border-color: #ffcc33;
		background: #ffcc33;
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
		margin: 0;
		color: #7a0019;
	}
</style>
