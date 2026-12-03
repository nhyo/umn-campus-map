<script lang="ts">
	// Route form: start, destination, floors and preferences. It only builds the request;
	// the page plans it (route-planner.ts) and shows the result.
	import {
		DEFAULT_HYBRID_ROUTE_PREFERENCES,
		type BuildingSearchProvider,
		type BuildingSearchResult,
		type HybridRoutePreferences,
		type RouteGraph
	} from '#lib/routing.js';
	import { endpointFromSearch, gopherWayFloors } from '#site/map/route-endpoints.js';
	import type { RoutePlanRequest } from '#site/map/route-planner.js';
	import type { UiLang } from '#site/map/route-format.js';
	import BuildingSearch from './BuildingSearch.svelte';

	let {
		lang,
		graph,
		provider,
		origin = $bindable(null),
		destination = $bindable(null),
		originFloor = $bindable(''),
		destinationFloor = $bindable(''),
		preferences = $bindable({}),
		allowFullExternalFallback = $bindable(false),
		planning = false,
		compact = false,
		onPlan,
		onClear
	}: {
		lang: UiLang;
		graph: RouteGraph;
		provider: BuildingSearchProvider | null;
		origin?: BuildingSearchResult | null;
		destination?: BuildingSearchResult | null;
		originFloor?: string;
		destinationFloor?: string;
		preferences?: Partial<HybridRoutePreferences>;
		allowFullExternalFallback?: boolean;
		planning?: boolean;
		compact?: boolean;
		onPlan: (request: RoutePlanRequest) => void;
		onClear?: () => void;
	} = $props();

	const zh = $derived(lang === 'zh-CN');
	const originFloors = $derived(origin ? gopherWayFloors(graph, origin.buildingId) : []);
	const destinationFloors = $derived(destination ? gopherWayFloors(graph, destination.buildingId) : []);
	const maxOutdoor = $derived(preferences.maxOutdoorDistanceMeters ?? DEFAULT_HYBRID_ROUTE_PREFERENCES.maxOutdoorDistanceMeters ?? 350);

	function set<K extends keyof HybridRoutePreferences>(key: K, value: HybridRoutePreferences[K]) {
		preferences = { ...preferences, [key]: value };
	}

	function swap() {
		[origin, destination] = [destination, origin];
		[originFloor, destinationFloor] = [destinationFloor, originFloor];
	}

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!origin || !destination) return;
		onPlan({
			origin: endpointFromSearch(origin, originFloor || undefined),
			destination: endpointFromSearch(destination, destinationFloor || undefined),
			preferences,
			allowFullExternalFallback
		});
	}
</script>

<form class="planner" class:compact onsubmit={submit}>
	<div class="endpoints">
		<div class="endpoint">
			<BuildingSearch {lang} label={zh ? '起点建筑' : 'Start building'} {provider} bind:value={origin} onSelect={() => (originFloor = '')} />
			<label class="floor">
				<span>{zh ? '楼层' : 'Floor'}</span>
				<select bind:value={originFloor} disabled={!originFloors.length}>
					<option value="">{originFloors.length ? (zh ? '任意' : 'Any') : zh ? '入口（楼层未知）' : 'Entrances (floor unknown)'}</option>
					{#each originFloors as floor (floor)}<option value={floor}>{floor}</option>{/each}
				</select>
			</label>
		</div>
		<button type="button" class="swap" onclick={swap} aria-label={zh ? '交换起点和终点' : 'Swap start and destination'}>⇅</button>
		<div class="endpoint">
			<BuildingSearch {lang} label={zh ? '终点建筑' : 'Destination building'} {provider} bind:value={destination} onSelect={() => (destinationFloor = '')} />
			<label class="floor">
				<span>{zh ? '楼层' : 'Floor'}</span>
				<select bind:value={destinationFloor} disabled={!destinationFloors.length}>
					<option value="">{destinationFloors.length ? (zh ? '任意' : 'Any') : zh ? '入口（楼层未知）' : 'Entrances (floor unknown)'}</option>
					{#each destinationFloors as floor (floor)}<option value={floor}>{floor}</option>{/each}
				</select>
			</label>
		</div>
	</div>

	<fieldset>
		<legend>{zh ? '偏好' : 'Preferences'}</legend>
		<label><input type="checkbox" checked={preferences.requireAccessible ?? false} onchange={(e) => set('requireAccessible', e.currentTarget.checked)} /> {zh ? '要求无障碍（不走楼梯）' : 'Require step-free (no stairs)'}</label>
		<label class:dim={!preferences.requireAccessible}>
			<input
				type="checkbox"
				checked={!(preferences.allowUnknownAccessibility ?? true)}
				disabled={!preferences.requireAccessible}
				onchange={(e) => set('allowUnknownAccessibility', !e.currentTarget.checked)}
			/>
			{zh ? '严格：排除无障碍未知的路段' : 'Strict: leave out segments with unknown accessibility'}
		</label>
		<label><input type="checkbox" checked={preferences.avoidStairs ?? false} onchange={(e) => set('avoidStairs', e.currentTarget.checked)} /> {zh ? '避开楼梯' : 'Avoid stairs'}</label>
		<label><input type="checkbox" checked={preferences.avoidElevators ?? false} onchange={(e) => set('avoidElevators', e.currentTarget.checked)} /> {zh ? '避开电梯' : 'Avoid elevators'}</label>
		{#if !compact}
			<label><input type="checkbox" checked={preferences.preferIndoor ?? true} onchange={(e) => set('preferIndoor', e.currentTarget.checked)} /> {zh ? '偏好室内' : 'Prefer indoor'}</label>
			<label><input type="checkbox" checked={preferences.avoidFloorChanges ?? false} onchange={(e) => set('avoidFloorChanges', e.currentTarget.checked)} /> {zh ? '减少换层' : 'Avoid floor changes'}</label>
			<label><input type="checkbox" checked={preferences.allowOutdoorFallback ?? true} onchange={(e) => set('allowOutdoorFallback', e.currentTarget.checked)} /> {zh ? '允许短距离室外连接' : 'Allow short outdoor connectors'}</label>
		{/if}
		<label class="range">
			<span>{zh ? '最长单段室外步行' : 'Longest outdoor walk'}: <strong>{maxOutdoor} {zh ? '米' : 'm'}</strong></span>
			<input type="range" min="0" max="1000" step="25" value={maxOutdoor} oninput={(e) => set('maxOutdoorDistanceMeters', Number(e.currentTarget.value))} />
		</label>
		<label class="fallback">
			<input type="checkbox" bind:checked={allowFullExternalFallback} />
			<span>
				{zh ? '允许完整室外路线作为最终 fallback' : 'Allow a full outdoor route as the last resort'}
				<small>{zh ? '默认关闭。开启后，Gopher Way 和短连接都失败时，整条路线可以完全走室外（本 Demo 使用包内 OpenStreetMap 路网，不调用外部服务）。' : 'Off by default. When on and the Gopher Way and short connectors both fail, the whole route may be outdoors (this demo uses the bundled OpenStreetMap network, no external service).'}</small>
			</span>
		</label>
	</fieldset>

	<div class="actions">
		<button type="submit" class="primary" disabled={!origin || !destination || planning}>
			{planning ? (zh ? '规划中……' : 'Planning…') : zh ? '规划路线' : 'Plan route'}
		</button>
		{#if onClear}<button type="button" onclick={onClear}>{zh ? '清除路线' : 'Clear route'}</button>{/if}
	</div>
</form>

<style>
	.planner {
		display: flex;
		flex-direction: column;
		gap: 12px;
		font-size: 14px;
	}
	.endpoints {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: 10px;
		align-items: end;
	}
	.endpoint {
		display: grid;
		grid-template-columns: 1fr 120px;
		gap: 8px;
		align-items: end;
		min-width: 0;
	}
	.floor {
		display: flex;
		flex-direction: column;
		gap: 4px;
		font-size: 13px;
		font-weight: 600;
	}
	select,
	button {
		height: 38px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 14px;
		padding: 0 10px;
	}
	button {
		cursor: pointer;
	}
	.swap {
		width: 38px;
		padding: 0;
		margin-bottom: 0;
	}
	fieldset {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
		gap: 6px 16px;
		margin: 0;
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 10px 14px 12px;
	}
	legend {
		font-weight: 700;
		padding: 0 4px;
	}
	fieldset label {
		display: flex;
		gap: 6px;
		align-items: flex-start;
		line-height: 1.4;
	}
	.dim {
		opacity: 0.55;
	}
	.range {
		flex-direction: column;
		grid-column: 1 / -1;
	}
	.range input {
		width: 100%;
	}
	.fallback {
		grid-column: 1 / -1;
		padding: 8px 10px;
		border-radius: 8px;
		background: color-mix(in srgb, var(--warning) 9%, transparent);
	}
	.fallback small {
		display: block;
		color: var(--muted);
	}
	.actions {
		display: flex;
		gap: 8px;
	}
	.primary {
		background: var(--accent);
		color: var(--accent-contrast);
		border-color: var(--accent);
		font-weight: 600;
	}
	.primary:disabled {
		opacity: 0.6;
		cursor: default;
	}
	@media (max-width: 760px) {
		.endpoints {
			grid-template-columns: 1fr;
		}
		.swap {
			justify-self: center;
		}
	}
</style>
