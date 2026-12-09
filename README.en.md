# umn-campus-map

[简体中文](README.md) | **English** | [Live Demo](https://umn-campus-map.vercel.app/) | [Documentation](https://umn-campus-map.vercel.app/docs/en-US)

> **[Live Demo](https://umn-campus-map.vercel.app/)**: UMN Campus Explorer in the browser. Search buildings, pick a floor, tap a Gopher Way segment and read its details.

[![Release](https://img.shields.io/github/v/release/nhyo/umn-campus-map?sort=semver)](https://github.com/nhyo/umn-campus-map/releases/latest)
[![License: MIT](https://img.shields.io/github/license/nhyo/umn-campus-map)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/nhyo/umn-campus-map/total)](https://github.com/nhyo/umn-campus-map/releases)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Leaflet 1.9](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)](https://leafletjs.com/reference-1.9.4.html)

This repository has two parts:

- **The `umn-campus-map` component library**: a Svelte 5 component that shows the University
  of Minnesota Twin Cities campus on a Leaflet map, with a toggleable Gopher Way layer
  (connected buildings, indoor hallways, routes and floor changes) and optional selection of
  buildings, floors and segments.
- **The UMN Campus Explorer site** (`src/routes`): a public map home page built on the
  component. Search buildings, pick a floor, tap a Gopher Way segment and read its details,
  with a legend, coverage notes, data sources and links to the official maps.

Since 0.3.0 the package **ships a Gopher Way data snapshot** (four GeoJSON files, about
1.1 MB), available through the separate entry `umn-campus-map/gopher-way-data`; you can still
pass your own data URLs. See [DATA_SOURCES.md](DATA_SOURCES.md) for fields, coverage and the
snapshot.

Since 0.4.0 it also ships **basic information** for those buildings (official name,
abbreviation, address, type, year built, accessibility category, photo and official page), taken
from the UMN building layer behind campusmaps.umn.edu, through the entry
`umn-campus-map/building-info`.

Since 0.5.0 it ships **routing data and a route planner**: route nodes and connections,
building entrances, elevators / stairs / floor-name changes, accessibility, card access,
direction, indoor/outdoor, estimated times and route status, built from official UMN ArcGIS
layers. Every record names its source and whether a connection is official, inferred or unknown.
An outdoor walking network from OpenStreetMap is included (unrestricted by project rule, joined
to the Gopher Way only at building entrances). Use it through the entry `umn-campus-map/routing`
(`planRoute`); see [DATA_SOURCES.md](DATA_SOURCES.md#routing-data). The map now covers the whole Twin Cities campus,
St. Paul included.

0.6.0 adds **Gopher Way-first hybrid route planning** (`planHybridRoute`): a Gopher Way-only route
first, then short outdoor connectors between Gopher Way entrances, and a fully outdoor route only
when allowed. Outdoor routing, building search, map matching and route status providers plug in
(API keys are injected by the host app), and `CampusMap` can draw the planned route and the
device position; see [Hybrid routing](#hybrid-routing-gopher-way-first).

0.7.0 applies project rules to the routing data: every connection is open and two-way, entrances
lead to every floor of their building, the floors of a building are connected, gaps under 5 m are
joined, and buildings without an entrance are entered where they are closest to a way. Every
Gopher Way building can now be reached from outside.

From 0.8.0 elevators and stairs are usable and serve every floor of their building, and unknown
accessibility counts as passable by default (`allowUnknownAccessibility` defaults to `true`), so
step-free routing finds routes.

## Online Website

- [Open the online map](https://umn-campus-map.vercel.app/)
- [中文技术文档](https://umn-campus-map.vercel.app/docs/zh-CN)
- [English Documentation](https://umn-campus-map.vercel.app/docs/en-US)

The technical documentation and the map are one website: the map is at `/` and the docs are at
`/docs` (Chinese by default, then the language you chose last). The docs explain how to integrate
this library into a project (data, API, hybrid routing, errors and limits, examples) and include a
route demo built on this library's own code. Documentation in the map's top bar and the About panel
link to them too.

## Install the component

The package is distributed as a tarball attached to a GitHub Release (it is not on the npm
registry). Pin an exact version:

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.14.0/umn-campus-map-0.14.0.tgz
```

Peer dependency: `svelte@^5`. Runtime dependencies (`leaflet`, `@lucide/svelte`) are installed
automatically.

## Component usage

### With the bundled data

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
</script>

<CampusMap gopherWaySources={bundledGopherWaySources} />
```

`bundledGopherWaySources` points at the packaged files with `new URL(..., import.meta.url)`, so
Vite, webpack 5 and similar bundlers copy the four files into your build. The data is only
bundled when you import this entry. The raw files are also available as
`umn-campus-map/data/gopher-way/<name>.geojson`.

### Building information

```ts
import { getBuildingInfo, formatAddress } from 'umn-campus-map/building-info';

const info = getBuildingInfo('01-165'); // a CampusBuilding.code
info?.officialName; // 'Kenneth H Keller Hall'
info?.abbreviation; // 'KHKH'
formatAddress(info); // '200 Union Street SE, Minneapolis, MN 55455'
info?.detailPageUrl; // official building page, with opening hours
```

The entry also exports `buildingInfo` (all records), `buildingInfoSource` (source and retrieval
date) and the types `CampusBuildingInfo` and `CampusBuildingAddress`. Opening hours are only on
the official building pages and are not included.

### Routing data

```ts
import { loadRouteGraph, planRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph(); // reads the bundled files in src/lib/data/routing/ (outdoor ways included)
const route = planRoute(
	graph,
	{ buildingId: '01-165', floor: '04' }, // or a node id, { lat, lng } or { accessPointId }
	{ lat: 44.9762, lng: -93.233 },
	{ optimize: 'time', accessibleOnly: true, allowUnknownAccessibility: true }
);
if (route.found) {
	route.legs; // grouped by building / floor / kind: walk, elevator, floor-change, building-change, entrance, outdoor
	route.geometry; // the whole route as one LineString (walking direction)
	route.totalEstimatedSeconds; // estimate
	route.warnings; // everything uncertain about this route
} else {
	route.reason; // origin-not-found | destination-not-found | no-path
	route.relaxations; // preference changes that would each find a route
}
```

**Project rules** (the maintainer's decision, not official data): no live status is used, so
every connection is open and two-way; an entrance leads to every floor of its building, in and out;
the floors of one building are connected, and floor changes without an official transition feature
count as connected; gaps under 5 m are joined; a building without an entrance is entered where it is
closest to an outdoor way (`synthetic: true` entrances); elevators and stairs are usable and serve
every floor of their building; unknown accessibility counts as passable by default
(`allowUnknownAccessibility` defaults to `true`, set it to `false` for the strict mode; stairs are
never step-free). See
[DATA_SOURCES.md](DATA_SOURCES.md#routing-data).

`planRoute` finds the cheapest route with Dijkstra (estimated time by default, metres with
`optimize: 'distance'`). Closed segments (for example from a status provider) are never used;
restricted segments are not used by default. Inferred links, unknown accessibility and
floor changes can be penalised (`inferredPenaltySeconds`, `unknownAccessibilityPenaltySeconds`,
`floorChangePenaltySeconds`). The result's `summary` counts inferred, same-building, outdoor and
unknown-status steps.

Outdoor ways come from OpenStreetMap (© OpenStreetMap contributors, ODbL) and, by project rule,
have **no restrictions**: anyone may walk them, either way, at any time (only steps are not
accessible). Indoor and outdoor networks meet only at building entrances, so routes between
buildings the Gopher Way does not join, and between Minneapolis and St. Paul, go along outdoor
ways. For the Gopher Way only, pass `sources` without `outdoorNetwork`:

```ts
const { outdoorNetwork, ...indoorOnly } = bundledRouteDataSources;
const graph = await loadRouteGraph({ sources: indoorOnly });
```

This is not an official route: most indoor links are inferred, most status is unknown, and
weather, construction and traffic are not considered outdoors.

Other helpers:

- `RouteGraph` holds `nodes`, `edges`, `accessPoints`, `verticalConnectors`,
  `segmentAttributes`, `routeStatus` and `manifest`, plus lookups by id and an adjacency list.
- By default `checkEdge()` rejects closed, restricted (partly closed) and `unknown` connections;
  `inferred` ones are allowed and named in `reasons`. Card access is `unknown` when no source has
  it; unknown accessibility counts as passable by project rule (not with
  `allowUnknownAccessibility: false`).
- Also exported: `loadRouteData()`, `parseRouteData()`, `parseOutdoorNetwork()`,
  `decodePolyline()`, `buildRouteGraph()`, `isOutdoorEdge()`, `reachableFrom()`,
  `validateRouteData()`, `bundledRouteDataSources` and all types (`RouteNode`, `RouteEdge`,
  `AccessPointProperties`, `VerticalConnectorProperties`, `SegmentAttributes`, `RouteStatus`,
  `RouteDataManifest`, …).
- The standalone site has a simple directions panel (see "Run the standalone site").

### Hybrid routing (Gopher Way first)

`planHybridRoute()` is the high-level planner for apps: it uses the Gopher Way as much as it
can, walks outside only for short stretches when it must, and hands the whole route to outdoor
routing only when the caller allows it.

```ts
import { createFallbackRoutePlanner, planHybridRoute, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({
	graph, // optional: without it the bundled data is loaded and cached
	origin: { buildingId: '01-050' }, // The Barn (no Gopher Way)
	destination: { buildingId: '01-068' }, // Centennial Hall (no Gopher Way)
	preferences: { maxOutdoorDistanceMeters: 350, requireAccessible: false },
	allowFullExternalFallback: false // default false
});

route.status; // success | no-route | invalid-input | provider-error
route.routeStrategy; // gopher-way-only | gopher-way-with-outdoor-connector | outdoor-only | full-external-fallback | none
route.legs; // each: mode, geometry, distanceMeters, estimatedSeconds, from, to, edgeIds, providerId, source, status, segments, instructions, warnings
route.summary; // gopherWayMeters, outdoorMeters, externalMeters, gopherWayShare, outdoorConnectors, floorChanges, longestOutdoorMeters
route.transitions; // where elevators, stairs, floor-name changes and building doors are
route.stages; // what each stage did: found | no-path | skipped | error
route.reasons; // why there is no route, and which relaxed preference would find one
```

An endpoint is `{ nodeId }`, `{ accessPointId }`, `{ buildingId, floor? }`, `{ lat, lng }` or a node
id string, resolved in that order of priority. A building resolves to its Gopher Way nodes (or,
without the Gopher Way, to its entrances; without any entrance, to its point closest to an outdoor
way), **never to its centre**; coordinates snap only to an
outdoor node or entrance within 75 m. `resolveRouteEndpoint()` exposes this step.

**Gopher Way-only and hybrid routes**

- A **Gopher Way-only route** (`gopher-way-only`) uses only the indoor network: Gopher Way lines,
  building links, same-building links, elevators and floor transitions.
  `planGopherWayRoute(graph, origin, destination, preferences)` does just this (synchronously).
- A **hybrid route** (`gopher-way-with-outdoor-connector`) adds **short outdoor connectors**
  (`outdoor-connector`): from the start building to a nearby Gopher Way entrance, between two
  Gopher Way parts that do not join, or from a Gopher Way exit to the destination. Each connector
  is at most `maxOutdoorDistanceMeters` (default 350 m), and the route must walk indoors between
  two connectors (stepping into an entrance and out again does not chain them).
- A **full external fallback** (`full-external-fallback`) walks the whole way outdoors, without the
  Gopher Way.

Planning runs in stages and stops at the first one that finds a route:

1. Gopher Way only;
2. local hybrid: Gopher Way plus short connectors on the bundled OpenStreetMap ways;
3. provider hybrid: each side uses the local ways first; only a side the local data cannot walk
   calls `providers.outdoorRouting`, between candidate entrances ranked by straight distance
   (up to `maxCandidateAccessPoints` entrances and `maxCandidatePairs` pairs);
4. full external fallback, **only with `allowFullExternalFallback: true`**: providers first, then
   the local OpenStreetMap ways. The route carries a `no-gopher-way` warning and the map shows
   "This route does not use the Gopher Way indoor network."

With `allowOutdoorConnector: false` (or `preferences.allowOutdoorFallback: false`) only stage 1
runs. External routing engines are called in stages 3 and 4 only. Costs are seconds (metres with
`preferShortestDistance`): outdoors ×1.5 with `preferIndoor`, +30 per step outside, +120 per floor
change with `avoidFloorChanges`, +10 for stairs. With `avoidClosedSegments: false`, closed (+900)
and restricted (+300) segments may be used, with a penalty and a warning.

**Telling legs apart**

`leg.mode` is `gopher-way`, `indoor-hallway`, `entrance`, `outdoor-connector`, `outdoor-walk`,
`stairs`, `elevator` or `floor-transition`; `leg.source` is `local` or `external` and
`leg.providerId` is `local-gopher-way`, `local-osm` or the provider's id. `combineRouteLegs()`
builds a `PlannedRoute` from your own legs (for example from a provider), and
`getRouteInstructions()` returns the text directions of a route.

**The local route graph**

`loadRouteGraph()` reads the bundled files; pass `sources` for your own hosted copies, or `fetch`
(for example to read local files in Node). `findNearbyGopherWayAccessPoints(graph, endpoint,
{ limit })` lists nearby Gopher Way entrances by walking distance; `findNearestRouteNode()` finds the
nearest route node.

**Providers: building search, outdoor routing, map matching, route status**

External services plug in as providers; the package contains no API keys. **The host app injects
keys** (for example read from a server-side environment variable and put into a request header, or
behind its own backend proxy). Never commit keys to this package or repository.

```ts
import {
	createLocalBuildingSearchProvider,
	createRemoteBuildingSearchProvider,
	createFallbackBuildingSearchProvider,
	searchResultToEndpoint,
	createLocalOutdoorRoutingProvider,
	createRemoteOutdoorRoutingProvider,
	createFallbackOutdoorRoutingProvider
} from 'umn-campus-map/routing';

// Building search: local (exact, then fuzzy) + remote
const search = createFallbackBuildingSearchProvider([
	createLocalBuildingSearchProvider(index, { graph }), // index from CampusMap's onIndexReady, or null
	createRemoteBuildingSearchProvider({
		providerId: 'campus-search',
		endpoint: '/api/building-search', // your backend adds the API key
		responseMapper: (body) => body.results // -> BuildingSearchResult[]
	})
]);
const [hit] = await search.search({ query: 'Keller' });
const origin = searchResultToEndpoint(hit); // { buildingId, floor?, accessPointId? }, never the label point

// Outdoor routing: falls back to the local OpenStreetMap ways when the service fails
const outdoorRouting = createFallbackOutdoorRoutingProvider([
	createRemoteOutdoorRoutingProvider({
		providerId: 'my-walking-router',
		endpoint: '/api/walk', // or a third-party URL; the app adds its key in requestMapper
		requestMapper: (request, endpoint) => ({ url: endpoint, init: { method: 'POST', body: JSON.stringify(request) } }),
		responseMapper: (body) => ({ geometry: body.geometry, distanceMeters: body.distance, durationSeconds: body.duration })
	}),
	createLocalOutdoorRoutingProvider(graph)
]);

const route = await planHybridRoute({ graph, origin, destination, providers: { outdoorRouting } });
```

Provider legs are checked: missing geometry, an invalid distance or a two-point straight line
longer than 40 m is rejected (a made-up straight line is never presented as a route).
`createFallbackRoutePlanner({ providers, preferences })` bundles graph loading, caching and
providers and returns `{ graph(), plan(request) }`.

Route status providers (`createLocalRouteStatusProvider`, `createRemoteRouteStatusProvider`,
`createFallbackRouteStatusProvider`) update segment, access-point and connector statuses before
planning; when they fail, the bundled status is used with a `stale-status` warning.
`getRouteStatus(graph, targetId)` looks up one status.

**Device position**

```ts
import { matchPositionToRoute, findNearestRouteNode } from 'umn-campus-map/routing';

const match = matchPositionToRoute(graph, { lat, lng, accuracyMeters, floor }, route);
match.onRoute; // within 25 m of the route (widened by the accuracy, up to 25 m more)
match.shouldReroute; // off the route with a trustworthy fix
match.floor; match.floorSource; // device | route | unknown
match.confidence; // high (≤10 m) | medium (≤30 m) | low | unknown
```

GPS is unreliable indoors and knows no floors: the floor comes from the `floor` given by the
user / device, otherwise from the matched route edge, and an indoor match without a floor is at
most `low` confidence. `createLocalMapMatcherProvider()` offers the same as a provider.

**Validation**

`validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters })` checks that every edge exists,
closed segments are not presented as open, outdoor legs come from mapped ways or a named provider,
and every connector respects the length limit.

**Not a safety or accessibility guarantee**: most indoor links are inferred, "everything open,
two-way, entrances to every floor" is a project rule rather than real status, door access and
accessibility are mostly `unknown`, times are estimates, and outdoor connectors ignore weather,
construction and traffic. Each route's `warnings` list these uncertainties. Which links are
official, inferred or unknown is described in [DATA_SOURCES.md](DATA_SOURCES.md#routing-data).

### Showing a route on the map

```svelte
<CampusMap
	gopherWaySources={bundledGopherWaySources}
	plannedRoute={route}
	routeAlternatives={[]}
	currentPosition={position}
	activeRouteEdgeIds={match?.nearestEdgeId ? [match.nearestEdgeId] : []}
	showRouteInstructions
	focusPadding={{ bottom: panelHeight }}
	onRouteEdgeClick={(edgeId, leg) => …}
	onRouteNodeClick={(nodeId) => …}
	onRouteRendered={(route) => …}
/>
```

- Each kind of leg has its own style: Gopher Way thick maroon, other indoor links rose, entrances
  purple, outdoor connectors dotted blue, provider legs dashed, elevators / stairs / floor changes
  orange (see the exported `ROUTE_MODE_COLORS` and `ROUTE_MODE_LABELS`).
- Start A (green) and destination B (maroon) markers; icons at elevators, stairs and building doors.
- Closed segments get a red dashed overlay, restricted ones orange; `activeRouteEdgeIds` are
  highlighted gold.
- `routeAlternatives` are drawn grey and dashed; `currentPosition` as a blue dot with an accuracy
  circle.
- A new route is fitted into view, clear of `focusPadding` (e.g. a bottom panel), so the panel never
  hides it.
- A full external fallback shows "This route does not use the Gopher Way indoor network." on top.
- Without `plannedRoute` and the other new props the component behaves exactly as before.

See [`examples/hybrid-routing/`](examples/hybrid-routing/) for a runnable example.

### With your own data (unchanged from 0.1.x)

Your own data must follow the [data format specification](docs/en-US/data-spec.md) (currently 1.0.0): required fields, consistency rules and version rules. JSON Schemas ship with the package (`umn-campus-map/schemas/*.schema.json`); `validateRouteData` checks consistency.

```svelte
<script lang="ts">
	import { CampusMap, type GopherWaySources } from 'umn-campus-map';

	const gopherWaySources: GopherWaySources = {
		buildings: '/data/gopher-way/buildings.geojson',
		hallways: '/data/gopher-way/hallways.geojson',
		routes: '/data/gopher-way/routes.geojson',
		differentLevel: '/data/gopher-way/different-level.geojson'
	};
</script>

<CampusMap {gopherWaySources}>
	{#snippet toolbar()}
		<!-- Optional: your own bottom toolbar -->
	{/snippet}
</CampusMap>
```

### Selecting buildings, floors and segments

```svelte
<script lang="ts">
	import { CampusMap, type CampusMapIndex } from 'umn-campus-map';

	let index = $state.raw<CampusMapIndex | null>(null);
	let gopherWayMode = $state(false);
	let selectedBuildingId = $state<string | null>(null);
	let selectedFloor = $state<string | null>(null);
	let selectedSegmentId = $state<string | null>(null);
</script>

<CampusMap
	{gopherWaySources}
	selectable
	bind:gopherWayMode
	bind:selectedBuildingId
	bind:selectedFloor
	bind:selectedSegmentId
	onIndexReady={(value) => (index = value)}
/>
```

The `CampusMapIndex` passed to `onIndexReady` lists every building (name, data ID, floors,
bounds, whether it lies in the map area) and every segment (layer, OBJECTID, floor, length
computed from the geometry). Set `selectedBuildingId` to a building's `id` and the map moves
to it and highlights its default floor.

### Props

| Prop                 | Type                                | Description                                                                   |
| -------------------- | ----------------------------------- | ----------------------------------------------------------------------------- |
| `gopherWaySources`   | `GopherWaySources \| null`          | URLs of the four GeoJSON files. Without them only the base map is shown.      |
| `toolbar`            | `Snippet`                           | Optional bottom toolbar. The legend moves up to leave room for it.            |
| `label`              | `string`                            | Accessible label of the map region.                                           |
| `variant`            | `'card' \| 'fill'`                  | `card` (default): rounded card from 30rem up. `fill`: fills its parent.       |
| `showLegend`         | `boolean`                           | Show the built-in legend. Default `true`.                                     |
| `showZoomControls`   | `boolean`                           | Show the zoom in / out buttons. Default `true`.                               |
| `showModeToggle`     | `boolean`                           | Show the map mode button. Default `true`; `bind:gopherWayMode` works without it. |
| `showModeBadge`      | `boolean`                           | Show the mode badge in Gopher Way mode. Default `true`.                       |
| `networkName`        | `string`                            | Name of the indoor network in the built-in text. Default `'Gopher Way'`.      |
| `labels`             | `CampusMapLabelOverrides`           | Map text, all or part of it; `CAMPUS_MAP_LABELS_ZH_CN` is built-in Chinese. Default English. |
| `theme`              | `CampusMapThemeOverrides`           | Colours of the controls and shapes, all or part of them. Default UMN maroon and gold. |
| `maxZoom`            | `number`                            | Highest zoom level, `minZoom`–22. Default `22`. Past `maxNativeZoom` the base map is scaled up (and blurs); Gopher Way shapes stay sharp. |
| `tileUrl`            | `string`                            | Base map tile URL template. Default: the public OpenStreetMap tiles; use your own tile service in production. |
| `tileAttribution`    | `string`                            | Credit (HTML) for the tiles. Default: the OSM credit with the default tiles, none with your own, so give your provider's. |
| `maxNativeZoom`      | `number`                            | Highest zoom the tile service has. Default `19`. |
| `bounds`             | `MapBounds \| null`                 | Area the map stays inside, `[southWest, northEast]`. Default: the UMN Twin Cities campus; `null`: no limit. |
| `center`             | `LatLngTuple`                       | Starting centre `[latitude, longitude]`. Default `[44.974, -93.234]`. |
| `initialZoom`        | `number`                            | Starting zoom level. Default `16`. |
| `minZoom`            | `number`                            | Lowest zoom level. Default `13`. |
| `selectable`         | `boolean`                           | Let users tap buildings, hallways and routes to select them. Default `false`. |
| `gopherWayMode`      | `boolean` (bindable)                | Gopher Way mode on or off.                                                    |
| `selectedBuildingId` | `string \| null` (bindable)         | `CampusBuilding.id` of the selected building.                                 |
| `selectedFloor`      | `string \| null` (bindable)         | Selected floor code, for example `04` or `0B`.                                |
| `selectedSegmentId`  | `string \| null` (bindable)         | `GopherWaySegment.id` of the selected segment, for example `routes:60`.       |
| `focusPadding`       | `MapPadding`                        | Space (px) kept clear when the map moves to a selection, e.g. under a panel.  |
| `onIndexReady`       | `(index: CampusMapIndex) => void`   | Called once the data has loaded and been indexed.                             |
| `onMapReady`         | `(context: CampusMapReadyContext) => void \| (() => void)` | Called once the Leaflet map exists, with `map`, `leaflet` and `baseLayer`, for layers and controls of your own; the function you return runs when the component goes. |
| `onStatusChange`     | `(status: GopherWayStatus) => void` | Called on `unconfigured`, `loading`, `ready` and `error`.                     |
| `plannedRoute`       | `PlannedRoute \| null`             | Route to draw (from `planHybridRoute`). Nothing is drawn without it.          |
| `routeAlternatives`  | `PlannedRoute[]`                    | Other route options, grey and dashed.                                         |
| `currentPosition`    | `DevicePosition \| null`           | Device position: blue dot and accuracy circle.                                |
| `activeRouteEdgeIds` | `string[]`                          | Route edges to highlight, e.g. the current step.                              |
| `showRouteInstructions` | `boolean`                        | Show the leg-by-leg directions on the map. Default `false`.                   |
| `onRouteEdgeClick`   | `(edgeId, leg, legIndex) => void`   | Called when a route segment is clicked.                                       |
| `onRouteNodeClick`   | `(nodeId: string) => void`          | Called when the start, end, elevator, stairs or door marker is clicked.       |
| `onRouteRendered`    | `(route: PlannedRoute \| null) => void` | Called after the route is drawn (`null` when cleared).                   |

Exported types: `CampusMapProps`, `GopherWaySources`, `GopherWayStatus`, `CampusMapIndex`,
`CampusBuilding`, `CampusFloor`, `GopherWaySegment`, `GopherWaySegmentLayer`, `MapPadding`;
also `floorLabel()`, the constant `UNSPECIFIED_FLOOR` and the route styles `ROUTE_MODE_COLORS` and
`ROUTE_MODE_LABELS`, and the map text and colours `CAMPUS_MAP_LABELS_ZH_CN`, `DEFAULT_LABELS`,
`resolveLabels`, `DEFAULT_THEME` and `resolveTheme`.

### Behaviour

- Leaflet is imported after the component mounts, so the component is safe to render with SSR.
- The plain OpenStreetMap base map is shown first, behind a loading screen. The four GeoJSON
  files are fetched in parallel; the Gopher Way layer is built after the base map has appeared
  and is reused on every toggle. The URLs are read once when the component mounts.
- Buildings, hallways and routes are linked by the building and floor codes in
  `SITE_BUILDING_FLOOR`; features without a standard code are linked by `BLDG_NAME_LABEL`. The
  data has no connections between segments, and the component does not infer any.
- With `selectable`, wide invisible hit areas sit over the routes so thin lines can be tapped
  on phones.
- The selection is independent of the layer toggle and survives it.
- The Leaflet stylesheet is imported by the component; no extra CSS import is needed.

Base map tiles come from OpenStreetMap; follow the
[OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Run the standalone site

```sh
npm install
cp .env.example .env   # set VITE_GOPHER_WAY_DATA_URL
npm run dev
```

The site uses the bundled data by default; no setup is needed. The build variable
`VITE_GOPHER_WAY_DATA_URL` points it at another data folder instead (with the same four file
names, and CORS if it is on another origin). Set it to `none` to show the base map only, with a
"not configured" notice and links to the official maps.

Site features:

- search the Gopher Way buildings of the Twin Cities campus (Minneapolis East Bank, West Bank
  and St. Paul) by name, official name, abbreviation, address or data ID;
- building details show the official name, abbreviation, address, type, year built,
  accessibility category and a photo, with a link to the official building page (hours and
  access);
- selecting a building moves the map, highlights it and lists the floors in the data;
- picking a floor shows its outline, hallways and segments, and says so when there is no plan;
- pick a segment in the list or on the map to see its building, floor, type, length and
  source (file, OBJECTID, raw code);
- bottom details sheet on phones, sidebar on wide screens;
- legend, coverage, known gaps, data sources and official UMN map links;
- a "Directions" panel: pick start and destination buildings (and floors) and preferences
  (step-free, avoid stairs, full external fallback, longest outdoor walk); the route from
  `planHybridRoute` is drawn on the map with its legs, directions and warnings (the routing data
  loads only when the panel opens).

## Develop

```sh
npm run dev        # standalone site / component preview
npm run check      # svelte-check
npm run check:docs       # check that the Chinese and English docs match (pages, anchors, code, links)
npm run check:snippets   # type-check the ts / svelte code blocks of the docs
npm run build      # build the site (with the /docs documentation) and package the component
npm run prepack    # svelte-package + publint -> dist/
npm pack           # -> umn-campus-map-<version>.tgz
npm run data:buildings   # refetch building information from the UMN building layer
npm run data:routing:fetch      # fetch the official ArcGIS layers for routing -> data/sources/arcgis/
npm run data:routing:osm        # fetch OpenStreetMap ways and entrances -> data/sources/osm/
npm run data:routing:build      # generate src/lib/data/routing/
npm run data:routing:validate   # validate the routing data (Node 22.18+ / 23.6+)
npm test                        # routing tests (node:test on the TypeScript sources, Node 22.18+ / 23.6+)
node examples/hybrid-routing/plan-route.mjs   # hybrid routing example (after npm run build)
```

## Release

1. Bump `version` in `package.json`.
2. `npm pack` and check the file list.
3. Create a GitHub Release `v<version>` and attach `umn-campus-map-<version>.tgz`.

## License

The code is released under the [MIT](LICENSE) license. See [DATA_SOURCES.md](DATA_SOURCES.md)
for the bundled map data.
