<script lang="ts">
	// Saved routes and history (localStorage through route-storage.ts). A saved entry is
	// the request, not the route: opening it plans again with the current data.
	import { onMount } from 'svelte';
	import type { PlannedRoute } from '#lib/routing.js';
	import type { RoutePlanRequest } from '#site/map/route-planner.js';
	import { createRouteStorage, type RouteStore, type SavedRoute } from '#site/map/route-storage.js';
	import { formatDistance, STRATEGY_LABELS, type UiLang } from '#site/map/route-format.js';

	let {
		lang,
		dataVersion,
		lastRequest,
		lastRoute,
		onOpen
	}: {
		lang: UiLang;
		dataVersion: string;
		lastRequest: RoutePlanRequest | null;
		lastRoute: PlannedRoute | null;
		onOpen: (saved: Pick<SavedRoute, 'origin' | 'destination' | 'preferences' | 'allowFullExternalFallback'>) => void;
	} = $props();

	const zh = $derived(lang === 'zh-CN');
	const storage = createRouteStorage();
	let store = $state.raw<RouteStore | null>(null);

	onMount(() => (store = storage.load()));

	// Every successful plan goes into the history.
	$effect(() => {
		if (!lastRequest || !lastRoute || lastRoute.status !== 'success') return;
		store = storage.addHistory({
			origin: lastRequest.origin,
			destination: lastRequest.destination,
			preferences: lastRequest.preferences ?? {},
			allowFullExternalFallback: lastRequest.allowFullExternalFallback ?? false,
			dataVersion,
			distanceMeters: lastRoute.distanceMeters,
			routeStrategy: lastRoute.routeStrategy
		});
	});

	function save() {
		if (!lastRequest) return;
		const name = `${lastRequest.origin.label ?? '?'} → ${lastRequest.destination.label ?? '?'}`;
		store = storage.saveRoute({
			name,
			origin: lastRequest.origin,
			destination: lastRequest.destination,
			preferences: lastRequest.preferences ?? {},
			allowFullExternalFallback: lastRequest.allowFullExternalFallback ?? false,
			dataVersion
		});
	}

	const label = (entry: { origin: { label?: string }; destination: { label?: string } }) =>
		`${entry.origin.label ?? '?'} → ${entry.destination.label ?? '?'}`;
</script>

<section class="saved">
	<div class="row">
		<button type="button" disabled={!lastRequest || lastRoute?.status !== 'success'} onclick={save}>{zh ? '收藏当前路线' : 'Save this route'}</button>
		{#if store?.history.length}<button type="button" onclick={() => (store = storage.clearHistory())}>{zh ? '清空历史' : 'Clear history'}</button>{/if}
	</div>
	<h4>{zh ? '收藏的路线' : 'Saved routes'}</h4>
	{#if store?.savedRoutes.length}
		<ul>
			{#each store.savedRoutes as saved (saved.id)}
				<li>
					<button type="button" class="link" onclick={() => onOpen(saved)}>{saved.name}</button>
					{#if saved.dataVersion !== dataVersion}<small>({zh ? '数据版本已变化，将重新规划' : 'data changed; will be planned again'})</small>{/if}
					<button type="button" class="link small" onclick={() => (store = storage.removeRoute(saved.id))}>{zh ? '删除' : 'Remove'}</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">{zh ? '还没有收藏。' : 'Nothing saved yet.'}</p>
	{/if}
	<h4>{zh ? '最近的路线' : 'Recent routes'}</h4>
	{#if store?.history.length}
		<ul>
			{#each store.history.slice(0, 6) as entry (entry.id)}
				<li>
					<button type="button" class="link" onclick={() => onOpen(entry)}>{label(entry)}</button>
					<small>{formatDistance(entry.distanceMeters, lang)} · {STRATEGY_LABELS[lang][entry.routeStrategy as keyof (typeof STRATEGY_LABELS)['zh-CN']] ?? entry.routeStrategy}</small>
				</li>
			{/each}
		</ul>
	{:else}
		<p class="muted">{zh ? '还没有历史记录。' : 'No history yet.'}</p>
	{/if}
	<p class="muted small-print">{zh ? '只保存在本浏览器（localStorage）；完整外部 fallback 不会被记成默认偏好。' : 'Stored in this browser only (localStorage); the full external fallback is never remembered as a default.'}</p>
</section>

<style>
	.saved {
		font-size: 14px;
	}
	.row {
		display: flex;
		gap: 8px;
	}
	button {
		height: 32px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		font: inherit;
		font-size: 13px;
		padding: 0 10px;
		cursor: pointer;
	}
	.link {
		height: auto;
		border: none;
		padding: 0;
		background: none;
		color: var(--link);
		text-decoration: underline;
	}
	.small {
		font-size: 12px;
		margin-left: 6px;
	}
	h4 {
		margin: 12px 0 4px;
	}
	ul {
		margin: 0;
		padding-left: 18px;
	}
	small,
	.muted {
		color: var(--muted);
	}
	.small-print {
		font-size: 12px;
	}
</style>
