<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { GopherWaySources } from './types.js';

	export interface CampusMapProps {
		/** URLs of the four Gopher Way GeoJSON files, served by the host app. */
		gopherWaySources: GopherWaySources;
		/** Optional toolbar rendered at the bottom of the map card. */
		toolbar?: Snippet;
		/** Accessible label for the map region. */
		label?: string;
	}
</script>

<script lang="ts">
	import 'leaflet/dist/leaflet.css';
	import { Layers2, LoaderCircle, Map as MapIcon, Minus, Plus } from '@lucide/svelte';
	import { onMount } from 'svelte';
	import type { GeoJsonObject } from 'geojson';
	import type { LayerGroup, Map, TileLayer } from 'leaflet';
	import type { GopherWayStatus } from './types.js';

	let {
		gopherWaySources,
		toolbar,
		label = 'UMN Twin Cities Gopher Way map'
	}: CampusMapProps = $props();

	let mapElement: HTMLDivElement;
	let map: Map | undefined;
	let baseLayer: TileLayer | undefined;
	let gopherWayLayer: LayerGroup | undefined;
	let gopherWayStatus = $state<GopherWayStatus>('loading');
	let mapReady = $state(false);
	let baseMapReady = $state(false);
	let isGopherWayMode = $state(false);

	async function fetchGeoJson(url: string, signal: AbortSignal): Promise<GeoJsonObject> {
		const response = await fetch(url, { signal });
		if (!response.ok) {
			throw new Error(`Map data request for ${url} failed with status ${response.status}`);
		}

		return (await response.json()) as GeoJsonObject;
	}

	function zoomIn() {
		map?.zoomIn();
	}

	function zoomOut() {
		map?.zoomOut();
	}

	function toggleMapMode() {
		if (!map || !baseLayer || !gopherWayLayer) return;

		isGopherWayMode = !isGopherWayMode;
		baseLayer.setOpacity(isGopherWayMode ? 0.24 : 1);

		// The layer group is built once and reused on every toggle.
		if (isGopherWayMode) {
			gopherWayLayer.addTo(map);
		} else {
			gopherWayLayer.removeFrom(map);
		}
	}

	function waitForBrowserIdle(): Promise<void> {
		return new Promise((resolve) => {
			const requestIdle = Reflect.get(window, 'requestIdleCallback') as
				((callback: IdleRequestCallback, options?: IdleRequestOptions) => number) | undefined;

			if (typeof requestIdle === 'function') {
				requestIdle(() => resolve(), { timeout: 1200 });
				return;
			}

			window.setTimeout(resolve, 0);
		});
	}

	onMount(() => {
		let disposed = false;
		let baseMapFallback: number | undefined;
		const abortController = new AbortController();
		// Sources are read once on mount; remount the component to change them.
		const sources = { ...gopherWaySources };

		async function initializeMap() {
			try {
				// Leaflet touches `window`, so it is only imported in the browser.
				const L = await import('leaflet');

				if (disposed) return;

				const campusBounds = L.latLngBounds([44.9665, -93.2495], [44.982, -93.2205]);

				map = L.map(mapElement, {
					maxBounds: campusBounds,
					maxBoundsViscosity: 1,
					minZoom: 15,
					maxZoom: 19,
					zoomControl: false
				}).setView([44.974, -93.234], 16);

				baseLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
					attribution: '&copy; OpenStreetMap contributors',
					bounds: campusBounds,
					maxZoom: 19,
					minZoom: 15
				});

				const baseMapLoaded = new Promise<void>((resolve) => {
					let settled = false;
					const revealBaseMap = () => {
						if (settled || disposed) return;
						settled = true;
						if (baseMapFallback !== undefined) window.clearTimeout(baseMapFallback);
						baseMapReady = true;
						resolve();
					};

					baseLayer?.once('load', revealBaseMap);
					baseMapFallback = window.setTimeout(revealBaseMap, 3000);
				});

				baseLayer.addTo(map);

				gopherWayLayer = L.layerGroup();
				mapReady = true;

				// Start all four requests in parallel while the base map loads.
				const [gopherWayBuildings, gopherWayHallways, differentLevelRoutes, gopherWayRoutes] =
					await Promise.all([
						fetchGeoJson(sources.buildings, abortController.signal),
						fetchGeoJson(sources.hallways, abortController.signal),
						fetchGeoJson(sources.differentLevel, abortController.signal),
						fetchGeoJson(sources.routes, abortController.signal)
					]);

				// Build the Gopher Way layer only after the plain map is visible.
				await baseMapLoaded;
				await waitForBrowserIdle();

				if (disposed || !gopherWayLayer) return;

				L.geoJSON(gopherWayBuildings, {
					style: {
						color: '#f5a800',
						fillColor: '#ffcc33',
						fillOpacity: 0.3,
						opacity: 0.9,
						weight: 1.5
					}
				}).addTo(gopherWayLayer);

				L.geoJSON(gopherWayHallways, {
					style: {
						color: '#8f8587',
						fillColor: '#ffffff',
						fillOpacity: 0.96,
						opacity: 0.9,
						weight: 1
					}
				}).addTo(gopherWayLayer);

				L.geoJSON(gopherWayRoutes, {
					style: {
						color: '#7a0019',
						opacity: 0.95,
						weight: 4
					}
				}).addTo(gopherWayLayer);

				L.geoJSON(differentLevelRoutes, {
					style: {
						color: '#7a0019',
						dashArray: '4 7',
						opacity: 0.95,
						weight: 4
					}
				}).addTo(gopherWayLayer);

				gopherWayStatus = 'ready';
			} catch (error) {
				if (disposed) return;
				console.error('Unable to load the campus map.', error);
				gopherWayStatus = 'error';
			}
		}

		void initializeMap();

		return () => {
			disposed = true;
			abortController.abort();
			if (baseMapFallback !== undefined) window.clearTimeout(baseMapFallback);
			map?.remove();
			map = undefined;
			baseLayer = undefined;
			gopherWayLayer = undefined;
		};
	});
</script>

<section class="map-card" class:has-toolbar={!!toolbar} aria-label={label}>
	<div class="map" bind:this={mapElement}></div>
	<div class:loaded={baseMapReady} class="map-loading" aria-hidden={baseMapReady}>
		<span class="loading-icon" aria-hidden="true">
			<LoaderCircle size={36} strokeWidth={2.25} />
		</span>
		<p>Loading campus map...</p>
	</div>

	<div class="control-stack zoom-controls" aria-label="Map zoom controls">
		<button
			type="button"
			onclick={zoomIn}
			disabled={!mapReady}
			aria-label="Zoom in"
			title="Zoom in"
		>
			<Plus size={26} strokeWidth={2.75} />
		</button>
		<button
			type="button"
			onclick={zoomOut}
			disabled={!mapReady}
			aria-label="Zoom out"
			title="Zoom out"
		>
			<Minus size={26} strokeWidth={2.75} />
		</button>
	</div>

	<div class="control-stack layer-controls" aria-label="Map mode">
		<button
			type="button"
			class:active={isGopherWayMode}
			onclick={toggleMapMode}
			disabled={!mapReady}
			aria-label={isGopherWayMode ? 'Show campus map' : 'Show Gopher Way map'}
			aria-pressed={isGopherWayMode}
			title={isGopherWayMode ? 'Show campus map' : 'Show Gopher Way map'}
		>
			{#if isGopherWayMode}
				<MapIcon size={23} strokeWidth={2.35} />
			{:else}
				<Layers2 size={23} strokeWidth={2.35} />
			{/if}
		</button>
	</div>

	{#if toolbar}
		<div class="map-toolbar">
			{@render toolbar()}
		</div>
	{/if}

	{#if isGopherWayMode}
		<p class="mode-label">Gopher Way mode</p>

		<div class="legend" aria-label="Gopher Way map legend">
			<span class="legend-area"></span>
			<span>Connected buildings</span>
			<span class="legend-hallway"></span>
			<span>Indoor hallways</span>
			<span class="legend-line"></span>
			<span>Gopher Way route</span>
			<span class="legend-line legend-line-dashed"></span>
			<span>Different floor</span>
		</div>

		{#if gopherWayStatus === 'loading'}
			<p class="status" aria-live="polite">Loading Gopher Way map...</p>
		{:else if gopherWayStatus === 'error'}
			<p class="status status-error" role="alert">The Gopher Way map could not be loaded.</p>
		{/if}
	{/if}
</section>

<style>
	.map-card {
		position: relative;
		min-height: 32rem;
		height: 100dvh;
		overflow: hidden;
		border: 0;
		border-radius: 0;
		background: #e9e6e2;
		box-shadow: none;
	}

	.map {
		width: 100%;
		height: 100%;
	}

	.map-loading {
		position: absolute;
		z-index: 700;
		inset: 0;
		display: grid;
		place-content: center;
		justify-items: center;
		gap: 0.8rem;
		color: #7a0019;
		background:
			radial-gradient(circle at 50% 42%, rgb(255 204 51 / 34%), transparent 32%),
			linear-gradient(155deg, #fff8e5 0%, #f4e9ec 100%);
		transition:
			opacity 260ms ease,
			visibility 0s linear 260ms;
	}

	.map-loading.loaded {
		visibility: hidden;
		opacity: 0;
		pointer-events: none;
	}

	.map-loading p {
		margin: 0;
		font-size: 0.95rem;
		font-weight: 750;
		letter-spacing: 0.01em;
	}

	.loading-icon {
		animation: loading-spin 900ms linear infinite;
	}

	@keyframes loading-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.control-stack,
	.map-toolbar,
	.legend,
	.mode-label,
	.status {
		position: absolute;
		z-index: 500;
	}

	.control-stack {
		display: grid;
		gap: 0.25rem;
		overflow: visible;
		border: 0;
		background: transparent;
		box-shadow: none;
	}

	.zoom-controls {
		top: 1rem;
		left: 1rem;
	}

	.layer-controls {
		top: 1rem;
		right: 1rem;
	}

	.map-toolbar {
		bottom: 1.5rem;
		left: 50%;
		width: calc(100% - 3rem);
		max-width: 22rem;
		transform: translateX(-50%);
	}

	.mode-label {
		top: 1rem;
		right: 4.5rem;
		margin: 0;
		padding: 0.7rem 0.9rem;
		border-radius: 0.7rem;
		color: #fff;
		background: #7a0019;
		box-shadow: 0 0.35rem 1rem rgb(56 30 36 / 15%);
		font-size: 0.875rem;
		font-weight: 750;
	}

	button {
		display: grid;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		place-items: center;
		border: 0;
		border-radius: 999px;
		color: #7a0019;
		background: transparent;
		cursor: pointer;
		filter: drop-shadow(1px 0 #fff) drop-shadow(-1px 0 #fff) drop-shadow(0 1px #fff)
			drop-shadow(0 -1px #fff);
		transition:
			color 140ms ease,
			transform 140ms ease;
	}

	button :global(svg) {
		overflow: visible;
	}

	button:hover:not(:disabled) {
		color: #520011;
		background: transparent;
		transform: scale(1.08);
	}

	button:focus-visible {
		position: relative;
		z-index: 1;
		outline: 2px solid rgb(122 0 25 / 75%);
		outline-offset: 2px;
	}

	button.active {
		color: #7a0019;
		background: transparent;
	}

	button:disabled {
		cursor: wait;
		opacity: 0.5;
	}

	.legend,
	.status {
		margin: 0;
		border: 1px solid rgb(122 0 25 / 15%);
		border-radius: 0.7rem;
		background: rgb(255 255 255 / 94%);
		box-shadow: 0 0.35rem 1rem rgb(56 30 36 / 12%);
	}

	.legend {
		bottom: 1.5rem;
		left: 1rem;
		display: grid;
		grid-template-columns: auto 1fr;
		align-items: center;
		gap: 0.45rem 0.65rem;
		padding: 0.65rem 0.8rem;
		font-size: 0.85rem;
		font-weight: 700;
	}

	.has-toolbar .legend {
		bottom: 5.75rem;
	}

	.legend-area,
	.legend-hallway {
		width: 1.6rem;
		height: 0.85rem;
		border: 1px solid #f5a800;
		border-radius: 0.2rem;
		background: rgb(255 204 51 / 45%);
	}

	.legend-hallway {
		border-color: #8f8587;
		background: #fff;
	}

	.legend-line {
		width: 1.6rem;
		border-top: 0.3rem solid #7a0019;
		border-radius: 999px;
	}

	.legend-line-dashed {
		border-top-style: dashed;
	}

	.status {
		top: 1rem;
		left: 50%;
		max-width: calc(100% - 9rem);
		padding: 0.75rem 1rem;
		color: #4b4244;
		text-align: center;
		transform: translateX(-50%);
	}

	.status-error {
		color: #7a0019;
		border-color: rgb(122 0 25 / 30%);
	}

	@media (min-width: 30rem) {
		.map-card {
			height: calc(100dvh - 2rem);
			border: 1px solid #d8d2d3;
			border-radius: 1.25rem;
			box-shadow: 0 1rem 2.5rem rgb(70 39 45 / 12%);
		}
	}

	@media (max-width: 29.999rem) {
		.control-stack {
			top: 0.75rem;
		}

		.zoom-controls {
			left: 0.75rem;
		}

		.layer-controls {
			right: 0.75rem;
		}

		.mode-label {
			top: 0.75rem;
			right: 4.25rem;
		}

		.status {
			top: 4.5rem;
			max-width: calc(100% - 1.5rem);
		}

		.legend {
			left: 0.75rem;
		}
	}
</style>
