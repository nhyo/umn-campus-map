<script lang="ts">
	// Device navigation: real GPS (watchPosition) or simulated positions, matched against
	// the current route; offers a reroute once the device has left the route.
	import { onDestroy } from 'svelte';
	import type { DevicePosition, PlannedRoute, RouteGraph, RouteMatch } from '#lib/routing.js';
	import { createRouteFollower, startLocationTracking } from '#site/map/location-tracker.js';
	import { formatDistance, type UiLang } from '#site/map/route-format.js';

	let {
		lang,
		graph,
		route,
		position = $bindable(null),
		activeEdgeIds = $bindable([]),
		onReroute
	}: {
		lang: UiLang;
		graph: RouteGraph;
		route: PlannedRoute | null;
		position?: DevicePosition | null;
		activeEdgeIds?: string[];
		onReroute: (from: DevicePosition) => void;
	} = $props();

	const zh = $derived(lang === 'zh-CN');
	let match = $state.raw<RouteMatch | null>(null);
	let tracking = $state(false);
	let error = $state<string | null>(null);
	let manualFloor = $state('');
	let rerouteSuggested = $state(false);
	let stop: (() => void) | null = null;

	const callbacks = {
		getRoute: () => route,
		getManualFloor: () => (manualFloor ? { floor: manualFloor } : null),
		onPosition: (p: DevicePosition) => (position = p),
		onMatch: (m: RouteMatch) => {
			match = m;
			activeEdgeIds = m.nearestEdgeId && m.onRoute ? [m.nearestEdgeId] : [];
		},
		onReroute: () => (rerouteSuggested = true)
	};

	// Simulated positions: no throttling and no waiting, so each click shows the outcome.
	const simulator = $derived(
		createRouteFollower({ ...callbacks, graph, minIntervalMs: 0, minMoveMeters: 0, offRouteMs: 0, rerouteCooldownMs: 0 })
	);

	function startGps() {
		error = null;
		stop = startLocationTracking({
			...callbacks,
			graph,
			onError: (e) => {
				error = e.message;
				tracking = false;
			}
		});
		tracking = true;
	}

	function stopGps() {
		stop?.();
		stop = null;
		tracking = false;
	}

	onDestroy(() => stop?.());

	function pointOnRoute(): DevicePosition | null {
		const coords =
			route?.geometry.type === 'LineString' ? route.geometry.coordinates : (route?.geometry.coordinates.flat() ?? []);
		if (!coords.length) return null;
		const [lng, lat] = coords[Math.floor(coords.length / 2)];
		return { lat, lng, accuracyMeters: 8 };
	}

	function simulate(offRoute: boolean) {
		const p = pointOnRoute();
		if (!p) return;
		rerouteSuggested = false;
		// About 120 m north of the route's midpoint.
		simulator.update(offRoute ? { ...p, lat: p.lat + 0.0011 } : p);
	}

	function reroute() {
		if (!position) return;
		rerouteSuggested = false;
		onReroute(position);
	}

	const confidenceText = (c: RouteMatch['confidence']) =>
		zh ? { high: '高', medium: '中', low: '低', unknown: '未知' }[c] : c;
</script>

<section class="device-nav">
	<div class="buttons">
		{#if tracking}
			<button type="button" onclick={stopGps}>{zh ? '停止定位' : 'Stop GPS'}</button>
		{:else}
			<button type="button" onclick={startGps}>{zh ? '使用设备定位' : 'Use device location'}</button>
		{/if}
		<button type="button" disabled={!route || route.status !== 'success'} onclick={() => simulate(false)}>{zh ? '模拟：在路线上' : 'Simulate: on the route'}</button>
		<button type="button" disabled={!route || route.status !== 'success'} onclick={() => simulate(true)}>{zh ? '模拟：偏离 120 米' : 'Simulate: 120 m off'}</button>
		<label>
			{zh ? '当前楼层（手动）' : 'Current floor (manual)'}
			<input type="text" size="4" bind:value={manualFloor} placeholder="0B" />
		</label>
	</div>
	{#if error}<p class="error" role="alert">{zh ? '定位失败：' : 'Location failed: '}{error}</p>{/if}
	{#if match}
		<dl>
			<div><dt>onRoute</dt><dd>{match.onRoute ? (zh ? '是' : 'yes') : zh ? '否' : 'no'}</dd></div>
			<div><dt>distanceToRouteMeters</dt><dd>{formatDistance(match.distanceToRouteMeters, lang)}</dd></div>
			<div><dt>confidence</dt><dd>{confidenceText(match.confidence)}</dd></div>
			<div><dt>floor / floorSource</dt><dd>{match.floor ?? '—'} / {match.floorSource}</dd></div>
			<div><dt>shouldReroute</dt><dd>{match.shouldReroute ? (zh ? '是' : 'yes') : zh ? '否' : 'no'}</dd></div>
		</dl>
		{#if match.notes.length}<ul class="notes">{#each match.notes as note (note)}<li>{note}</li>{/each}</ul>{/if}
	{/if}
	{#if rerouteSuggested}
		<p class="reroute" role="status">
			{zh ? '你已偏离路线。' : 'You have left the route.'}
			<button type="button" onclick={reroute}>{zh ? '从当前位置重新规划' : 'Plan again from here'}</button>
		</p>
	{/if}
	<p class="hint">
		{zh
			? '室内 GPS 不能可靠判断楼层：楼层只来自手动选择或可信的室内定位系统。真实定位按 3 秒 / 5 米节流，连续偏离 10 秒才提示重新规划。'
			: 'Indoor GPS cannot tell the floor: the floor only comes from a manual choice or a trusted indoor positioning system. Real fixes are throttled (3 s / 5 m); a reroute is offered after 10 s off the route.'}
	</p>
</section>

<style>
	.device-nav {
		font-size: 14px;
	}
	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}
	button,
	input {
		height: 34px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 13px;
		padding: 0 10px;
		cursor: pointer;
	}
	input {
		width: 60px;
		margin-left: 6px;
		cursor: text;
	}
	dl {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
		gap: 6px;
		margin: 10px 0 0;
	}
	dl div {
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 4px 8px;
	}
	dt {
		font-family: var(--mono);
		font-size: 11.5px;
		color: var(--muted);
	}
	dd {
		margin: 0;
		font-weight: 600;
	}
	.notes {
		margin: 6px 0;
		padding-left: 18px;
		color: var(--muted);
	}
	.reroute {
		padding: 8px 10px;
		border-radius: 8px;
		background: color-mix(in srgb, var(--warning) 12%, transparent);
	}
	.error {
		color: var(--danger);
	}
	.hint {
		color: var(--muted);
		font-size: 12.5px;
	}
</style>
