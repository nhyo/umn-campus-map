---
title: Getting started
description: Install umn-campus-map 0.15.1, the import entry points, what it depends on, and a first Gopher Way-first route.
sources:
  - package.json
  - src/lib/index.ts
  - src/lib/routing.ts
  - src/lib/gopher-way-data.ts
  - examples/hybrid-routing/plan-route.mjs
---

# Getting started

## Install {#install}

umn-campus-map is **not published to the npm registry**. Version 0.15.1 ships as a GitHub Release asset (`umn-campus-map-0.15.1.tgz`, about 1.8 MB) that contains the built `dist/`:

```powershell
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz
```

Your `package.json` then contains:

```json
{
	"dependencies": {
		"umn-campus-map": "https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz"
	}
}
```

> [!WARNING]
> Do not install with `npm install github:nhyo/umn-campus-map#v0.15.1`. The repository's `.gitignore` excludes `dist/`, and the `prepare` script only runs `svelte-kit sync`, so a package installed from Git has no `dist/` to import.

## Requirements {#requirements}

| Dependency | Requirement | Notes |
|---|---|---|
| `svelte` | `^5.0.0` (peer) | `CampusMap` is a Svelte 5 component (runes). |
| `leaflet` | `^1.9.4` (a dependency of the package, installed for you) | `CampusMap` imports it dynamically in `onMount`, so it is safe with SSR. |
| `@lucide/svelte` | A dependency of the package, installed for you | Icons on the map. |
| Bundler | Must support `new URL('./file', import.meta.url)` | Vite, webpack 5 and Rollup copy the data files into the build. SvelteKit (Vite) needs no setup. |
| `@types/geojson` | Recommended as a devDependency | Route geometry types come from `geojson`. |

The library does **not** depend on any third-party map SDK, routing SDK or API key.

## Import entry points {#entry-points}

| Entry | Contents | Import it when |
|---|---|---|
| `umn-campus-map` | The `CampusMap` component, `ROUTE_MODE_COLORS`, `ROUTE_MODE_LABELS`, `floorLabel`, `UNSPECIFIED_FLOOR` and the map types | A page shows the map |
| `umn-campus-map/gopher-way-data` | `bundledGopherWaySources`: URLs of the four Gopher Way layer files | You show the Gopher Way layers (pass it to `gopherWaySources`) |
| `umn-campus-map/routing` | Every routing function, provider and type, plus `bundledRouteDataSources` | You plan routes, search buildings or match positions |
| `umn-campus-map/routing/core` | The same as `umn-campus-map/routing`, without `bundledRouteDataSources` and with no reference to the packaged data files; you pass `graph` / `sources` yourself | You use your own data set, or do not want the UMN routing data (about 7 MB) in your site; see [Two entries](api#entries) |
| `umn-campus-map/building-info` | `buildingInfo`, `getBuildingInfo()`, `formatAddress()` | You show a building's address, photo or official page |

The `exports` field of `package.json` also allows importing the data files directly: `umn-campus-map/data/gopher-way/*.geojson`, `umn-campus-map/data/routing/*.geojson` and `umn-campus-map/data/routing/*.json`. You rarely need this; see [Data loading and caching](data-loading#self-hosting).

```ts
import { CampusMap, ROUTE_MODE_COLORS, type CampusMapIndex } from 'umn-campus-map';
import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
import { getBuildingInfo } from 'umn-campus-map/building-info';
import { loadRouteGraph, planHybridRoute, type PlannedRoute } from 'umn-campus-map/routing';

void [CampusMap, ROUTE_MODE_COLORS, bundledGopherWaySources, getBuildingInfo, loadRouteGraph, planHybridRoute];
export type { CampusMapIndex, PlannedRoute };
```

> [!NOTE]
> Importing `umn-campus-map` alone does not load the route data. The routing code and data only reach the page when you import `umn-campus-map/routing` and call `loadRouteGraph()`.

## A first route {#first-route}

This plans a route from The Barn (`01-050`) to Centennial Hall (`01-068`). Neither building is on the Gopher Way, so the planner walks to the nearest Gopher Way access point, follows the Gopher Way, and walks out to the destination at the end.

```ts
import { getRouteInstructions, loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-050' },
	destination: { buildingId: '01-068' },
	preferences: { maxOutdoorDistanceMeters: 350 },
	allowFullExternalFallback: false
});

if (route.status === 'success') {
	console.log(route.routeStrategy); // 'gopher-way-with-outdoor-connector'
	console.log(Math.round(route.distanceMeters), 'm'); // 988 m (0.15.1 bundled data)
	console.log(`${Math.round(route.summary.gopherWayShare * 100)}% Gopher Way`); // 32%
	for (const line of getRouteInstructions(route)) console.log(line);
} else {
	console.log(route.status, route.error?.message, route.reasons);
}
```

The actual result with the 0.15.1 bundled data:

```text
Status:   success
Strategy: gopher-way-with-outdoor-connector
Distance: 988 m, about 17 min, 32% Gopher Way
  outdoor-connector    171 m  local/local-osm        The Barn → University Avenue Ramp entrance
  entrance              88 m  local/local-gopher-way
  gopher-way …               local/local-gopher-way  University Avenue Ramp → McNamara → Graduate Hotel → Washington Ave Ramp
  elevator …                 local/local-gopher-way
  entrance              22 m  local/local-gopher-way
  outdoor-connector    291 m  local/local-osm        Public Safety Bldg exit → Centennial Hall
```

## Running in Node {#node}

In a browser, `loadRouteGraph()` reads the bundled files with the global `fetch`. Node's `fetch` cannot read `file://` URLs, so pass your own `fetch` (the library's `examples/hybrid-routing/plan-route.mjs` does the same):

```ts
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRouteGraph } from 'umn-campus-map/routing';

const fileFetch: typeof fetch = async (input) => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	const text = await readFile(fileURLToPath(url), 'utf8');
	return new Response(text, { headers: { 'content-type': 'application/json' } });
};

const graph = await loadRouteGraph({ fetch: fileFetch });
console.log(graph.nodes.length, graph.edges.length); // 30758 45265
```

## SvelteKit notes {#sveltekit}

- `CampusMap` works on SSR pages: Leaflet is only imported in `onMount`.
- `loadRouteGraph()` requests about 7 MB of JSON (the outdoor network, `outdoor-network.json`, is about 2.8 MB of that; far less after HTTP compression). Load it in the browser when the user opens the route feature, not in every page's `load` function.
- Do not call `loadRouteGraph()` for every request in a server `+page.server.ts`. On the server, `bundledRouteDataSources` are `file://` URLs that need a custom `fetch`, and each call parses 30,000+ nodes again.
- For page structure see [Integration architecture](architecture); for a complete page see [CampusMap integration](campus-map#page-example).

## Next steps {#next}

- [Core interfaces](core-api): the six most used interfaces and a wrapper file you can copy.
- [Integration architecture](architecture): which logic lives in your app and which in the library.
- [Data model](data-model): every data file and field, especially the `true | false | 'unknown'` tri-state fields.
- [Gopher Way-first hybrid routing](hybrid-routing): planning stages and preferences.
