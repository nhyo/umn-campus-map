---
title: CampusMap integration
description: Every prop and callback of the CampusMap component, the Gopher Way layers, route drawing, selection and a complete page example.
sources:
  - src/lib/CampusMap.svelte
  - src/lib/route-layer.ts
  - src/lib/types.ts
  - src/lib/gopher-way-data.ts
---

# CampusMap integration

`CampusMap` is a Svelte 5 component built on Leaflet. It shows an OpenStreetMap base map, the four Gopher Way layers, a planned route and the device position.

## Import {#import}

```ts
import { CampusMap, type CampusMapIndex, type CampusMapProps } from 'umn-campus-map';
import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';

void [CampusMap, bundledGopherWaySources];
export type { CampusMapIndex, CampusMapProps };
```

- Leaflet is imported dynamically in `onMount`, so the component can sit in SSR pages; the map itself only renders in the browser.
- The component imports `leaflet/dist/leaflet.css`; you do not need to.
- The parent element needs a height: `variant="fill"` fills the parent; the default `card` is a rounded card starting at 30rem.

## Props {#props}

| Prop | Type | Default | Notes |
|---|---|---|---|
| `gopherWaySources` | `GopherWaySources \| null` | `null` | URLs of the four Gopher Way GeoJSON files. Without it there is only the base map and the Gopher Way switch is disabled (status `unconfigured`) |
| `toolbar` | `Snippet` | — | A toolbar rendered at the bottom of the map card |
| `label` | `string` | `'UMN Twin Cities Gopher Way map'` | Accessible label of the map region; pass one in the page's language |
| `variant` | `'card' \| 'fill'` | `'card'` | Layout |
| `showLegend` | `boolean` | `true` | Shows a legend in Gopher Way mode |
| `showZoomControls` | `boolean` | `true` | Shows the zoom in and zoom out buttons |
| `showModeToggle` | `boolean` | `true` | Shows the button that switches between the campus map and the Gopher Way map; without it, `bind:gopherWayMode` still switches |
| `showModeBadge` | `boolean` | `true` | Shows the "Gopher Way mode" badge in Gopher Way mode |
| `networkName` | `string` | `'Gopher Way'` | Name of the indoor network in the built-in text, such as another campus's skyways or tunnels. Can change at any time |
| `labels` | `CampusMapLabelOverrides` | English | Text on the map, all or part of it; the rest stays English. `CAMPUS_MAP_LABELS_ZH_CN` gives Chinese. Can change at any time |
| `theme` | `CampusMapThemeOverrides` | UMN maroon and gold | Colours of the controls and map shapes, all or part of them. Can change at any time |
| `maxZoom` | `number` | `22` | Highest zoom level (`minZoom`–22); past `maxNativeZoom` the base map tiles are scaled up while Gopher Way shapes stay sharp. Can change at any time |
| `tileUrl` | `string` | OSM public tiles | Base map tile URL template. The OSM public tiles have a usage policy; a production app should use its own tile service |
| `tileAttribution` | `string` | OSM credit with the default tiles, none with your own | Credit (HTML) for the tiles. With other tiles, give the credit your provider asks for |
| `maxNativeZoom` | `number` | `19` | Highest zoom the tile service has; deeper levels scale its tiles up |
| `bounds` | `MapBounds \| null` | UMN Twin Cities campus | Area the map stays inside, `[southWest, northEast]`; buildings whose centre is outside get `inCoverage: false` in the index. `null`: no limit |
| `center` | `LatLngTuple` | `[44.974, -93.234]` | Starting centre `[latitude, longitude]` |
| `initialZoom` | `number` | `16` | Starting zoom level |
| `minZoom` | `number` | `13` | Lowest zoom level (0–22) |
| `selectable` | `boolean` | `false` | Lets the user select buildings, hallways and routes by clicking |
| `gopherWayMode` | `boolean` (bindable) | `false` | Whether the Gopher Way layers are shown |
| `selectedBuildingId` | `string \| null` (bindable) | `null` | The selected building (`CampusBuilding.id`) |
| `selectedFloor` | `string \| null` (bindable) | `null` | The floor of the selected building |
| `selectedSegmentId` | `string \| null` (bindable) | `null` | The selected segment (`GopherWaySegment.id`, the same as `segmentId` in the route data) |
| `focusPadding` | `MapPadding` | `{}` | Pixel padding kept when the map moves to a selection, for example where a side panel covers it |
| `plannedRoute` | `PlannedRoute \| null` | `null` | The route to draw (a `planHybridRoute` result) |
| `routeAlternatives` | `PlannedRoute[]` | `[]` | Other candidate routes, drawn underneath as grey dashed lines |
| `currentPosition` | `DevicePosition \| null` | `null` | Device position: a dot and an accuracy circle |
| `activeRouteEdgeIds` | `string[]` | `[]` | Route edges to highlight (the current step, for example) |
| `showRouteInstructions` | `boolean` | `false` | Shows the route's step list on the map. Names, lengths and the step text follow `labels` (the text is made from `leg.directions`; a leg without `directions` shows its English `leg.instructions`). The reasons and errors of a route that was not found follow `labels` too |

`tileUrl`, `tileAttribution`, `maxNativeZoom`, `bounds`, `center`, `initialZoom` and `minZoom` are read once, when the map is created; to change them later, remount the component (for example inside `{#key}`). Invalid values, such as coordinates out of range, fall back to the defaults.

## Callbacks {#callbacks}

| Callback | Arguments | When |
|---|---|---|
| `onIndexReady` | `(index: CampusMapIndex) => void` | Once, after the Gopher Way GeoJSON is loaded and indexed. `index.buildings` (sorted by name), `index.segments`, `index.featureCounts` |
| `onStatusChange` | `(status: GopherWayStatus) => void` | When the Gopher Way data status changes: `unconfigured` / `loading` / `ready` / `error` |
| `onRouteEdgeClick` | `(edgeId, leg, legIndex) => void` | A route segment is clicked |
| `onRouteNodeClick` | `(nodeId) => void` | A route marker is clicked (start, end, elevator, stairs, door) |
| `onRouteRendered` | `(route: PlannedRoute \| null) => void` | `plannedRoute` has been drawn (`null` when cleared) |
| `onMapReady` | `(context: CampusMapReadyContext) => void \| (() => void)` | Once, after the Leaflet map is created and before the Gopher Way data loads. `context` has `map`, `leaflet` and `baseLayer`, for layers, controls and listeners of your own; the function you return is called when the component goes. Do not call `remove()` on `map`: the component owns it |

## Base map, area and map instance {#map-setup}

By default `CampusMap` shows the UMN Twin Cities campus on the public OpenStreetMap tiles. Using your own tile service, another area, or layers and controls of your own needs no change to the library:

```svelte
<script lang="ts">
	import { CampusMap, type CampusMapReadyContext } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';

	// Keep the template in a string: in markup, {z} would be a Svelte expression.
	const tiles = 'https://tiles.example.edu/{z}/{x}/{y}.png';

	// Add a scale bar; the returned function removes it when the map goes.
	function addScaleBar({ map, leaflet }: CampusMapReadyContext) {
		const scale = leaflet.control.scale({ imperial: false }).addTo(map);
		return () => scale.remove();
	}
</script>

<CampusMap
	gopherWaySources={bundledGopherWaySources}
	tileUrl={tiles}
	tileAttribution="&copy; Example Tiles"
	maxNativeZoom={20}
	bounds={[
		[44.958, -93.262],
		[44.996, -93.16]
	]}
	center={[44.974, -93.234]}
	initialZoom={16}
	minZoom={13}
	onMapReady={addScaleBar}
/>
```

- `onMapReady` gets the real Leaflet map, with the whole Leaflet API. The built-in layers live in panes whose names start with `campus`; keep your own layers out of them.
- In Svelte markup, the `{z}`, `{x}` and `{y}` of a tile URL would be read as expressions, so keep the template in a string and write `tileUrl={tiles}`.
- An error thrown in the callback is only logged to the console and does not break the map.
- To limit the zoom, `maxZoom` is enough; no `onMapReady` is needed.

## Controls, text and colours {#look}

Each built-in control can be hidden, and the text and colours of the map can be replaced, for other languages and other schools' colours:

```svelte
<script lang="ts">
	import { CAMPUS_MAP_LABELS_ZH_CN, CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
</script>

<CampusMap
	gopherWaySources={bundledGopherWaySources}
	labels={CAMPUS_MAP_LABELS_ZH_CN}
	theme={{ primary: '#003366', accent: '#ffb81c', buildingOutline: '#d99a00' }}
	showZoomControls={false}
	showModeBadge={false}
	gopherWayMode
/>
```

- `labels` can hold only what you change, such as `{ zoomIn: '…' }`; `routeModes` and `transitions` may be partial too. Text with values is a function, such as `routeSummary(meters, minutes)`. The `CampusMapLabels` type lists every key.
- `CAMPUS_MAP_LABELS_ZH_CN` is the built-in Simplified Chinese text; to change a few of its entries, spread it and override them: `{ ...CAMPUS_MAP_LABELS_ZH_CN, zoomIn: '…' }`.
- Route steps and the reasons and errors of a route that was not found come from these keys: `directions` (one function `(d, labels) => string` per step `kind`), `failureReasons` (one function per reason), `routeErrors` (one function `(params, labels) => string` per error code), `endpointNames` (`origin`, `destination`, `waypoint(i)`) and `errorAt(endpoint, text)` (for "origin: …"). They may be partial too; the rest is English. For example:

```ts
import { CAMPUS_MAP_LABELS_ZH_CN, type CampusMapLabelOverrides } from 'umn-campus-map';

const labels: CampusMapLabelOverrides = {
	...CAMPUS_MAP_LABELS_ZH_CN,
	directions: {
		'take-elevator': (d, l) => `Lift: ${d.fromFloor ? l.floor(d.fromFloor) : l.floorUnknown} → ${d.toFloor ? l.floor(d.toFloor) : l.floorUnknown}`
	}
};
```

  The English defaults are the library's own `instructions` / `reasons` / `error.message`. For the data and its fields see [Route results: Steps as data](route-results#directions); to write the same text outside the map use [directionText and the related functions](api#label-text).
- `theme` keys: `primary` (buttons, badge, Gopher Way routes, selection outline), `onPrimary` (text on `primary`), `accent` (connected buildings, selection highlight), `buildingOutline`, `hallwayFill`, `hallwayOutline` and `routeModes` (the colour of each kind of leg). A new `primary` alone also recolours Gopher Way legs, unless `routeModes['gopher-way']` is given.
- The colours are also CSS variables on the map's root element, such as `--campus-primary`, `--campus-on-primary` and `--campus-accent`, for use in `toolbar` content too.
- When `labels` or `theme` change, the text, the Gopher Way layer, the selection and the route update at once.
- `networkName` puts another name in place of "Gopher Way" in the built-in text (the text given in `labels` included): with `networkName="Skyway"` the button reads "Show Skyway map". The data's own name is `manifest.network.name` ([data format specification](data-spec#routing)); `networkNameOf(data)` reads it for the map.
- The accessible name of the map region itself is still set with `label`.

## Gopher Way layer data {#display-data}

`bundledGopherWaySources` holds the URLs of the four files in the package:

| Key | File | Features in 0.15.1 |
|---|---|---|
| `buildings` | `buildings.geojson` | 89 (Polygon) |
| `hallways` | `hallways.geojson` | 845 |
| `routes` | `routes.geojson` | 121 (LineString) |
| `differentLevel` | `different-level.geojson` | 27 (segments that change level, dashed) |

This is **display data**, separate from the route data. A page that only shows the map and plans no routes does not need to load the route data.

> [!NOTE]
> The comment on `GopherWaySources` in `types.ts` says the data "is not bundled with this package: the host app serves it". That comment is out of date: since 0.3.0 the data ships with the package (`umn-campus-map/gopher-way-data`). To self-host, copy the four files from `dist/data/gopher-way/` into your static folder and pass your own URLs.

## How routes are drawn {#route-drawing}

- Each leg is coloured with `theme.routeModes[leg.mode]` (by default `ROUTE_MODE_COLORS`); Gopher Way legs are 7 wide, outdoor legs 6, the rest 5.
- Start A and end B markers; icons for elevators, stairs and doors.
- Segments with status `closed` are marked in red (`#d1001f`).
- When `plannedRoute` becomes a new route (a different `id`), the map zooms to it; the same route is not zoomed again, so the user can pan freely.
- Setting `plannedRoute` to `null` clears the route; without a `plannedRoute` the component behaves exactly like older versions without routing.

## A complete page {#page-example}

A SvelteKit page that loads the route graph, offers two building pickers, plans, shows the route on the map, and handles loading and error states.

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import { CampusMap, type CampusMapIndex } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import {
		loadRouteGraph,
		planHybridRoute,
		type PlannedRoute,
		type PlannedRouteLeg,
		type RouteGraph
	} from 'umn-campus-map/routing';

	let graph = $state.raw<RouteGraph | null>(null);
	let loadError = $state<string | null>(null);
	let originId = $state('01-050');
	let destinationId = $state('01-068');
	let route = $state.raw<PlannedRoute | null>(null);
	let planning = $state(false);
	let activeEdgeIds = $state<string[]>([]);
	let mapIndex = $state.raw<CampusMapIndex | null>(null);

	const buildings = $derived(
		(graph?.buildings ?? []).filter((b) => b.gopherWay || b.entranceNodeIds.length).toSorted((a, b) => a.name.localeCompare(b.name))
	);

	onMount(() => {
		loadRouteGraph()
			.then((loaded) => (graph = loaded))
			.catch(() => (loadError = 'The route data could not be loaded. Reload to try again.'));
	});

	async function plan() {
		if (!graph) return;
		planning = true;
		activeEdgeIds = [];
		try {
			route = await planHybridRoute({
				graph,
				origin: { buildingId: originId },
				destination: { buildingId: destinationId },
				allowFullExternalFallback: false
			});
		} finally {
			planning = false;
		}
	}

	function selectLeg(leg: PlannedRouteLeg) {
		activeEdgeIds = leg.edgeIds;
	}
</script>

<div class="layout">
	<aside>
		{#if loadError}
			<p role="alert">{loadError}</p>
		{:else if !graph}
			<p>Loading route data…</p>
		{:else}
			<label>
				From
				<select bind:value={originId}>
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}</option>
					{/each}
				</select>
			</label>
			<label>
				To
				<select bind:value={destinationId}>
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}</option>
					{/each}
				</select>
			</label>
			<button onclick={plan} disabled={planning}>{planning ? 'Planning…' : 'Plan route'}</button>
		{/if}

		{#if route?.status === 'success'}
			<p>{route.routeStrategy} · {Math.round(route.distanceMeters)} m</p>
			<ol>
				{#each route.legs as leg, i (i)}
					<li><button onclick={() => selectLeg(leg)}>{leg.mode} · {Math.round(leg.distanceMeters)} m</button></li>
				{/each}
			</ol>
			<p>Warnings: {route.warnings.map((w) => w.code).join(', ')}</p>
		{:else if route}
			<p role="alert">{route.error?.message}</p>
			<ul>
				{#each route.reasons ?? [] as reason (reason)}
					<li>{reason}</li>
				{/each}
			</ul>
		{/if}
		{#if mapIndex}<small>Map: {mapIndex.buildings.length} Gopher Way buildings</small>{/if}
	</aside>

	<div class="map">
		<CampusMap
			variant="fill"
			label="UMN campus map"
			gopherWaySources={bundledGopherWaySources}
			gopherWayMode
			plannedRoute={route?.status === 'success' ? route : null}
			activeRouteEdgeIds={activeEdgeIds}
			focusPadding={{ left: 0 }}
			onIndexReady={(index) => (mapIndex = index)}
			onRouteEdgeClick={(_edgeId, leg) => selectLeg(leg)}
		/>
	</div>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: 20rem 1fr;
		height: 100vh;
	}
	.map {
		min-height: 0;
	}
	@media (max-width: 800px) {
		.layout {
			grid-template-columns: 1fr;
			grid-template-rows: auto 60vh;
		}
	}
</style>
```

This site's [route demo](demo) is the full version of this example: search, floors, preferences, warnings, device location and saved routes.

## Selection and the index {#selection}

- With `selectable` set, clicking a building, hallway or segment on the map updates the bound `selectedBuildingId` / `selectedFloor` / `selectedSegmentId`. A click on the map does not move the map; changing these values from outside moves the map to the selection.
- Pass the `CampusMapIndex` from `onIndexReady` to `createLocalBuildingSearchProvider(index, { graph })` so search also covers the building codes of the map index.
- `CampusBuilding.id` and `buildingId` in the route data use the same codes (`01-165`, `name:Graduate Hotel`).

## Common problems {#faq}

| Problem | Cause / fix |
|---|---|
| The map is blank with zero height | The parent has no height; `variant="fill"` needs a parent with an explicit height |
| The Gopher Way switch is grey | No `gopherWaySources`, or loading failed (`onStatusChange` received `error`) |
| The route does not show | A failed route was passed (`status !== 'success'`), or the same `plannedRoute` object was modified (pass a new object) |
| Panels cover the map on mobile | Use `focusPadding` |
| Base map tiles are slow or refused | The default is the public OpenStreetMap tiles; use `tileUrl` and `tileAttribution` for your own tile service, see [Base map, area and map instance](#map-setup) |
