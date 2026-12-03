# umn-campus-map

[简体中文](README.md) | **English** | [Live Demo](https://umn-campus-map.vercel.app/)

> **[Live Demo](https://umn-campus-map.vercel.app/)**: UMN Campus Explorer, ready to use in the browser. The online version currently shows the base map only; the Gopher Way layer will be enabled once a public data source is confirmed (see [DATA_SOURCES.md](DATA_SOURCES.md)).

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

The package contains **no map data**. The host app serves the four Gopher Way GeoJSON files
and passes their URLs to the component. See [DATA_SOURCES.md](DATA_SOURCES.md) for fields and
coverage.

## Install the component

The package is distributed as a tarball attached to a GitHub Release (it is not on the npm
registry). Pin an exact version:

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.2.0/umn-campus-map-0.2.0.tgz
```

Peer dependency: `svelte@^5`. Runtime dependencies (`leaflet`, `@lucide/svelte`) are installed
automatically.

## Component usage

### Basic (unchanged from 0.1.x)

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

`VITE_GOPHER_WAY_DATA_URL` is the URL of the folder that holds the four GeoJSON files, set at
build time. For a local preview, copy the files into `static/data/gopher-way/` (git-ignored and
never packed) and set it to `/data/gopher-way`. Left empty, the site shows the base map only,
says that the data is not configured and links to the official maps.

Site features:

- search the Gopher Way buildings in the current map area (by name or data ID);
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
```

## Release

1. Bump `version` in `package.json`.
2. `npm pack` and check the file list.
3. Create a GitHub Release `v<version>` and attach `umn-campus-map-<version>.tgz`.

## License

The code is released under the [MIT](LICENSE) license. Map data is not part of this repository;
see [DATA_SOURCES.md](DATA_SOURCES.md) for its terms.
