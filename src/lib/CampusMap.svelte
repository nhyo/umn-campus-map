<script module lang="ts">
	import type { Snippet } from 'svelte';
	import type { Map as LeafletMap, TileLayer as LeafletTileLayer } from 'leaflet';
	import type {
		CampusMapIndex,
		GopherWaySources,
		GopherWayStatus,
		LatLngTuple,
		MapBounds,
		MapPadding
	} from './types.js';
	import type { DevicePosition, PlannedRoute, PlannedRouteLeg } from './routing/hybrid-types.js';
	import type { CampusMapLabelOverrides, CampusMapThemeOverrides } from './presentation.js';

	/** What `onMapReady` receives: the live Leaflet map, for layers and controls of your own. */
	export interface CampusMapReadyContext {
		/** The Leaflet map. Do not call `remove()` on it: the component owns it. */
		map: LeafletMap;
		/** The Leaflet module the map was made with (`L`). */
		leaflet: typeof import('leaflet');
		/** The base map tile layer. */
		baseLayer: LeafletTileLayer;
	}

	export interface CampusMapProps {
		/**
		 * URLs of the four Gopher Way GeoJSON files, served by the host app. Without
		 * them only the base map is shown and the Gopher Way toggle is disabled.
		 */
		gopherWaySources?: GopherWaySources | null;
		/** Optional toolbar rendered at the bottom of the map card. */
		toolbar?: Snippet;
		/** Accessible label for the map region. */
		label?: string;
		/** `card` (default): rounded card from 30rem up. `fill`: fills its parent. */
		variant?: 'card' | 'fill';
		/** Show the built-in Gopher Way legend in Gopher Way mode. Default `true`. */
		showLegend?: boolean;
		/** Show the zoom in / out buttons. Default `true`. */
		showZoomControls?: boolean;
		/**
		 * Show the button that switches between the campus map and the Gopher Way map.
		 * Default `true`. Without it, `bind:gopherWayMode` still switches.
		 */
		showModeToggle?: boolean;
		/** Show the "Gopher Way mode" badge in Gopher Way mode. Default `true`. */
		showModeBadge?: boolean;
		/**
		 * Name of the indoor network in the built-in text, for example a skyway or tunnel
		 * system. Default `'Gopher Way'`. Follows later changes.
		 */
		networkName?: string;
		/**
		 * Text of the map, all or part of it: the rest stays English. Pass
		 * `CAMPUS_MAP_LABELS_ZH_CN` for Chinese. Follows later changes.
		 */
		labels?: CampusMapLabelOverrides;
		/**
		 * Colours of the controls and map shapes, all or part of them; the rest stays UMN
		 * maroon and gold. Follows later changes.
		 */
		theme?: CampusMapThemeOverrides;
		/**
		 * Highest zoom level, from `minZoom` to 22. Default `22`. Past `maxNativeZoom` the base
		 * map tiles are scaled up (and blur) while the Gopher Way buildings, hallways and
		 * routes stay sharp.
		 */
		maxZoom?: number;
		/**
		 * Base map tile URL template. Default: the public OpenStreetMap tiles, which have a
		 * usage policy; an app in production should use its own tile provider.
		 */
		tileUrl?: string;
		/**
		 * Credit (HTML) shown for the tiles. Default: the OpenStreetMap credit with the
		 * default `tileUrl`, none with your own, so give your provider's credit.
		 */
		tileAttribution?: string;
		/** Highest zoom the tile server has; deeper levels scale its tiles up. Default `19`. */
		maxNativeZoom?: number;
		/**
		 * Area the map stays inside, as `[southWest, northEast]`. Buildings whose centre is
		 * outside it get `inCoverage: false` in the index. `null`: no limit. Default: the UMN
		 * Twin Cities campus. Like `center`, `initialZoom`, `minZoom` and the tile props, it is
		 * read when the map is created.
		 */
		bounds?: MapBounds | null;
		/** Starting centre `[latitude, longitude]`. Default: the UMN East Bank. */
		center?: LatLngTuple;
		/** Starting zoom level. Default `16`. */
		initialZoom?: number;
		/** Lowest zoom level, from 0 to 22. Default `13`. */
		minZoom?: number;
		/**
		 * Called once the Leaflet map exists, before the Gopher Way data loads. Add layers,
		 * controls or listeners here; return a function to undo them when the map goes.
		 */
		onMapReady?: (context: CampusMapReadyContext) => void | (() => void);
		/** Let users click buildings, hallways and routes to select them. Default `false`. */
		selectable?: boolean;
		/** Gopher Way mode on or off. Bindable. */
		gopherWayMode?: boolean;
		/** Selected building id (`CampusBuilding.id`). Bindable. */
		selectedBuildingId?: string | null;
		/** Selected floor code of the selected building. Bindable. */
		selectedFloor?: string | null;
		/** Selected segment id (`GopherWaySegment.id`). Bindable. */
		selectedSegmentId?: string | null;
		/** Space kept clear (px) when the map moves to a selection, e.g. under a panel. */
		focusPadding?: MapPadding;
		/** Called once the GeoJSON has loaded and been indexed. */
		onIndexReady?: (index: CampusMapIndex) => void;
		/** Called whenever the Gopher Way data status changes. */
		onStatusChange?: (status: GopherWayStatus) => void;
		/**
		 * Route to draw (from `planHybridRoute`). Legs are coloured by mode, with A / B
		 * markers, stairs / elevator icons and closed segments marked. Without it the
		 * map behaves exactly as before.
		 */
		plannedRoute?: PlannedRoute | null;
		/** Other route options, drawn grey and dashed under `plannedRoute`. */
		routeAlternatives?: PlannedRoute[];
		/** Device position, drawn as a dot with its accuracy circle. */
		currentPosition?: DevicePosition | null;
		/** Route edges to highlight, e.g. the current step. */
		activeRouteEdgeIds?: string[];
		/** Show the step list of `plannedRoute` on the map. Default `false`. */
		showRouteInstructions?: boolean;
		/** Called when a route segment is clicked. */
		onRouteEdgeClick?: (edgeId: string, leg: PlannedRouteLeg, legIndex: number) => void;
		/** Called when a route marker (start, end, elevator, stairs, door) is clicked. */
		onRouteNodeClick?: (nodeId: string) => void;
		/** Called after `plannedRoute` has been drawn (null when it was cleared). */
		onRouteRendered?: (route: PlannedRoute | null) => void;
	}
</script>

<script lang="ts">
	import 'leaflet/dist/leaflet.css';
	import { Layers2, LoaderCircle, Map as MapIcon, Minus, Plus } from '@lucide/svelte';
	import { onMount, untrack } from 'svelte';
	import type { Feature, GeoJsonObject } from 'geojson';
	import type {
		GeoJSON,
		LatLngBoundsExpression,
		LayerGroup,
		Map,
		PathOptions,
		TileLayer
	} from 'leaflet';
	import { buildIndex, defaultFloor, type BuiltIndex } from './gopher-way-index.js';
	import { drawDevicePosition, drawPlannedRoute, drawRouteAlternatives } from './route-layer.js';
	import {
		directionText,
		failedRouteLines,
		resolveLabels,
		resolveTheme,
		type CampusMapTheme
	} from './presentation.js';
	import type { CampusBuilding, GopherWaySegment } from './types.js';

	let {
		gopherWaySources = null,
		toolbar,
		label = 'UMN Twin Cities Gopher Way map',
		variant = 'card',
		showLegend = true,
		showZoomControls = true,
		showModeToggle = true,
		showModeBadge = true,
		networkName,
		labels,
		theme,
		maxZoom,
		tileUrl,
		tileAttribution,
		maxNativeZoom,
		bounds,
		center,
		initialZoom,
		minZoom,
		onMapReady,
		selectable = false,
		gopherWayMode = $bindable(false),
		selectedBuildingId = $bindable(null),
		selectedFloor = $bindable(null),
		selectedSegmentId = $bindable(null),
		focusPadding = {},
		onIndexReady,
		onStatusChange,
		plannedRoute = null,
		routeAlternatives = [],
		currentPosition = null,
		activeRouteEdgeIds = [],
		showRouteInstructions = false,
		onRouteEdgeClick,
		onRouteNodeClick,
		onRouteRendered
	}: CampusMapProps = $props();

	// Defaults: the whole UMN Twin Cities campus (Minneapolis East Bank and West Bank, and
	// St. Paul), opening on the East Bank.
	const DEFAULT_BOUNDS: MapBounds = [
		[44.958, -93.262],
		[44.996, -93.16]
	];
	const DEFAULT_CENTER: LatLngTuple = [44.974, -93.234];
	const DEFAULT_INITIAL_ZOOM = 16;
	// Low enough to show both campuses at once on a phone.
	const DEFAULT_MIN_ZOOM = 13;
	const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
	const OSM_ATTRIBUTION = '&copy; OpenStreetMap contributors';
	// OpenStreetMap serves tiles up to zoom 19; deeper levels scale those tiles up.
	const OSM_MAX_NATIVE_ZOOM = 19;
	// Past this the scaled-up base map is too blurred to be of use.
	const MAX_ZOOM_LIMIT = 22;
	// Close enough by default to read indoor hallways; the Gopher Way shapes stay sharp.
	const DEFAULT_MAX_ZOOM = MAX_ZOOM_LIMIT;
	// Selections are never zoomed in further than this, whatever `maxZoom` allows.
	const FOCUS_MAX_ZOOM = 18;

	const isNumber = (value: unknown): value is number =>
		typeof value === 'number' && Number.isFinite(value);
	const clampZoom = (value: number, low: number) =>
		Math.min(MAX_ZOOM_LIMIT, Math.max(low, Math.round(value)));
	const isLatLng = (value: unknown): value is LatLngTuple =>
		Array.isArray(value) &&
		value.length === 2 &&
		isNumber(value[0]) &&
		isNumber(value[1]) &&
		Math.abs(value[0]) <= 90 &&
		Math.abs(value[1]) <= 180;

	// The lowest zoom is read once, when the component is created.
	const zoomFloor = untrack(() => (isNumber(minZoom) ? clampZoom(minZoom, 0) : DEFAULT_MIN_ZOOM));
	const zoomLimit = $derived(
		isNumber(maxZoom) ? clampZoom(maxZoom, zoomFloor) : Math.max(zoomFloor, DEFAULT_MAX_ZOOM)
	);

	const ui = $derived(resolveLabels(labels, networkName));
	const palette = $derived(resolveTheme(theme));

	/** Styles of the four Gopher Way layers. */
	function gopherWayStyles(colors: CampusMapTheme) {
		return {
			buildings: {
				color: colors.buildingOutline,
				fillColor: colors.accent,
				fillOpacity: 0.3,
				opacity: 0.9,
				weight: 1.5
			},
			hallways: {
				color: colors.hallwayOutline,
				fillColor: colors.hallwayFill,
				fillOpacity: 0.96,
				opacity: 0.9,
				weight: 1
			},
			routes: { color: colors.primary, opacity: 0.95, weight: 4 },
			differentLevel: { color: colors.primary, dashArray: '4 7', opacity: 0.95, weight: 4 }
		} satisfies Record<string, PathOptions>;
	}

	let mapElement: HTMLDivElement;
	let L: typeof import('leaflet') | undefined;
	let map: Map | undefined;
	let baseLayer: TileLayer | undefined;
	let gopherWayLayer: LayerGroup | undefined;
	let highlightLayer: LayerGroup | undefined;
	let routeLayer: LayerGroup | undefined;
	let alternativesLayer: LayerGroup | undefined;
	let positionLayer: LayerGroup | undefined;
	let gopherWayShapes: Record<keyof ReturnType<typeof gopherWayStyles>, GeoJSON> | undefined;
	let fittedRouteId: string | null = null;
	let gopherWayStatus = $state<GopherWayStatus>(
		untrack(() => (gopherWaySources ? 'loading' : 'unconfigured'))
	);
	let mapReady = $state(false);
	let baseMapReady = $state(false);
	let built = $state.raw<BuiltIndex | null>(null);

	let buildingsById: globalThis.Map<string, CampusBuilding> = new globalThis.Map();
	let segmentsById: globalThis.Map<string, GopherWaySegment> = new globalThis.Map();
	let previous = { building: null as string | null, segment: null as string | null };
	let skipNextFocus = false;

	/** Map clicks select in place; the map only moves for selections made elsewhere. */
	function selectWithoutMoving(apply: () => void) {
		skipNextFocus = true;
		apply();
		window.setTimeout(() => (skipNextFocus = false), 0);
	}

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
		if (!map || !baseLayer || !gopherWayLayer || gopherWayStatus === 'unconfigured') return;
		gopherWayMode = !gopherWayMode;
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

	function fitOptions() {
		const padding = untrack(() => focusPadding);
		return {
			paddingTopLeft: [(padding.left ?? 0) + 24, (padding.top ?? 0) + 24] as [number, number],
			paddingBottomRight: [(padding.right ?? 0) + 24, (padding.bottom ?? 0) + 24] as [
				number,
				number
			],
			maxZoom: Math.min(FOCUS_MAX_ZOOM, untrack(() => zoomLimit))
		};
	}

	/** The part of the map not covered by `focusPadding`. */
	function visibleBounds() {
		if (!map || !L) return undefined;
		const padding = untrack(() => focusPadding);
		const size = map.getSize();
		const topLeft = L.point(padding.left ?? 0, padding.top ?? 0);
		const bottomRight = L.point(size.x - (padding.right ?? 0), size.y - (padding.bottom ?? 0));
		return L.latLngBounds(
			map.containerPointToLatLng(topLeft),
			map.containerPointToLatLng(bottomRight)
		);
	}

	/** Selects whatever a clicked map feature belongs to. */
	function selectFeature(feature: Feature) {
		const target = built?.featureLookup.get(feature);
		if (!target) return;
		selectWithoutMoving(() => {
			selectedBuildingId = target.buildingId;
			selectedFloor = target.floor;
			selectedSegmentId = target.segmentId ?? null;
		});
	}

	function drawHighlight(buildingId: string | null, floor: string | null, segmentId: string | null) {
		if (!L || !highlightLayer || !built) return;
		highlightLayer.clearLayers();
		if (!buildingId || !floor) return;

		const features = built.floorFeatures.get(buildingId)?.get(floor);
		const building = buildingsById.get(buildingId);
		const floorInfo = building?.floors.find((entry) => entry.code === floor);
		const options = { pane: 'campusHighlight', interactive: false };
		const { primary, accent, hallwayFill } = palette;

		if (features?.outline.length) {
			L.geoJSON(features.outline, {
				...options,
				style: { color: primary, weight: 3, fillColor: accent, fillOpacity: 0.55, opacity: 1 }
			}).addTo(highlightLayer);
		}

		if (features?.hallways.length) {
			L.geoJSON(features.hallways, {
				...options,
				style: { color: primary, weight: 1.5, fillColor: hallwayFill, fillOpacity: 1, opacity: 0.9 }
			}).addTo(highlightLayer);
		}

		const selected = segmentId ? built.segmentFeatures.get(segmentId) : undefined;
		if (selected) {
			L.geoJSON(selected, {
				...options,
				style: { color: accent, weight: 14, opacity: 1, lineCap: 'round' }
			}).addTo(highlightLayer);
		}

		for (const id of floorInfo?.segmentIds ?? []) {
			const feature = built.segmentFeatures.get(id);
			const segment = segmentsById.get(id);
			if (!feature || !segment) continue;
			const style: PathOptions = {
				color: primary,
				weight: id === segmentId ? 7 : 5,
				opacity: 1,
				dashArray: segment.layer === 'differentLevel' ? '6 8' : undefined
			};
			L.geoJSON(feature, { ...options, style }).addTo(highlightLayer);
		}
	}

	// Keep the layer state in step with `gopherWayMode`, whoever changed it.
	$effect(() => {
		const on = gopherWayMode;
		if (!mapReady || !map || !baseLayer || !gopherWayLayer) return;

		if (on && gopherWayStatus === 'unconfigured') {
			gopherWayMode = false;
			return;
		}

		baseLayer.setOpacity(on ? 0.24 : 1);
		// The layer group is built once and reused on every toggle.
		if (on) {
			gopherWayLayer.addTo(map);
		} else {
			gopherWayLayer.removeFrom(map);
		}
	});

	$effect(() => {
		onStatusChange?.(gopherWayStatus);
	});

	// Follow later changes to `theme` on the Gopher Way layer.
	$effect(() => {
		const styles = gopherWayStyles(palette);
		if (!built || !gopherWayShapes) return;
		for (const key of Object.keys(styles) as (keyof typeof styles)[]) {
			gopherWayShapes[key].setStyle(styles[key]);
		}
	});

	// Follow later changes to `maxZoom`; the map zooms out if it is past the new limit.
	$effect(() => {
		const limit = zoomLimit;
		if (!mapReady || !map || !baseLayer) return;
		if (baseLayer.options.maxZoom === limit && map.getMaxZoom() === limit) return;
		baseLayer.options.maxZoom = limit;
		map.setMaxZoom(limit);
	});

	// Normalise the selection, draw its highlight and move the map to it.
	$effect(() => {
		if (!built || !mapReady) return;

		let building = selectedBuildingId;
		let floor = selectedFloor;
		let segment = selectedSegmentId;

		const segmentInfo = segment ? segmentsById.get(segment) : undefined;
		if (segment && !segmentInfo) segment = null;

		if (segmentInfo && segment !== previous.segment) {
			// A newly selected segment decides the building and floor.
			building = segmentInfo.buildingId;
			floor = segmentInfo.floor;
		} else if (segmentInfo && (building !== segmentInfo.buildingId || floor !== segmentInfo.floor)) {
			// The building or floor changed away from the segment: drop the segment.
			segment = null;
		}

		const buildingInfo = building ? buildingsById.get(building) : undefined;
		if (!buildingInfo) {
			building = null;
			floor = null;
			segment = null;
		} else if (!floor || !buildingInfo.floors.some((entry) => entry.code === floor)) {
			floor = defaultFloor(buildingInfo);
		}

		const buildingChanged = building !== previous.building;
		const segmentChanged = segment !== previous.segment;
		previous = { building, segment };

		if (selectedBuildingId !== building) selectedBuildingId = building;
		if (selectedFloor !== floor) selectedFloor = floor;
		if (selectedSegmentId !== segment) selectedSegmentId = segment;

		drawHighlight(building, floor, segment);

		if (!map || skipNextFocus) return;

		if (buildingChanged && buildingInfo) {
			map.fitBounds(buildingInfo.bounds as LatLngBoundsExpression, fitOptions());
		} else if (segmentChanged && segment) {
			const bounds = segmentsById.get(segment)?.bounds;
			if (bounds && !visibleBounds()?.contains(bounds as LatLngBoundsExpression)) {
				map.fitBounds(bounds as LatLngBoundsExpression, fitOptions());
			}
		}
	});

	// Route display. Nothing here draws anything without the route props.
	$effect(() => {
		const route = plannedRoute;
		const active = activeRouteEdgeIds;
		if (!mapReady || !L || !map || !routeLayer) return;
		const bounds = drawPlannedRoute(L, routeLayer, route, active, {
			onEdgeClick: (edgeId, leg, legIndex) =>
				untrack(() => onRouteEdgeClick)?.(edgeId, leg, legIndex),
			onNodeClick: (nodeId) => untrack(() => onRouteNodeClick)?.(nodeId)
		}, { labels: ui, theme: palette });
		const id = route?.status === 'success' ? route.id : null;
		// Fit a new route once, inside the part of the map not covered by panels.
		if (bounds && id !== fittedRouteId) map.fitBounds(bounds, fitOptions());
		fittedRouteId = id;
		if (route || bounds) untrack(() => onRouteRendered)?.(bounds ? (route ?? null) : null);
	});

	$effect(() => {
		const routes = routeAlternatives;
		if (!mapReady || !L || !alternativesLayer) return;
		drawRouteAlternatives(L, alternativesLayer, routes ?? []);
	});

	$effect(() => {
		const position = currentPosition;
		const text = ui;
		if (!mapReady || !L || !positionLayer) return;
		drawDevicePosition(L, positionLayer, position, text);
	});

	const routeSteps = $derived.by(() => {
		const route = plannedRoute;
		if (!route || route.status !== 'success') return [];
		return route.legs.map((leg) => ({
			mode: leg.mode,
			external: leg.source === 'external',
			meters: Math.round(leg.distanceMeters),
			lines: leg.directions
				? leg.directions.map((direction) => directionText(ui, direction))
				: leg.instructions
		}));
	});

	const routeMinutes = $derived(
		plannedRoute?.status === 'success'
			? Math.max(1, Math.round(plannedRoute.estimatedSeconds / 60))
			: 0
	);

	onMount(() => {
		let disposed = false;
		let baseMapFallback: number | undefined;
		const abortController = new AbortController();
		// Sources are read once on mount; remount the component to change them.
		const sources = gopherWaySources ? { ...gopherWaySources } : null;
		const resizeObserver = new ResizeObserver(() => map?.invalidateSize());
		resizeObserver.observe(mapElement);
		let readyCleanup: (() => void) | undefined;

		async function initializeMap() {
			try {
				// Leaflet touches `window`, so it is only imported in the browser.
				const leaflet = await import('leaflet');

				if (disposed) return;
				L = leaflet;

				// View and tile settings are read once, when the map is created.
				const area = untrack(() => bounds);
				const areaBounds =
					area === null
						? null
						: leaflet.latLngBounds(
								Array.isArray(area) && isLatLng(area[0]) && isLatLng(area[1])
									? area
									: DEFAULT_BOUNDS
							);
				const startCenter = untrack(() => center);
				const startZoom = untrack(() => initialZoom);
				const customTiles = untrack(() => tileUrl);
				const nativeZoom = untrack(() => maxNativeZoom);

				map = leaflet
					.map(mapElement, {
						...(areaBounds ? { maxBounds: areaBounds, maxBoundsViscosity: 1 } : {}),
						minZoom: zoomFloor,
						maxZoom: untrack(() => zoomLimit),
						zoomControl: false
					})
					.setView(
						isLatLng(startCenter) ? startCenter : DEFAULT_CENTER,
						isNumber(startZoom) ? startZoom : DEFAULT_INITIAL_ZOOM
					);

				// Gopher Way layers live in their own panes so a re-added layer never
				// covers the selection highlight.
				map.createPane('campusGopherWay').style.zIndex = '410';
				map.createPane('campusHighlight').style.zIndex = '420';
				map.createPane('campusHitArea').style.zIndex = '430';
				// Route panes sit above the Gopher Way layer and the selection.
				map.createPane('campusRouteAlternatives').style.zIndex = '435';
				map.createPane('campusRoute').style.zIndex = '440';
				map.createPane('campusPosition').style.zIndex = '450';

				baseLayer = leaflet.tileLayer(customTiles || OSM_TILE_URL, {
					// Another provider's tiles must not carry the OpenStreetMap credit by mistake.
					attribution: untrack(() => tileAttribution) ?? (customTiles ? '' : OSM_ATTRIBUTION),
					...(areaBounds ? { bounds: areaBounds } : {}),
					maxNativeZoom: isNumber(nativeZoom) ? Math.round(nativeZoom) : OSM_MAX_NATIVE_ZOOM,
					maxZoom: untrack(() => zoomLimit),
					minZoom: zoomFloor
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

				gopherWayLayer = leaflet.layerGroup();
				highlightLayer = leaflet.layerGroup().addTo(map);
				alternativesLayer = leaflet.layerGroup().addTo(map);
				routeLayer = leaflet.layerGroup().addTo(map);
				positionLayer = leaflet.layerGroup().addTo(map);

				if (selectable) {
					map.on('click', () => {
						selectWithoutMoving(() => {
							if (selectedSegmentId) {
								selectedSegmentId = null;
							} else {
								selectedBuildingId = null;
							}
						});
					});
				}

				mapReady = true;

				// The host's own layers and controls; a failing callback must not break the map.
				const ready = untrack(() => onMapReady);
				if (ready && map && baseLayer) {
					try {
						const cleanup = ready({ map, leaflet, baseLayer });
						if (typeof cleanup === 'function') readyCleanup = cleanup;
					} catch (error) {
						console.error('onMapReady failed.', error);
					}
				}

				if (!sources) {
					await baseMapLoaded;
					return;
				}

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

				const index = buildIndex(
					{
						buildings: gopherWayBuildings,
						hallways: gopherWayHallways,
						routes: gopherWayRoutes,
						differentLevel: differentLevelRoutes
					},
					(featureBounds) =>
						!areaBounds || areaBounds.contains(leaflet.latLngBounds(featureBounds).getCenter())
				);

				const featureOptions = {
					pane: 'campusGopherWay',
					interactive: selectable,
					bubblingMouseEvents: false,
					onEachFeature: (feature: Feature, layer: import('leaflet').Layer) => {
						if (selectable) layer.on('click', () => selectFeature(feature));
					}
				};

				const styles = gopherWayStyles(untrack(() => palette));
				gopherWayShapes = {
					buildings: leaflet
						.geoJSON(gopherWayBuildings, { ...featureOptions, style: styles.buildings })
						.addTo(gopherWayLayer),
					hallways: leaflet
						.geoJSON(gopherWayHallways, { ...featureOptions, style: styles.hallways })
						.addTo(gopherWayLayer),
					routes: leaflet
						.geoJSON(gopherWayRoutes, {
							...featureOptions,
							interactive: false,
							style: styles.routes
						})
						.addTo(gopherWayLayer),
					differentLevel: leaflet
						.geoJSON(differentLevelRoutes, {
							...featureOptions,
							interactive: false,
							style: styles.differentLevel
						})
						.addTo(gopherWayLayer)
				};

				if (selectable) {
					// Wide invisible copies of the lines make thin routes easy to tap.
					const hitStyle = { color: '#000000', opacity: 0, weight: 24, lineCap: 'round' as const };
					for (const lines of [gopherWayRoutes, differentLevelRoutes]) {
						leaflet
							.geoJSON(lines, { ...featureOptions, pane: 'campusHitArea', style: hitStyle })
							.addTo(gopherWayLayer);
					}
				}

				buildingsById = new globalThis.Map(
					index.index.buildings.map((building) => [building.id, building])
				);
				segmentsById = new globalThis.Map(
					index.index.segments.map((segment) => [segment.id, segment])
				);
				built = index;
				gopherWayStatus = 'ready';
				onIndexReady?.(index.index);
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
			resizeObserver.disconnect();
			if (baseMapFallback !== undefined) window.clearTimeout(baseMapFallback);
			try {
				readyCleanup?.();
			} catch (error) {
				console.error('The onMapReady cleanup failed.', error);
			}
			map?.remove();
			map = undefined;
			baseLayer = undefined;
			gopherWayLayer = undefined;
			gopherWayShapes = undefined;
			highlightLayer = undefined;
			routeLayer = undefined;
			alternativesLayer = undefined;
			positionLayer = undefined;
		};
	});
</script>

<section
	class="map-card"
	class:fill={variant === 'fill'}
	class:has-toolbar={!!toolbar}
	aria-label={label}
	style:--campus-primary={palette.primary}
	style:--campus-on-primary={palette.onPrimary}
	style:--campus-accent={palette.accent}
	style:--campus-building-outline={palette.buildingOutline}
	style:--campus-hallway-fill={palette.hallwayFill}
	style:--campus-hallway-outline={palette.hallwayOutline}
>
	<div class="map" bind:this={mapElement}></div>
	<div class:loaded={baseMapReady} class="map-loading" aria-hidden={baseMapReady}>
		<span class="loading-icon" aria-hidden="true">
			<LoaderCircle size={36} strokeWidth={2.25} />
		</span>
		<p>{ui.loadingMap}</p>
	</div>

	{#if showZoomControls}
		<div class="control-stack zoom-controls" aria-label={ui.zoomControls}>
			<button
				type="button"
				onclick={zoomIn}
				disabled={!mapReady}
				aria-label={ui.zoomIn}
				title={ui.zoomIn}
			>
				<Plus size={26} strokeWidth={2.75} />
			</button>
			<button
				type="button"
				onclick={zoomOut}
				disabled={!mapReady}
				aria-label={ui.zoomOut}
				title={ui.zoomOut}
			>
				<Minus size={26} strokeWidth={2.75} />
			</button>
		</div>
	{/if}

	{#if showModeToggle}
		<div class="control-stack layer-controls" aria-label={ui.mapMode}>
			<button
				type="button"
				class:active={gopherWayMode}
				onclick={toggleMapMode}
				disabled={!mapReady || gopherWayStatus === 'unconfigured'}
				aria-label={gopherWayMode ? ui.showCampusMap : ui.showGopherWay}
				aria-pressed={gopherWayMode}
				title={gopherWayStatus === 'unconfigured'
					? ui.gopherWayUnavailable
					: gopherWayMode
						? ui.showCampusMap
						: ui.showGopherWay}
			>
				{#if gopherWayMode}
					<MapIcon size={23} strokeWidth={2.35} />
				{:else}
					<Layers2 size={23} strokeWidth={2.35} />
				{/if}
			</button>
		</div>
	{/if}

	{#if toolbar}
		<div class="map-toolbar">
			{@render toolbar()}
		</div>
	{/if}

	{#if plannedRoute?.status === 'success' && plannedRoute.routeStrategy === 'full-external-fallback'}
		<p class="route-banner" role="status">
			{ui.externalOnlyRoute}
		</p>
	{/if}

	{#if showRouteInstructions && plannedRoute}
		<div class="route-steps" aria-label={ui.routeDirections}>
			{#if plannedRoute.status === 'success'}
				<p class="route-total">
					{ui.routeSummary(Math.round(plannedRoute.distanceMeters), routeMinutes)}
				</p>
				<ol>
					{#each routeSteps as step, index (index)}
						<li>
							<span
								class="route-swatch"
								class:external={step.external}
								style:background={palette.routeModes[step.mode]}
							></span>
							<span>
								<strong>{ui.routeModes[step.mode]}</strong>
								<small>{ui.stepLength(step.meters, step.external)}</small>
								{#each step.lines as line, lineIndex (lineIndex)}
									<span class="route-line">{line}</span>
								{/each}
							</span>
						</li>
					{/each}
				</ol>
			{:else}
				<p class="route-total">{ui.noRoute}</p>
				<ul>
					{#each failedRouteLines(ui, plannedRoute) as reason, index (index)}
						<li class="route-line">{reason}</li>
					{/each}
				</ul>
			{/if}
		</div>
	{/if}

	{#if gopherWayMode}
		{#if showModeBadge}
			<p class="mode-label" class:no-toggle={!showModeToggle}>{ui.gopherWayMode}</p>
		{/if}

		{#if showLegend}
			<div class="legend" aria-label={ui.legend}>
				<span class="legend-area"></span>
				<span>{ui.legendBuildings}</span>
				<span class="legend-hallway"></span>
				<span>{ui.legendHallways}</span>
				<span class="legend-line"></span>
				<span>{ui.legendRoute}</span>
				<span class="legend-line legend-line-dashed"></span>
				<span>{ui.legendDifferentFloor}</span>
			</div>
		{/if}

		{#if gopherWayStatus === 'loading'}
			<p class="status" aria-live="polite">{ui.gopherWayLoading}</p>
		{:else if gopherWayStatus === 'error'}
			<p class="status status-error" role="alert">{ui.gopherWayError}</p>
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

	.map-card.fill {
		min-height: 18rem;
		height: 100%;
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
		color: var(--campus-primary);
		background:
			radial-gradient(
				circle at 50% 42%,
				color-mix(in srgb, var(--campus-accent) 34%, transparent),
				transparent 32%
			),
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
		color: var(--campus-on-primary);
		background: var(--campus-primary);
		box-shadow: 0 0.35rem 1rem rgb(56 30 36 / 15%);
		font-size: 0.875rem;
		font-weight: 750;
	}

	.mode-label.no-toggle {
		right: 1rem;
	}

	button {
		display: grid;
		width: 2.75rem;
		height: 2.75rem;
		padding: 0;
		place-items: center;
		border: 0;
		border-radius: 999px;
		color: var(--campus-primary);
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
		color: color-mix(in srgb, var(--campus-primary) 70%, black);
		background: transparent;
		transform: scale(1.08);
	}

	button:focus-visible {
		position: relative;
		z-index: 1;
		outline: 2px solid color-mix(in srgb, var(--campus-primary) 75%, transparent);
		outline-offset: 2px;
	}

	button.active {
		color: var(--campus-primary);
		background: transparent;
	}

	button:disabled {
		cursor: wait;
		opacity: 0.5;
	}

	.legend,
	.status {
		margin: 0;
		border: 1px solid color-mix(in srgb, var(--campus-primary) 15%, transparent);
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
		border: 1px solid var(--campus-building-outline);
		border-radius: 0.2rem;
		background: color-mix(in srgb, var(--campus-accent) 45%, transparent);
	}

	.legend-hallway {
		border-color: var(--campus-hallway-outline);
		background: var(--campus-hallway-fill);
	}

	.legend-line {
		width: 1.6rem;
		border-top: 0.3rem solid var(--campus-primary);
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
		color: var(--campus-primary);
		border-color: color-mix(in srgb, var(--campus-primary) 30%, transparent);
	}

	.route-banner,
	.route-steps {
		position: absolute;
		z-index: 520;
		margin: 0;
		border: 1px solid color-mix(in srgb, var(--campus-primary) 15%, transparent);
		border-radius: 0.7rem;
		background: rgb(255 255 255 / 96%);
		box-shadow: 0 0.35rem 1rem rgb(56 30 36 / 12%);
	}

	.route-banner {
		top: 4.25rem;
		left: 50%;
		max-width: calc(100% - 9rem);
		padding: 0.6rem 0.9rem;
		color: #7a3c00;
		border-color: rgb(224 120 0 / 45%);
		background: #fff6e8;
		font-size: 0.85rem;
		font-weight: 700;
		text-align: center;
		transform: translateX(-50%);
	}

	.route-steps {
		top: 7.25rem;
		left: 1rem;
		width: min(20rem, calc(100% - 2rem));
		max-height: 45%;
		overflow: auto;
		padding: 0.7rem 0.85rem;
		font-size: 0.82rem;
	}

	.route-steps ol,
	.route-steps ul {
		display: grid;
		gap: 0.55rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.route-steps li {
		display: grid;
		grid-template-columns: 0.4rem 1fr;
		gap: 0.6rem;
	}

	.route-steps ul li {
		display: block;
	}

	.route-total {
		margin: 0 0 0.55rem;
		color: var(--campus-primary);
		font-weight: 800;
	}

	.route-swatch {
		border-radius: 999px;
	}

	.route-swatch.external {
		opacity: 0.55;
	}

	.route-steps small {
		margin-left: 0.35rem;
		color: #6b6567;
	}

	.route-line {
		display: block;
		color: #4b4244;
	}

	.map-card :global(.campus-route-marker) {
		display: grid;
		place-items: center;
		border: 2px solid #fff;
		border-radius: 999px;
		color: #fff;
		background: #b45309;
		box-shadow: 0 0.15rem 0.5rem rgb(0 0 0 / 30%);
		font:
			800 0.8rem/1 system-ui,
			sans-serif;
	}

	.map-card :global(.campus-route-start) {
		background: #137a3a;
	}

	.map-card :global(.campus-route-end) {
		background: var(--campus-primary);
	}

	.map-card :global(.campus-route-door) {
		background: #6b4fa0;
	}

	.map-card :global(.campus-route-sr) {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}

	@media (min-width: 30rem) {
		.map-card:not(.fill) {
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
