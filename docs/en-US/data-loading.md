---
title: Data loading and caching
description: Using bundledRouteDataSources, loadRouteData and loadRouteGraph; caching, cancelling, self-hosting and handling failures.
sources:
  - src/lib/routing/loader.ts
  - src/lib/routing/fetch.ts
  - src/lib/routing-core.ts
  - src/lib/routing/parse.ts
  - src/lib/routing/validate.ts
  - src/lib/routing/graph.ts
---

# Data loading and caching

## The loading flow {#flow}

```mermaid
flowchart LR
  A[bundledRouteDataSources<br/>URLs of 9 files] --> B[loadRouteData<br/>parallel fetch + parseRouteData]
  B --> C[RouteData]
  C --> D[buildRouteGraph<br/>indexes and adjacency list]
  D --> E[RouteGraph]
  B -.-> F[loadRouteGraph = loadRouteData + buildRouteGraph]
  F --> E
  E --> G[planHybridRoute / search / matching]
```

Usually you only call `loadRouteGraph()`. Use `loadRouteData()` and `parseRouteData()` only when you need the raw data (for example to run `validateRouteData`) or already have the JSON from somewhere else.

## Recommended: load once per page session {#cache}

Every call to `loadRouteGraph()` downloads and parses all the files again and builds indexes for 30,758 nodes and 45,265 edges. **Do not call it for each plan.** Cache the returned Promise in a module:

```ts
import { loadRouteGraph, type RouteGraph } from 'umn-campus-map/routing';

let cached: Promise<RouteGraph> | null = null;

export function getRouteGraph(): Promise<RouteGraph> {
	cached ??= loadRouteGraph().catch((error: unknown) => {
		cached = null; // a failed load is not cached; the next call retries
		throw error;
	});
	return cached;
}
```

This site's `src/site/map/route-data.ts` is a fuller version: it supports self-hosted sources and an `AbortSignal`, and wraps failures in `RouteDataError` (`code: 'data-load-error'`).

> [!NOTE]
> When no `graph` is passed, `planHybridRoute()` also loads and caches a graph of its own (a module-level variable). That cache cannot be cleared and cannot be shared with the rest of your app, so always load the graph yourself and pass `graph` explicitly.

## Parallel loading {#parallel}

`loadRouteData()` requests all the files at once with `Promise.all`. If any request fails (a network error or a non-2xx status), the whole call fails with a message like:

```text
Routing data request for https://…/edges.geojson failed with status 404
```

The route data and the Gopher Way layers of `CampusMap` are separate files and can load at the same time:

```ts
import { loadRouteGraph } from 'umn-campus-map/routing';

// Start loading when the route panel opens; the map loads its own display layers.
const graphPromise = loadRouteGraph();
// …render the form and the map meanwhile…
const graph = await graphPromise;
console.log(graph.buildings?.length); // 304
```

## File sizes and Gopher Way-only mode {#size}

| File | Approx. size | Can be left out |
|---|---|---|
| `outdoor-network.json` | 2.8 MB (about 1 MB gzipped) | Yes: without it only pure Gopher Way routes can be planned, and stages 2–4 find no outdoor connections |
| `edges.geojson` | 1.9 MB | No |
| `nodes.geojson` | 0.9 MB | No |
| `access-points.geojson` | 0.6 MB | No |
| `vertical-connectors.geojson` | 0.4 MB | No |
| `route-status.json` | 0.4 MB | No |
| `segment-attributes.json` | 0.2 MB | No |
| `buildings.json` | 0.1 MB | Yes, but `graph.buildings` is then empty: building entrances come from scanning `type: 'entrance'` nodes, local search only has the Gopher Way buildings of the map index, and `building-has-no-entrance` can no longer be told apart from `unknown-building` |
| `manifest.json` | 14 KB | No |

About 7.3 MB in total, uncompressed.

```ts
import { bundledRouteDataSources, loadRouteGraph, type RouteDataSources } from 'umn-campus-map/routing';

const indoorOnly: RouteDataSources = { ...bundledRouteDataSources };
delete indoorOnly.outdoorNetwork;
const graph = await loadRouteGraph({ sources: indoorOnly });
```

## Cancelling a load {#abort}

`LoadRouteDataOptions.signal` is passed to every `fetch`. Abort when a component unmounts or the user closes the panel:

```ts
import { loadRouteGraph } from 'umn-campus-map/routing';

const controller = new AbortController();
const pending = loadRouteGraph({ signal: controller.signal });
controller.abort(); // pending rejects with an AbortError
await pending.catch((error: unknown) => console.log((error as Error).name)); // 'AbortError'
```

> [!WARNING]
> If several components share one cached Promise, do not let one component's `signal` abort the shared load. This site's `getRouteGraph()` clears its cache when a load is aborted, so the next caller starts a new load.

## Self-hosting the data files {#self-hosting}

By default `bundledRouteDataSources` are addresses made with `new URL('../data/routing/…', import.meta.url)`, and Vite copies the files into the build with hashed names. Host them yourself when:

- you want the data on a CDN or in object storage;
- the runtime does not support `import.meta.url` assets (some server runtimes);
- you want to update the data separately from front-end releases.

Copy the nine files from `node_modules/umn-campus-map/dist/data/routing/` unchanged into your static folder and pass `sources`:

```ts
import { loadRouteGraph, type RouteDataSources } from 'umn-campus-map/routing';

const base = 'https://cdn.example.edu/umn-campus-map/0.15.1/routing';
const sources: RouteDataSources = {
	manifest: `${base}/manifest.json`,
	nodes: `${base}/nodes.geojson`,
	edges: `${base}/edges.geojson`,
	accessPoints: `${base}/access-points.geojson`,
	verticalConnectors: `${base}/vertical-connectors.geojson`,
	segmentAttributes: `${base}/segment-attributes.json`,
	routeStatus: `${base}/route-status.json`,
	outdoorNetwork: `${base}/outdoor-network.json`,
	buildings: `${base}/buildings.json`
};

const graph = await loadRouteGraph({ sources });
```

> [!IMPORTANT]
> All nine files must come from the same version (the same `version` and `generatedAt` in `manifest.json`). With mixed versions, edges point at nodes that do not exist and `validateRouteData` reports `edge-node-references` errors. Putting the library version in the folder name (such as `/0.15.1/`) keeps caches from mixing versions.

About the data source: all map data is maintained only in the umn-campus-map repository. Users of the library copy the files of a released version and do not edit them.

### Leaving the UMN data out of the build {#core-entry}

Any import from `umn-campus-map/routing` puts the nine packaged files into the build, even when you pass your own `sources`. When all data comes from your own server, or you use a data set for another campus, import from `umn-campus-map/routing/core` instead: the export names are the same, but `sources` is required and the build has none of the UMN files. See [API reference: Two entries](api#entries).

```ts
import { loadRouteGraph, type RouteDataSources } from 'umn-campus-map/routing/core';

declare const sources: RouteDataSources;
const graph = await loadRouteGraph({ sources });
```

## Validating the data {#validate}

`validateRouteData(data)` checks the integrity of a `RouteData` (`RouteGraph` extends `RouteData`, so a graph works too). Run it in CI or in a self-hosting upload script; there is no need to run it in users' browsers.

```ts
import { loadRouteData, validateRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
const report = validateRouteData(data);
console.log(report.ok, report.errors.length, report.warnings.length); // true 0 8
for (const warning of report.warnings) console.log(warning.check, warning.message, warning.id);
// needs-manual-review placeholder node transition:44.976934,-93.235020 …
```

The 0.15.1 bundled data gives `ok: true`, 0 errors and 8 `needs-manual-review` warnings (the 8 `transition:*` placeholder nodes).

`ValidateOptions.knownSegmentIds` accepts the IDs of every line feature in the display data (`routes:<featureId>`, `differentLevel:<featureId>`), to check that the route data and the display data match.

## Other low-level functions {#low-level}

| Function | When to use it |
|---|---|
| `parseRouteData(raw)` | You already have the JSON of the nine files (for example from an IndexedDB cache) and do not want to fetch again. The argument is `RawRouteData`: the same keys as `RouteDataSources`, with parsed JSON as values. |
| `buildRouteGraph(data)` | Indexes a `RouteData`. Use it to rebuild the graph after changing edges, for example after filtering them yourself. |
| `parseOutdoorNetwork(value)` | Parses `outdoor-network.json` alone and returns `{ nodes, edges }`. `parseRouteData` already calls it. |
| `decodePolyline(encoded, precision = 6)` | Decodes the polyline6 geometry of outdoor edges into `[lng, lat][]`. |
| `TWIN_CITIES_BOUNDS` | `{ south: 44.95, west: -93.27, north: 45.0, east: -93.15 }`, used to check coordinates; also handy for deciding whether the device is inside the covered area. |

## Handling failures {#failures}

| Situation | What happens | The app should |
|---|---|---|
| Network error / offline | `fetch` throws a `TypeError` | Show "data could not be loaded, retry"; do not cache the failure |
| File 404 / 500 | `Error('Routing data request for … failed with status 404')` | The same; check the self-hosted paths |
| Invalid JSON | `response.json()` throws a `SyntaxError` | The same; check whether the CDN returned an HTML error page |
| Aborted | `AbortError` | Handle it silently, show no error |
| Parsed data is incomplete | Nothing throws, but planning cannot find nodes | Run `validateRouteData` in CI |

This site turns all of these into `data-load-error`; see [Errors, warnings and limits](errors#categories).

## Loading in Node or on a server {#server}

Node's global `fetch` does not support `file://`. In Node scripts, tests or server code, pass a `fetch` that reads local files; see [Getting started](getting-started#node). A server that plans routes should load the graph once when the process starts and reuse it, not once per request.
