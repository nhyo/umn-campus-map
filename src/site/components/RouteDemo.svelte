<script lang="ts">
	// The route planning demo: bundled data only, no API key, no external service.
	// Uses the wrapper modules (src/site/map) exactly as the docs recommend.
	import { onMount } from 'svelte';
	import { CampusMap, type CampusMapIndex } from '#lib';
	import { bundledGopherWaySources } from '#lib/gopher-way-data.js';
	import { bundledRouteDataSources } from '#lib/routing.js';
	import type {
		BuildingSearchProvider,
		BuildingSearchResult,
		DevicePosition,
		HybridRoutePreferences,
		PlannedRouteLeg,
		RouteGraph
	} from '#lib/routing.js';
	import { describeRouteData, getRouteGraph } from '#site/map/route-data.js';
	import { createBuildingSearch } from '#site/map/route-endpoints.js';
	import { formatDistance, ERROR_TEXT, type UiLang } from '#site/map/route-format.js';
	import { planRouteForUi, type RoutePlanOutcome, type RoutePlanRequest } from '#site/map/route-planner.js';
	import DeviceNavigation from './DeviceNavigation.svelte';
	import RoutePlanner from './RoutePlanner.svelte';
	import RouteSummary from './RouteSummary.svelte';
	import SavedRoutes from './SavedRoutes.svelte';

	let { lang, compact = false }: { lang: UiLang; compact?: boolean } = $props();
	const zh = $derived(lang === 'zh-CN');

	let graph = $state.raw<RouteGraph | null>(null);
	let loadError = $state(false);
	let provider = $state.raw<BuildingSearchProvider | null>(null);
	let origin = $state.raw<BuildingSearchResult | null>(null);
	let destination = $state.raw<BuildingSearchResult | null>(null);
	let originFloor = $state('');
	let destinationFloor = $state('');
	let preferences = $state<Partial<HybridRoutePreferences>>({ maxOutdoorDistanceMeters: 350 });
	let allowFullExternalFallback = $state(false);
	let planning = $state(false);
	let outcome = $state.raw<RoutePlanOutcome | null>(null);
	let lastRequest = $state.raw<RoutePlanRequest | null>(null);
	let activeLeg = $state<number | null>(null);
	let position = $state.raw<DevicePosition | null>(null);
	let navEdgeIds = $state<string[]>([]);
	let tab = $state<'route' | 'navigation' | 'saved'>('route');
	let showInstructions = $state(false);

	const route = $derived(outcome?.kind === 'route' ? outcome.route : null);
	const activeEdgeIds = $derived(
		activeLeg !== null && route ? (route.legs[activeLeg]?.edgeIds ?? []) : navEdgeIds
	);
	const dataInfo = $derived(graph ? describeRouteData(graph) : null);

	const resultFor = (g: RouteGraph, buildingId: string): BuildingSearchResult | null => {
		const building = g.buildings?.find((b) => b.id === buildingId);
		return building
			? { buildingId, name: building.name, label: building.name, providerId: 'local', matchType: 'exact', score: 1 }
			: null;
	};

	async function load() {
		loadError = false;
		try {
			const g = await getRouteGraph({ sources: bundledRouteDataSources });
			graph = g;
			provider = createBuildingSearch(g);
			// The Barn → Centennial Hall: neither has the Gopher Way, so the planner walks
			// to a Gopher Way entrance, follows the Gopher Way and walks out again.
			origin ??= resultFor(g, '01-050');
			destination ??= resultFor(g, '01-068');
		} catch (error) {
			console.error(error);
			loadError = true;
		}
	}

	onMount(load);

	function onIndexReady(index: CampusMapIndex) {
		// With the map index, search also matches the names used by the map layers.
		if (graph) provider = createBuildingSearch(graph, { index });
	}

	async function plan(request: RoutePlanRequest) {
		if (!graph) return;
		planning = true;
		activeLeg = null;
		navEdgeIds = [];
		try {
			outcome = await planRouteForUi(graph, request);
			lastRequest = request;
		} catch (error) {
			// planRouteForUi reports routing problems as outcomes; anything else is a bug.
			outcome = { kind: 'error', category: 'invalid-input', message: (error as Error).message };
		} finally {
			planning = false;
		}
	}

	function clear() {
		outcome = null;
		lastRequest = null;
		activeLeg = null;
		position = null;
		navEdgeIds = [];
	}

	function reroute(from: DevicePosition) {
		if (!lastRequest) return;
		plan({
			...lastRequest,
			origin: { lat: from.lat, lng: from.lng, label: zh ? '当前位置' : 'Current position' }
		});
	}

	function openSaved(saved: Pick<RoutePlanRequest, 'origin' | 'destination' | 'preferences' | 'allowFullExternalFallback'>) {
		if (!graph) return;
		if (saved.origin.buildingId) origin = resultFor(graph, saved.origin.buildingId);
		if (saved.destination.buildingId) destination = resultFor(graph, saved.destination.buildingId);
		originFloor = saved.origin.floor ?? '';
		destinationFloor = saved.destination.floor ?? '';
		preferences = { ...saved.preferences };
		allowFullExternalFallback = saved.allowFullExternalFallback ?? false;
		tab = 'route';
		plan({ ...saved });
	}

	function onRouteEdgeClick(_edgeId: string, _leg: PlannedRouteLeg, legIndex: number) {
		activeLeg = activeLeg === legIndex ? null : legIndex;
	}
</script>

<div class="demo" class:compact>
	{#if loadError}
		<div class="load-error" role="alert">
			<p>{ERROR_TEXT[lang]['data-load-error']}</p>
			<button type="button" onclick={load}>{zh ? '重试' : 'Retry'}</button>
		</div>
	{:else if !graph}
		<p class="loading">{zh ? '正在加载路线数据（约 7 MB，压缩后更小）……' : 'Loading the routing data (about 7 MB, less when compressed)…'}</p>
	{:else}
		<div class="panel">
			<RoutePlanner
				{lang}
				{graph}
				{provider}
				{compact}
				{planning}
				bind:origin
				bind:destination
				bind:originFloor
				bind:destinationFloor
				bind:preferences
				bind:allowFullExternalFallback
				onPlan={plan}
				onClear={outcome ? clear : undefined}
			/>
			{#if !compact}
				<div class="tabs" role="tablist">
					<button type="button" role="tab" aria-selected={tab === 'route'} onclick={() => (tab = 'route')}>{zh ? '路线详情' : 'Route details'}</button>
					<button type="button" role="tab" aria-selected={tab === 'navigation'} onclick={() => (tab = 'navigation')}>{zh ? '设备导航' : 'Device navigation'}</button>
					<button type="button" role="tab" aria-selected={tab === 'saved'} onclick={() => (tab = 'saved')}>{zh ? '收藏与历史' : 'Saved and history'}</button>
				</div>
			{/if}
			<div class="tab-body" role="tabpanel">
				{#if tab === 'route' || compact}
					{#if outcome}
						<RouteSummary {lang} {graph} {outcome} {activeLeg} onLegSelect={(i) => (activeLeg = i)} />
					{:else}
						<p class="muted">{zh ? '选择起点和终点后点击“规划路线”。' : 'Choose a start and a destination, then “Plan route”.'}</p>
					{/if}
				{:else if tab === 'navigation'}
					<DeviceNavigation {lang} {graph} {route} bind:position bind:activeEdgeIds={navEdgeIds} onReroute={reroute} />
				{:else}
					<SavedRoutes {lang} dataVersion={graph.manifest.version} {lastRequest} lastRoute={route} onOpen={openSaved} />
				{/if}
			</div>
			{#if dataInfo}
				<p class="data-info">
					{zh ? '数据' : 'Data'} <code>manifest {dataInfo.dataVersion}</code> · {dataInfo.generatedAt.slice(0, 10)} ·
					{zh ? '状态快照' : 'status snapshot'} {dataInfo.statusUpdatedAt?.slice(0, 10) ?? '—'}{#if dataInfo.statusStale}<strong> ({zh ? '已过期' : 'stale'})</strong>{/if}
					· {zh ? '不是实时状态' : 'not live status'}
				</p>
			{/if}
		</div>
		<div class="map">
			<label class="map-toggle"><input type="checkbox" bind:checked={showInstructions} /> {zh ? '在地图上显示路线说明（英文）' : 'Show route instructions on the map'}</label>
			<div class="map-frame">
			<CampusMap
				variant="fill"
				gopherWaySources={bundledGopherWaySources}
				gopherWayMode
				plannedRoute={route}
				currentPosition={position}
				activeRouteEdgeIds={activeEdgeIds}
				showRouteInstructions={showInstructions}
				label={zh ? 'UMN Gopher Way 路线地图' : 'UMN Gopher Way route map'}
				{onIndexReady}
				{onRouteEdgeClick}
			/>
			</div>
			{#if route}
				<p class="map-note">
					{zh ? '点击地图上的路线段可高亮对应路线段。' : 'Click a route segment on the map to highlight its leg.'}
					{#if route.summary.longestOutdoorMeters > 0}{zh ? '最长室外段' : 'Longest outdoor walk'}: {formatDistance(route.summary.longestOutdoorMeters, lang)}.{/if}
				</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	.demo {
		display: grid;
		grid-template-columns: minmax(340px, 470px) 1fr;
		gap: 18px;
		margin: 18px 0 28px;
		align-items: start;
	}
	.demo.compact {
		grid-template-columns: 1fr;
		padding: 14px;
		border: 1px solid var(--border);
		border-radius: 12px;
	}
	.panel {
		display: flex;
		flex-direction: column;
		gap: 12px;
		min-width: 0;
	}
	.map {
		position: sticky;
		top: calc(var(--topbar-h) + 12px);
		height: calc(100vh - var(--topbar-h) - 60px);
		min-height: 420px;
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.compact .map {
		position: static;
		height: 420px;
		min-height: 0;
	}
	.map-frame {
		position: relative;
		flex: 1;
		min-height: 0;
		border-radius: 12px;
		overflow: hidden;
	}
	.map-toggle,
	.map-note {
		font-size: 13px;
		color: var(--muted);
		margin: 0;
	}
	.tabs {
		display: flex;
		gap: 4px;
		border-bottom: 1px solid var(--border);
	}
	.tabs button {
		border: none;
		background: none;
		padding: 6px 10px;
		font: inherit;
		font-size: 14px;
		color: var(--muted);
		cursor: pointer;
		border-bottom: 2px solid transparent;
	}
	.tabs button[aria-selected='true'] {
		color: var(--text);
		border-bottom-color: var(--accent);
		font-weight: 600;
	}
	.muted,
	.loading {
		color: var(--muted);
		font-size: 14px;
	}
	.data-info {
		font-size: 12px;
		color: var(--muted);
		margin: 0;
	}
	.load-error {
		grid-column: 1 / -1;
		padding: 12px;
		border: 1px solid var(--danger);
		border-radius: 10px;
	}
	@media (max-width: 1100px) {
		.demo {
			grid-template-columns: 1fr;
		}
		.map {
			position: static;
			height: 460px;
		}
	}
</style>
