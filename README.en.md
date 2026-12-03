# umn-campus-map

[简体中文](README.md) | **English**

[![Release](https://img.shields.io/github/v/release/nhyo/umn-campus-map?sort=semver)](https://github.com/nhyo/umn-campus-map/releases/latest)
[![License: MIT](https://img.shields.io/github/license/nhyo/umn-campus-map)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/nhyo/umn-campus-map/total)](https://github.com/nhyo/umn-campus-map/releases)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Leaflet 1.9](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)](https://leafletjs.com/reference-1.9.4.html)

A Svelte 5 component that shows the University of Minnesota Twin Cities campus on a
Leaflet map, with a toggleable Gopher Way layer (connected buildings, indoor hallways,
routes and floor changes) and its legend.

The package contains **no map data**. The host app serves the four Gopher Way GeoJSON
files and passes their URLs to the component.

## Install

The package is distributed as a tarball attached to a GitHub Release (it is not on the
npm registry). Pin an exact version:

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.1.1/umn-campus-map-0.1.1.tgz
```

Peer dependency: `svelte@^5`. Runtime dependencies (`leaflet`, `@lucide/svelte`) are
installed automatically.

## Usage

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

### Props

| Prop               | Type               | Description                                                                |
| ------------------ | ------------------ | -------------------------------------------------------------------------- |
| `gopherWaySources` | `GopherWaySources` | Required. URLs for `buildings`, `hallways`, `routes` and `differentLevel`. |
| `toolbar`          | `Snippet`          | Optional bottom toolbar. The legend moves up to leave room for it.         |
| `label`            | `string`           | Accessible label of the map region.                                        |

The URLs are read once when the component mounts.

### Behaviour

- Leaflet is imported after the component mounts, so the component is safe to render
  with SSR.
- The plain OpenStreetMap base map is shown first, behind a loading screen. The four
  GeoJSON files are fetched in parallel; the Gopher Way layer is built after the base
  map has appeared and is reused on every toggle.
- The Leaflet stylesheet is imported by the component; no extra CSS import is needed.
- The map card is `100dvh` tall on narrow screens and becomes a rounded card at
  `30rem` and wider.

Base map tiles come from OpenStreetMap; follow the
[OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Develop

```sh
npm install
npm run dev        # preview app in src/routes
npm run check      # svelte-check
npm run prepack    # svelte-package + publint -> dist/
npm pack           # -> umn-campus-map-<version>.tgz
```

To preview the Gopher Way layer locally, copy the GeoJSON files into
`static/data/gopher-way/`. That folder is git-ignored and never packed.

## Release

1. Bump `version` in `package.json`.
2. `npm pack` and check the file list.
3. Create a GitHub Release `v<version>` and attach `umn-campus-map-<version>.tgz`.

## License

[MIT](LICENSE)
