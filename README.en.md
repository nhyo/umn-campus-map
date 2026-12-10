# umn-campus-map

[简体中文](README.md) | **English** | [Live Demo](https://umn-campus-map.vercel.app/) | [Documentation](https://umn-campus-map.vercel.app/docs/en-US)

> **[Live Demo](https://umn-campus-map.vercel.app/)**: UMN Campus Explorer in the browser. Search buildings, pick a floor, tap a Gopher Way segment and plan a route.

[![Release](https://img.shields.io/github/v/release/nhyo/umn-campus-map?sort=semver)](https://github.com/nhyo/umn-campus-map/releases/latest)
[![License: MIT](https://img.shields.io/github/license/nhyo/umn-campus-map)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/nhyo/umn-campus-map/total)](https://github.com/nhyo/umn-campus-map/releases)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Leaflet 1.9](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)](https://leafletjs.com/reference-1.9.4.html)

A map component and walking route library for the University of Minnesota Twin Cities campus, with an online map example built on it.

This repository is a concrete data application of [`campus-map-builder`](https://github.com/nhyo/campus-map-builder): the builder fetches raw data from UMN's official map services and OpenStreetMap, processes it with the UMN preset, and generates the normalized display and routing data used here. This project presents that generated data through the library components and the online map.

- **The `CampusMap` component** (Svelte 5 + Leaflet): the campus map with a toggleable Gopher Way layer, selection of buildings, floors and segments, routes and the device position.
- **Bundled generated data**: the Gopher Way layers, building information and routing data (indoor network, entrances, elevators and stairs, the OpenStreetMap outdoor network), sourced from the official UMN ArcGIS layers and OpenStreetMap and processed by [`campus-map-builder`](https://github.com/nhyo/campus-map-builder).
- **Route planning**: Gopher Way-first hybrid routes, building search, position matching and open / closed status, with hooks for outside services.
- **A data format specification**: other campuses' data that follows it works too.
- **UMN Campus Explorer** (`src/routes`): the online map and documentation site.

## Documentation

- [English Documentation](https://umn-campus-map.vercel.app/docs/en-US), [中文技术文档](https://umn-campus-map.vercel.app/docs/zh-CN): installing, every API, the data, route planning, the map component, errors and limits, examples.
- [Data sources and coverage](DATA_SOURCES.md)
- [Data generation and handoff](https://github.com/nhyo/campus-map-builder)

## Install

The package ships as a GitHub Release asset; it is not published to the npm registry:

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz
```

It needs `svelte@^5`.

## Quick start

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import { planHybridRoute, type PlannedRoute } from 'umn-campus-map/routing';

	let route = $state<PlannedRoute | null>(null);

	async function plan() {
		const result = await planHybridRoute({
			origin: { buildingId: '01-165', floor: '04' }, // Keller Hall, floor 4
			destination: { buildingId: '01-068' } // Centennial Hall
		});
		route = result.status === 'success' ? result : null;
	}
</script>

<button onclick={plan}>Plan route</button>
<CampusMap gopherWaySources={bundledGopherWaySources} plannedRoute={route} showRouteInstructions />
```

For more, see [Getting started](https://umn-campus-map.vercel.app/docs/en-US/getting-started), [CampusMap integration](https://umn-campus-map.vercel.app/docs/en-US/campus-map) and [Hybrid routing](https://umn-campus-map.vercel.app/docs/en-US/hybrid-routing).

> These are not official routes: many indoor connections are inferred, and open status and accessibility are mostly unknown. Always show the route's `warnings` to the user.

## Using AI

When an AI coding tool uses or develops this library, just have it read [`AI.md`](AI.md). The file is written for AI agents and holds the usage, every export, examples, a repository guide and the type declarations. The same file is also here:

- after installing the package: `node_modules/umn-campus-map/AI.md`
- on the website: https://umn-campus-map.vercel.app/AI.md

## Develop

```sh
npm install
npm run dev        # online map and docs at http://localhost:5173/
npm run check      # type check
npm test           # routing tests (Node 22.18+ / 23.6+)
npm run build      # build the site and package the component
npm pack           # -> umn-campus-map-<version>.tgz
```

Every command, data updates and the release steps are in [Docs site](https://umn-campus-map.vercel.app/docs/en-US/docs-site) and [`ai/repo.yaml`](ai/repo.yaml).

## License

The code is released under the [MIT](LICENSE) license. See [DATA_SOURCES.md](DATA_SOURCES.md)
for the bundled map data.
