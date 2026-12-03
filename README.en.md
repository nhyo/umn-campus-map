# umn-campus-map

[简体中文](README.md) | **English** | [Live Demo](https://umn-campus-map.vercel.app/)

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

## Install the component

The package is distributed as a tarball attached to a GitHub Release (it is not on the npm
registry). Pin an exact version:

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.5.0/umn-campus-map-0.5.0.tgz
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

`planRoute` finds the cheapest route with Dijkstra (estimated time by default, metres with
`optimize: 'distance'`). Closed segments are never used; restricted (partly closed) segments and
`unknown` placeholder links are not used by default. Inferred links, unknown accessibility and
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
  `inferred` ones are allowed and named in `reasons`. Accessibility, card access and direction are
  `unknown` when no source has them and are never assumed passable.
- Also exported: `loadRouteData()`, `parseRouteData()`, `parseOutdoorNetwork()`,
  `decodePolyline()`, `buildRouteGraph()`, `isOutdoorEdge()`, `reachableFrom()`,
  `validateRouteData()`, `bundledRouteDataSources` and all types (`RouteNode`, `RouteEdge`,
  `AccessPointProperties`, `VerticalConnectorProperties`, `SegmentAttributes`, `RouteStatus`,
  `RouteDataManifest`, …).
- There is no route-planning UI yet.

### With your own data (unchanged from 0.1.x)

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
| `selectable`         | `boolean`                           | Let users tap buildings, hallways and routes to select them. Default `false`. |
| `gopherWayMode`      | `boolean` (bindable)                | Gopher Way mode on or off.                                                    |
| `selectedBuildingId` | `string \| null` (bindable)         | `CampusBuilding.id` of the selected building.                                 |
| `selectedFloor`      | `string \| null` (bindable)         | Selected floor code, for example `04` or `0B`.                                |
| `selectedSegmentId`  | `string \| null` (bindable)         | `GopherWaySegment.id` of the selected segment, for example `routes:60`.       |
| `focusPadding`       | `MapPadding`                        | Space (px) kept clear when the map moves to a selection, e.g. under a panel.  |
| `onIndexReady`       | `(index: CampusMapIndex) => void`   | Called once the data has loaded and been indexed.                             |
| `onStatusChange`     | `(status: GopherWayStatus) => void` | Called on `unconfigured`, `loading`, `ready` and `error`.                     |

Exported types: `CampusMapProps`, `GopherWaySources`, `GopherWayStatus`, `CampusMapIndex`,
`CampusBuilding`, `CampusFloor`, `GopherWaySegment`, `GopherWaySegmentLayer`, `MapPadding`;
also `floorLabel()` and the constant `UNSPECIFIED_FLOOR`.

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
- legend, coverage, known gaps, data sources and official UMN map links.

## Develop

```sh
npm run dev        # standalone site / component preview
npm run check      # svelte-check
npm run build      # build the site and package the component
npm run prepack    # svelte-package + publint -> dist/
npm pack           # -> umn-campus-map-<version>.tgz
npm run data:buildings   # refetch building information from the UMN building layer
npm run data:routing:fetch      # fetch the official ArcGIS layers for routing -> data/sources/arcgis/
npm run data:routing:osm        # fetch OpenStreetMap ways and entrances -> data/sources/osm/
npm run data:routing:build      # generate src/lib/data/routing/
npm run data:routing:validate   # validate the routing data (Node 22.18+ / 23.6+)
```

## Release

1. Bump `version` in `package.json`.
2. `npm pack` and check the file list.
3. Create a GitHub Release `v<version>` and attach `umn-campus-map-<version>.tgz`.

## License

The code is released under the [MIT](LICENSE) license. See [DATA_SOURCES.md](DATA_SOURCES.md)
for the bundled map data.
