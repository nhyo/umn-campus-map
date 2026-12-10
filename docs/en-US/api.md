---
title: API reference
description: Every public export of the map library: purpose, import, parameters, return value, example, failures, when to call, wrapping and errors.
sources:
  - src/lib/routing.ts
  - src/lib/routing-core.ts
  - src/lib/index.ts
  - src/lib/building-info.ts
  - src/lib/gopher-way-data.ts
---

# API reference

This page lists every public runtime export of `umn-campus-map@0.15.1` (type exports are covered on the topic pages). The routing API also has an entry without the bundled data; see [Two entries](#entries). Each API has nine items: purpose, import, parameters, return value, minimal example, how it can fail, when to call it, whether to wrap it, and errors or warnings.

## Index {#index}

- **Data loading**: [`bundledRouteDataSources`](#bundled-route-data-sources), [`loadRouteData`](#load-route-data), [`loadRouteGraph`](#load-route-graph), [`parseRouteData`](#parse-route-data), [`parseOutdoorNetwork`](#parse-outdoor-network), [`decodePolyline`](#decode-polyline), [`validateRouteData`](#validate-route-data), [`TWIN_CITIES_BOUNDS`](#twin-cities-bounds), [`DATA_FORMAT_VERSION`](#data-format-version), [`networkNameOf`](#network-name-of)
- **Graph**: [`buildRouteGraph`](#build-route-graph), [`checkEdge`](#check-edge), [`isOutdoorEdge`](#is-outdoor-edge), [`neighbors`](#neighbors), [`nearestNode`](#nearest-node), [`reachableFrom`](#reachable-from)
- **Planning**: [`planHybridRoute`](#plan-hybrid-route), [`planGopherWayRoute`](#plan-gopher-way-route), [`planRoute`](#plan-route), [`findNearbyGopherWayAccessPoints`](#find-nearby-gopher-way-access-points), [`resolvePreferences`](#resolve-preferences), [`DEFAULT_HYBRID_ROUTE_PREFERENCES`](#default-hybrid-route-preferences), [`createFallbackRoutePlanner`](#create-fallback-route-planner), [`getRouteInstructions`](#get-route-instructions), [`getRouteDirections`](#get-route-directions), [`formatRouteDirection`](#format-route-text), [`validatePlannedRoute`](#validate-planned-route), [`combineRouteLegs`](#combine-route-legs)
- **Endpoints**: [`resolveRouteEndpoint`](#resolve-route-endpoint), [`EndpointError`](#endpoint-error)
- **Outdoor routing providers**: [`createLocalOutdoorRoutingProvider`](#create-local-outdoor-routing-provider), [`createRemoteOutdoorRoutingProvider`](#create-remote-outdoor-routing-provider), [`createFallbackOutdoorRoutingProvider`](#create-fallback-outdoor-routing-provider), [`checkProviderLeg`](#check-provider-leg)
- **Building search**: [`createLocalBuildingSearchProvider`](#create-local-building-search-provider), [`createRemoteBuildingSearchProvider`](#create-remote-building-search-provider), [`createFallbackBuildingSearchProvider`](#create-fallback-building-search-provider), [`searchResultToEndpoint`](#search-result-to-endpoint)
- **Position matching**: [`matchPositionToRoute`](#match-position-to-route), [`findNearestRouteNode`](#find-nearest-route-node), [`createLocalMapMatcherProvider`](#create-local-map-matcher-provider)
- **Route status**: [`getRouteStatus`](#get-route-status), [`getRouteStatusFreshness`](#get-route-status-freshness), [`applyRouteStatuses`](#apply-route-statuses), [`createLocalRouteStatusProvider`](#create-local-route-status-provider), [`createRemoteRouteStatusProvider`](#create-remote-route-status-provider), [`createFallbackRouteStatusProvider`](#create-fallback-route-status-provider)
- **Map component and display data**: [`CampusMap`](#campus-map), [`ROUTE_MODE_COLORS`](#route-mode-colors), [`CAMPUS_MAP_LABELS_ZH_CN`](#labels), [`directionText`](#label-text), [`resolveTheme`](#theme), [`floorLabel`](#floor-label), [`bundledGopherWaySources`](#bundled-gopher-way-sources), [`getBuildingInfo`](#building-info)

## Two entries {#entries}

The routing API has two entries with the same export names:

| Entry | Bundled UMN data | For |
|---|---|---|
| `umn-campus-map/routing` | Yes: loads the nine packaged files when you give no data | Sites that use the UMN campus data as it is |
| `umn-campus-map/routing/core` | No: no `bundledRouteDataSources`, and no reference to any data file | Users with their own data set, or who do not want the UMN data in their site |

Importing anything from `umn-campus-map/routing` (even just `DATA_FORMAT_VERSION`) makes Vite and other bundlers copy these nine files (about 7 MB) into the build, whether the code uses them or not. Nothing that `umn-campus-map/routing/core` imports refers to them.

In `umn-campus-map/routing/core`, the parameters that used to fall back to the bundled data are required:

| API | Required in `routing/core` | When missing |
|---|---|---|
| `planHybridRoute` | `input.graph` (there is no `loadOptions`) | Rejects with a `TypeError` |
| `createFallbackRoutePlanner` | `options.graph` or `options.loadGraph` (`() => Promise<RouteGraph>`, called once, on the first plan; there is no `loadOptions`) | Throws a `TypeError` at once |
| `loadRouteData` / `loadRouteGraph` | `options.sources` | Rejects with a `TypeError` |

Every other export is the same function in both entries and behaves the same.

```ts
import { loadRouteGraph, planHybridRoute, type RouteDataSources } from 'umn-campus-map/routing/core';

declare const sources: RouteDataSources;
const graph = await loadRouteGraph({ sources });
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
console.log(route.status);
```

## Data loading {#data}

### bundledRouteDataSources {#bundled-route-data-sources}

| | |
|---|---|
| Purpose | URLs of the 9 bundled routing data files (`new URL(…, import.meta.url)`) |
| Import | `import { bundledRouteDataSources } from 'umn-campus-map/routing';` |
| Signature | `const bundledRouteDataSources: RouteDataSources` |
| Parameters | None (constant) |
| Returns | `RouteDataSources` |
| Failures | Never fails; the URLs do not work if the bundler does not handle `import.meta.url` assets |
| When to call | When building custom sources from it (for example without `outdoorNetwork`) |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { bundledRouteDataSources } from 'umn-campus-map/routing';

console.log(Object.keys(bundledRouteDataSources).length); // 9
```

### loadRouteData {#load-route-data}

| | |
|---|---|
| Purpose | Fetches and parses the data files in parallel without building the graph |
| Import | `import { loadRouteData } from 'umn-campus-map/routing';` |
| Signature | `loadRouteData(options?: LoadRouteDataOptions): Promise<RouteData>` |
| Parameters | `options.sources?` (required in `routing/core`), `options.fetch?`, `options.signal?` |
| Returns | `Promise<RouteData>` |
| Failures | Rejects on any network error, non-2xx response or bad JSON; `AbortError` when aborted |
| When to call | When only the raw data is needed (validation, statistics) |
| Wrap it? | Usually not |
| Errors / warnings | `Routing data request for <url> failed with status <n>` |

```ts
import { loadRouteData, validateRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
console.log(validateRouteData(data).ok); // true
```

### loadRouteGraph {#load-route-graph}

| | |
|---|---|
| Purpose | `loadRouteData` + `buildRouteGraph`: the graph used for planning |
| Import | `import { loadRouteGraph } from 'umn-campus-map/routing';` |
| Signature | `loadRouteGraph(options?: LoadRouteDataOptions): Promise<RouteGraph>` |
| Parameters | Same as `loadRouteData` |
| Returns | `Promise<RouteGraph>` |
| Failures | Same as `loadRouteData` |
| When to call | When the user first opens the route feature, **once per page session** |
| Wrap it? | **Yes**: cache the promise, drop it on failure (see the data loading page) |
| Errors / warnings | Same as `loadRouteData` |

```ts
import { loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
console.log(graph.nodes.length, graph.edges.length); // 30758 45265
```

### parseRouteData {#parse-route-data}

| | |
|---|---|
| Purpose | Turns already-read JSON into `RouteData` (decodes the outdoor network, …) |
| Import | `import { parseRouteData } from 'umn-campus-map/routing';` |
| Signature | `parseRouteData(raw: RawRouteData): RouteData` |
| Parameters | `raw`: keys as in `RouteDataSources`, values are JSON |
| Returns | `RouteData` |
| Failures | Throws (`TypeError`, …) on badly malformed input |
| When to call | When the data comes from IndexedDB or your own cache |
| Wrap it? | No |
| Errors / warnings | No dedicated errors |

```ts
import { buildRouteGraph, parseRouteData, type RawRouteData } from 'umn-campus-map/routing';

declare const raw: RawRouteData; // the 9 files as parsed JSON
const graph = buildRouteGraph(parseRouteData(raw));
console.log(graph.manifest.version);
```

### parseOutdoorNetwork {#parse-outdoor-network}

| | |
|---|---|
| Purpose | Parses only `outdoor-network.json` |
| Import | `import { parseOutdoorNetwork } from 'umn-campus-map/routing';` |
| Signature | `parseOutdoorNetwork(value: unknown): { nodes: RouteNode[]; edges: RouteEdge[] }` |
| Parameters | `value`: that file's JSON |
| Returns | `{ nodes, edges }` (`osm:*` nodes, `edge:osm:*` edges) |
| Failures | Throws on an unexpected format |
| When to call | To analyse the outdoor network alone; `parseRouteData` already calls it |
| Wrap it? | No |
| Errors / warnings | Format errors |

```ts
import { parseOutdoorNetwork } from 'umn-campus-map/routing';

declare const json: unknown; // outdoor-network.json
const { nodes, edges } = parseOutdoorNetwork(json);
console.log(nodes.length, edges.length);
```

### decodePolyline {#decode-polyline}

| | |
|---|---|
| Purpose | Decodes Google's polyline format (precision 6 by default) |
| Import | `import { decodePolyline } from 'umn-campus-map/routing';` |
| Signature | `decodePolyline(encoded: string, precision?: number): Position[]` |
| Parameters | `encoded`, `precision = 6` |
| Returns | `[lng, lat][]` |
| Failures | Garbage in, garbage out (no validation) |
| When to call | When reading `polyline6` from `outdoor-network.json` yourself |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { decodePolyline } from 'umn-campus-map/routing';

console.log(decodePolyline('_p~iF~ps|U_ulLnnqC', 5)); // [[-120.2, 38.5], [-120.95, 40.7]]
```

### validateRouteData {#validate-route-data}

| | |
|---|---|
| Purpose | Integrity checks: format version, unique ids, references, floor transitions, provenance, time format, coordinates, …; the rules are in the [data format specification](data-spec#rules) |
| Import | `import { validateRouteData } from 'umn-campus-map/routing';` |
| Signature | `validateRouteData(data: RouteData, options?: ValidateOptions): ValidationReport` |
| Parameters | `data`, `options.knownSegmentIds?`, `options.bounds?` (coordinate box, default `TWIN_CITIES_BOUNDS`), `options.maxSchematicLinkMeters?` (default 40), `options.maxSyntheticLinkMeters?` (default 200) |
| Returns | `ValidationReport`: `ok`, `errors`, `warnings`, `checked` |
| Failures | Does not throw; problems are in `errors` |
| When to call | In CI, before uploading self-hosted data |
| Wrap it? | No |
| Errors / warnings | 0.15.1: 8 `needs-manual-review` warnings; without `bounds`, an out-of-bounds `coordinates` error ends with a hint to pass `bounds` |

```ts
import { loadRouteData, validateRouteData } from 'umn-campus-map/routing';

const report = validateRouteData(await loadRouteData());
console.log(report.ok, report.errors.length, report.warnings.length); // true 0 8
```

### TWIN_CITIES_BOUNDS {#twin-cities-bounds}

| | |
|---|---|
| Purpose | Coverage box (used to validate coordinates) |
| Import | `import { TWIN_CITIES_BOUNDS } from 'umn-campus-map/routing';` |
| Signature | `const TWIN_CITIES_BOUNDS: { south: 44.95; west: -93.27; north: 45.0; east: -93.15 }` |
| Parameters | None (constant) |
| Returns | `{ south, west, north, east }` |
| Failures | — |
| When to call | To check that a device position is near campus; also the default coordinate box of `validateRouteData` |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { TWIN_CITIES_BOUNDS as b } from 'umn-campus-map/routing';

const inside = (lat: number, lng: number) => lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;
console.log(inside(44.9745, -93.2327)); // true
```

### DATA_FORMAT_VERSION {#data-format-version}

| | |
|---|---|
| Purpose | The data format version this library writes; see the [data format specification](data-spec#version). It also reads 1.x |
| Import | `import { DATA_FORMAT_VERSION } from 'umn-campus-map/routing';` |
| Signature | `const DATA_FORMAT_VERSION: string` (`'2.0.0'`) |
| Parameters | None (constant) |
| Returns | `string` |
| Failures | — |
| When to call | Write it into `manifest.version` when generating data; compare the major version before reading someone else's data |
| Wrap it? | No |
| Errors / warnings | `validateRouteData` reports a `format-version` error for a major version other than 1 or 2, and a warning for a newer 2.x minor one |

```ts
import { DATA_FORMAT_VERSION, loadRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
console.log(DATA_FORMAT_VERSION, data.manifest.version); // 2.0.0 2.0.0
```

### networkNameOf / convertRouteDataFiles / DEFAULT_NETWORK_NAME {#network-name-of}

| | |
|---|---|
| Purpose | The name of a data set's network; converts between the names of format 2.x and the library's in-memory names, see [migrating from 1.x](data-spec#migrate) |
| Import | `import { convertRouteDataFiles, DEFAULT_NETWORK_NAME, networkNameOf } from 'umn-campus-map/routing';` |
| Signature | `networkNameOf(data: { manifest?: unknown } \| null \| undefined): string; convertRouteDataFiles<T extends RawRouteData>(raw: T, direction: 'read' \| 'write'): T; const DEFAULT_NETWORK_NAME: string` (`'Gopher Way'`) |
| Parameters | `data`: a `RouteData`, `RouteGraph` or the raw files; `raw`: all the routing files; `direction`: `'read'` turns 2.x names into the in-memory names, `'write'` the other way |
| Returns | `networkNameOf`: `manifest.network.name`, or `DEFAULT_NETWORK_NAME` without one; `convertRouteDataFiles`: a converted copy, leaving its input unchanged |
| Failures | Does not throw; unknown fields are kept as they are |
| When to call | To show the network name with your own route text; in a script that writes data, `'write'` before writing. `parseRouteData` already applies `'read'` to 2.x data |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { convertRouteDataFiles, loadRouteData, networkNameOf, type RawRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
console.log(networkNameOf(data)); // Gopher Way

// Rename 1.x files (in-memory names) to the 2.x names before writing them.
declare const legacy: RawRouteData;
const files = convertRouteDataFiles(legacy, 'write');
console.log(files.manifest === legacy.manifest);
```

## Graph {#graph}

### buildRouteGraph {#build-route-graph}

| | |
|---|---|
| Purpose | Indexes `RouteData` and builds the adjacency list |
| Import | `import { buildRouteGraph } from 'umn-campus-map/routing';` |
| Signature | `buildRouteGraph(data: RouteData): RouteGraph` |
| Parameters | `data` |
| Returns | `RouteGraph` |
| Failures | Does not throw; edges with dangling references are skipped |
| When to call | After changing edges or nodes |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { buildRouteGraph, loadRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
const graph = buildRouteGraph({ ...data, edges: data.edges.filter((e) => e.mode !== 'elevator') });
console.log(graph.adjacency.size);
```

### checkEdge {#check-edge}

| | |
|---|---|
| Purpose | Whether an edge is usable under preferences, and why |
| Import | `import { checkEdge } from 'umn-campus-map/routing';` |
| Signature | `checkEdge(edge: RouteEdge, preferences?: RoutePreferences): EdgeCheck` |
| Parameters | `edge`, `preferences` (low-level `RoutePreferences`) |
| Returns | `{ usable, reasons }` |
| Failures | Does not throw |
| When to call | To explain why a segment was avoided; debugging |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { checkEdge, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const edge = graph.edges[0];
console.log(checkEdge(edge, { accessibleOnly: true, allowUnknownAccessibility: false }));
```

### isOutdoorEdge {#is-outdoor-edge}

| | |
|---|---|
| Purpose | `mode` is `outdoor` or `outdoor-connection` |
| Import | `import { isOutdoorEdge } from 'umn-campus-map/routing';` |
| Signature | `isOutdoorEdge(edge: RouteEdge): boolean` |
| Parameters | `edge` |
| Returns | `boolean` |
| Failures | — |
| When to call | Statistics, classification |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { isOutdoorEdge, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(graph.edges.filter(isOutdoorEdge).length);
```

### neighbors {#neighbors}

| | |
|---|---|
| Purpose | Usable steps out of a node under preferences |
| Import | `import { neighbors } from 'umn-campus-map/routing';` |
| Signature | `neighbors(graph: RouteGraph, nodeId: string, preferences?: RoutePreferences): RouteStep[]` |
| Parameters | `graph`, `nodeId`, `preferences?` |
| Returns | `RouteStep[]` |
| Failures | `[]` for an unknown node |
| When to call | Custom searches, debugging |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { neighbors, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(neighbors(graph, 'entrance:official:288').map((s) => s.to));
```

### nearestNode {#nearest-node}

| | |
|---|---|
| Purpose | Nearest node (optionally filtered) |
| Import | `import { nearestNode } from 'umn-campus-map/routing';` |
| Signature | `nearestNode(graph, lat, lng, filter?): { node: RouteNode; distanceMeters: number } \| null` |
| Parameters | `graph`, `lat`, `lng`, `filter?` (default: nodes with edges) |
| Returns | `{ node, distanceMeters } \| null` |
| Failures | `null` when nothing matches; **no distance limit** |
| When to call | Map clicks, nearest entrance |
| Wrap it? | Add a distance limit |
| Errors / warnings | None |

```ts
import { nearestNode, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const hit = nearestNode(graph, 44.9745, -93.2327, (n) => n.type === 'entrance');
console.log(hit?.node.id, hit?.distanceMeters);
```

### reachableFrom {#reachable-from}

| | |
|---|---|
| Purpose | All nodes reachable from a node (breadth-first) |
| Import | `import { reachableFrom } from 'umn-campus-map/routing';` |
| Signature | `reachableFrom(graph: RouteGraph, start: string, preferences?: RoutePreferences): Set<string>` |
| Parameters | `graph`, `start`, `preferences?` |
| Returns | `Set<string>` (includes `start`) |
| Failures | Does not throw |
| When to call | Reachability analysis, data checks |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { reachableFrom, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(reachableFrom(graph, 'entrance:official:288', { accessibleOnly: true }).size);
```

## Planning {#planning}

### planHybridRoute {#plan-hybrid-route}

| | |
|---|---|
| Purpose | Four-stage, Gopher Way-first planning |
| Import | `import { planHybridRoute } from 'umn-campus-map/routing';` |
| Signature | `planHybridRoute(input: PlanHybridRouteInput): Promise<PlannedRoute>` |
| Parameters | `graph` (required in `routing/core`), `origin`, `destination`, `waypoints?`, `preferences?`, `allowOutdoorConnector?`, `allowFullExternalFallback?`, `providers?`, `maxCandidateAccessPoints?`, `maxCandidatePairs?`, `buildingName?`, `loadOptions?` (not in `routing/core`), `maxSnapMeters?` |
| Returns | `Promise<PlannedRoute>` |
| Failures | Routing problems are not thrown: `status` is `invalid-input` / `no-route` / `provider-error`; rejects only when it loads the graph itself and that fails; in `routing/core`, rejects with a `TypeError` without `graph` |
| When to call | On every route request |
| Wrap it? | **Yes** (one error taxonomy, validation) |
| Errors / warnings | `error.code`: `EndpointError` codes, `no-route`, `provider-error`; warnings on the route results page |

```ts
import { planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' }, allowFullExternalFallback: false });
console.log(route.status, route.routeStrategy); // success gopher-way-with-outdoor-connector
```

### planGopherWayRoute {#plan-gopher-way-route}

| | |
|---|---|
| Purpose | Stage 1 only (Gopher Way only), synchronous |
| Import | `import { planGopherWayRoute } from 'umn-campus-map/routing';` |
| Signature | `planGopherWayRoute(graph, origin, destination, preferences?, options?): PlannedRoute` |
| Parameters | `graph`, `origin`, `destination`, `preferences?`, `options.buildingName?` |
| Returns | `PlannedRoute` |
| Failures | `invalid-input` (message without the `origin: ` prefix) or `no-route` |
| When to call | "Can I get there indoors only?" |
| Wrap it? | Optional |
| Errors / warnings | As above |

```ts
import { planGopherWayRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const route = planGopherWayRoute(graph, { buildingId: '01-165' }, { buildingId: '01-152' });
console.log(route.routeStrategy, Math.round(route.distanceMeters)); // gopher-way-only 434
```

### planRoute {#plan-route}

| | |
|---|---|
| Purpose | Earlier single-pass shortest path (no Gopher Way priority, no outdoor limit) |
| Import | `import { planRoute } from 'umn-campus-map/routing';` |
| Signature | `planRoute(graph, origin: RouteEndpoint, destination: RouteEndpoint, preferences?: PlanRouteOptions): RouteResult` |
| Parameters | `graph`, `origin`, `destination`, `PlanRouteOptions` |
| Returns | `RouteFound \| RouteNotFound` |
| Failures | `reason`: `origin-not-found` / `destination-not-found` / `no-path`, with `relaxations` |
| When to call | Analysis, debugging; **not for routes shown to users** |
| Wrap it? | No |
| Errors / warnings | As above |

```ts
import { planRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const result = planRoute(graph, { buildingId: '01-165' }, { buildingId: '01-152' });
console.log(result.found ? result.totalLengthMeters : result.reason);
```

### findNearbyGopherWayAccessPoints {#find-nearby-gopher-way-access-points}

| | |
|---|---|
| Purpose | Usable Gopher Way entrances near an endpoint, ranked by walking distance |
| Import | `import { findNearbyGopherWayAccessPoints } from 'umn-campus-map/routing';` |
| Signature | `findNearbyGopherWayAccessPoints(graph, endpoint, options?): GopherWayAccessCandidate[]` |
| Parameters | `graph`, `endpoint`, `options.limit?`, `options.maxDistanceMeters?` (default 350), `options.preferences?` |
| Returns | `GopherWayAccessCandidate[]` |
| Failures | **Throws** `EndpointError` for an invalid endpoint |
| When to call | To show "nearest Gopher Way entrance" |
| Wrap it? | Wrap in try/catch |
| Errors / warnings | `EndpointError` |

```ts
import { findNearbyGopherWayAccessPoints, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const nearby = findNearbyGopherWayAccessPoints(graph, { buildingId: '01-050' }, { limit: 3 });
console.log(nearby[0]?.buildingName, nearby[0]?.walkingDistanceMeters); // University Avenue Ramp 170.5
```

### resolvePreferences {#resolve-preferences}

| | |
|---|---|
| Purpose | Defaults + request preferences + shortcut fields → full preferences |
| Import | `import { resolvePreferences } from 'umn-campus-map/routing';` |
| Signature | `resolvePreferences(request: HybridRouteRequest): HybridRoutePreferences` |
| Parameters | `request` |
| Returns | `HybridRoutePreferences` |
| Failures | Does not throw |
| When to call | To show the preferences in effect; `maxOutdoorDistanceMeters` for validation |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { resolvePreferences } from 'umn-campus-map/routing';

const p = resolvePreferences({ origin: '', destination: '', preferences: { preferShortestDistance: true } });
console.log(p.preferShortestTime); // false
```

### DEFAULT_HYBRID_ROUTE_PREFERENCES {#default-hybrid-route-preferences}

| | |
|---|---|
| Purpose | Default preferences (frozen) |
| Import | `import { DEFAULT_HYBRID_ROUTE_PREFERENCES } from 'umn-campus-map/routing';` |
| Signature | `const DEFAULT_HYBRID_ROUTE_PREFERENCES: Readonly<HybridRoutePreferences>` |
| Parameters | None (constant) |
| Returns | `Readonly<HybridRoutePreferences>` |
| Failures | Writing to it throws in strict mode |
| When to call | Initial form values, "reset to defaults" |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { DEFAULT_HYBRID_ROUTE_PREFERENCES } from 'umn-campus-map/routing';

console.log(DEFAULT_HYBRID_ROUTE_PREFERENCES.maxOutdoorDistanceMeters); // 350
```

### createFallbackRoutePlanner {#create-fallback-route-planner}

| | |
|---|---|
| Purpose | A planner with `graph` / `providers` / default preferences set once |
| Import | `import { createFallbackRoutePlanner } from 'umn-campus-map/routing';` |
| Signature | `createFallbackRoutePlanner(options?: FallbackRoutePlannerOptions): { graph(): Promise<RouteGraph>; plan(request): Promise<PlannedRoute> }` |
| Parameters | `graph?`, `loadOptions?`, `providers?`, `preferences?`, `buildingName?`; `routing/core` needs `graph` or `loadGraph` and has no `loadOptions` |
| Returns | `{ graph, plan }` |
| Failures | As `planHybridRoute`; a failed graph load stays cached, so later calls fail too |
| When to call | Server side or one global store |
| Wrap it? | Can replace your own wrapper |
| Errors / warnings | As `planHybridRoute` |

```ts
import { createFallbackRoutePlanner } from 'umn-campus-map/routing';

const planner = createFallbackRoutePlanner({ preferences: { requireAccessible: true } });
const route = await planner.plan({ origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
console.log(route.status);
```

### getRouteInstructions {#get-route-instructions}

| | |
|---|---|
| Purpose | English instructions of every leg |
| Import | `import { getRouteInstructions } from 'umn-campus-map/routing';` |
| Signature | `getRouteInstructions(route: PlannedRoute, networkName?: string): string[]` |
| Parameters | `route`; `networkName`: the network name in the first line of a `full-external-fallback` route, default `'Gopher Way'`; pass `networkNameOf(graph)` for your data |
| Returns | `string[]`; `[error.message]` for a failed route |
| Failures | Does not throw |
| When to call | English UI, logs |
| Wrap it? | Use [getRouteDirections](#get-route-directions) for other languages |
| Errors / warnings | None |

```ts
import { getRouteInstructions, type PlannedRoute } from 'umn-campus-map/routing';

declare const route: PlannedRoute;
for (const line of getRouteInstructions(route)) console.log(line);
```

### getRouteDirections {#get-route-directions}

| | |
|---|---|
| Purpose | The step data (`RouteDirection`) of every leg, in the order of `getRouteInstructions`, for writing the text in any language |
| Import | `import { getRouteDirections } from 'umn-campus-map/routing';` |
| Signature | `getRouteDirections(route: PlannedRoute, networkName?: string): RouteDirection[]` |
| Parameters | As `getRouteInstructions` |
| Returns | `RouteDirection[]`; a `full-external-fallback` route starts with `not-using-network`; `[]` for a failed route (see `reasonDetails` and `error.params`) |
| Failures | Does not throw; a leg without `directions` (made by your own provider) gives its `instructions` as `provider-text` |
| When to call | A UI in another language |
| Wrap it? | Write your own text per `kind`, or use `CampusMapLabels.directions` (see [directionText](#label-text)) |
| Errors / warnings | None |

```ts
import { formatRouteDirection, getRouteDirections, type PlannedRoute } from 'umn-campus-map/routing';

declare const route: PlannedRoute;
for (const step of getRouteDirections(route)) {
	if (step.kind === 'take-elevator') console.log('elevator', step.buildingName, step.fromFloor, step.toFloor);
	else console.log(formatRouteDirection(step));
}
```

### formatRouteDirection / formatRouteWarning / formatRouteFailureReason / formatRouteError {#format-route-text}

| | |
|---|---|
| Purpose | The English text made from the data. The planners write their `instructions`, `message`, `reasons` and `error.message` with them |
| Import | `import { formatRouteDirection, formatRouteWarning, formatRouteFailureReason, formatRouteError } from 'umn-campus-map/routing';` |
| Signature | `formatRouteDirection(d: RouteDirection): string`; `formatRouteWarning(w: Pick<RouteWarning, 'code' \| 'params' \| 'providerId'>): string`; `formatRouteFailureReason(r: RouteFailureReason): string`; `formatRouteError(code: RouteErrorCode \| string, params?: RouteErrorParams): string` |
| Parameters | See [Route results](route-results#directions) |
| Returns | English text; `formatRouteError` starts with `origin: ` and so on when `params.endpoint` is set |
| Failures | Does not throw; an unknown warning or error code gives the code itself (or the error's `params.detail`) |
| When to call | English UI; a fallback when another language lacks a text |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { formatRouteDirection, formatRouteError, formatRouteWarning } from 'umn-campus-map/routing';

console.log(formatRouteDirection({ kind: 'take-elevator', buildingName: 'Keller Hall', fromFloor: '04', toFloor: '02' }));
// Take the elevator in Keller Hall from floor 04 to floor 02.
console.log(formatRouteWarning({ code: 'snap-distance', params: { endpoint: 'origin', distanceMeters: 20.9 } }));
// The origin point is 21 m from the nearest outdoor way or entrance; that part is not routed.
console.log(formatRouteError('unknown-building', { endpoint: 'origin', buildingId: '99-999' }));
// origin: No building 99-999 in the routing data.
```

### validatePlannedRoute {#validate-planned-route}

| | |
|---|---|
| Purpose | Checks a result against the graph: no made-up outdoor lines, … |
| Import | `import { validatePlannedRoute } from 'umn-campus-map/routing';` |
| Signature | `validatePlannedRoute(graph, route, options?: { maxOutdoorDistanceMeters?: number }): ValidationReport` |
| Parameters | `graph`, `route`, `maxOutdoorDistanceMeters?` |
| Returns | `ValidationReport` (`warnings` always empty) |
| Failures | Does not throw |
| When to call | Development, tests; optionally logged in production |
| Wrap it? | Put it in your planning wrapper |
| Errors / warnings | `check`: `edge-references`, `legs`, `status`, `accessibility`, `outdoor`, `strategy`, `node-references` |

```ts
import { validatePlannedRoute, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
declare const route: PlannedRoute;
console.log(validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: 350 }).ok);
```

### combineRouteLegs {#combine-route-legs}

| | |
|---|---|
| Purpose | Combines legs into one `PlannedRoute` (geometry, summary, transitions, warnings) |
| Import | `import { combineRouteLegs } from 'umn-campus-map/routing';` |
| Signature | `combineRouteLegs(legs: PlannedRouteLeg[], options: CombineOptions): PlannedRoute` |
| Parameters | `legs`, `origin`, `destination`, `routeStrategy?`, `warnings?`, `stages?`, `graph?` |
| Returns | `PlannedRoute` (`status: success`) |
| Failures | Does not check that legs join |
| When to call | Rarely; when stitching routes yourself |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { combineRouteLegs, type PlannedRoute } from 'umn-campus-map/routing';

declare const a: PlannedRoute;
declare const b: PlannedRoute;
const joined = combineRouteLegs([...a.legs, ...b.legs], { origin: a.origin, destination: b.destination });
console.log(joined.distanceMeters);
```

## Endpoints {#endpoints}

### resolveRouteEndpoint {#resolve-route-endpoint}

| | |
|---|---|
| Purpose | Resolves an endpoint to graph nodes |
| Import | `import { resolveRouteEndpoint } from 'umn-campus-map/routing';` |
| Signature | `resolveRouteEndpoint(graph, endpoint: HybridRouteEndpoint \| string, options?: ResolveOptions): ResolvedRouteEndpoint` |
| Parameters | `graph`, `endpoint`, `options.maxSnapMeters?` (75) |
| Returns | `ResolvedRouteEndpoint` |
| Failures | **Throws** `EndpointError` |
| When to call | Pre-checking before planning |
| Wrap it? | **Yes** (into a non-throwing result) |
| Errors / warnings | 8 `EndpointError.code` values |

```ts
import { resolveRouteEndpoint, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(resolveRouteEndpoint(graph, { buildingId: '01-050' }).nodeIds.length); // 4
```

### EndpointError {#endpoint-error}

| | |
|---|---|
| Purpose | Error for an endpoint that cannot be resolved |
| Import | `import { EndpointError } from 'umn-campus-map/routing';` |
| Signature | `class EndpointError extends Error { readonly code: EndpointErrorCode; readonly params: RouteErrorParams }` |
| Parameters | — |
| Returns | — |
| Failures | `name` is `'Error'`; `params` holds the values in the message (building, floor, coordinates and so on) for writing it in another language; see [formatRouteError](#format-route-text) |
| When to call | Check with `instanceof` in `catch` |
| Wrap it? | — |
| Errors / warnings | `unknown-node`, `unknown-access-point`, `access-point-not-in-graph`, `unknown-building`, `floor-not-in-network`, `building-has-no-entrance`, `point-off-network`, `empty-endpoint` |

```ts
import { EndpointError, resolveRouteEndpoint, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
try {
	resolveRouteEndpoint(graph, { buildingId: 'nope' });
} catch (error) {
	if (error instanceof EndpointError) console.log(error.code); // unknown-building
}
```

## Outdoor routing providers {#outdoor}

### createLocalOutdoorRoutingProvider {#create-local-outdoor-routing-provider}

| | |
|---|---|
| Purpose | Outdoor walks on the bundled OSM network |
| Import | `import { createLocalOutdoorRoutingProvider } from 'umn-campus-map/routing';` |
| Signature | `createLocalOutdoorRoutingProvider(graph, options?: { maxSnapMeters?: number; preferences?: Partial<HybridRoutePreferences> }): OutdoorRoutingProvider` |
| Parameters | `graph`, `maxSnapMeters?` (60), `preferences?` |
| Returns | `OutdoorRoutingProvider` (`id: local-osm`) |
| Failures | `plan` rejects: profile not walking, no way within 60 m, network not connected |
| When to call | When building a fallback chain; stage 4 already appends it |
| Wrap it? | No |
| Errors / warnings | `local-osm: …`; `snap-distance` warning |

```ts
import { createLocalOutdoorRoutingProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const local = createLocalOutdoorRoutingProvider(graph);
const leg = await local.plan({ origin: { lat: 44.9745, lng: -93.2327 }, destination: { lat: 44.9777, lng: -93.2346 } });
console.log(local.id, Math.round(leg.distanceMeters)); // local-osm …
```

### createRemoteOutdoorRoutingProvider {#create-remote-outdoor-routing-provider}

| | |
|---|---|
| Purpose | Any routing service (through your backend) |
| Import | `import { createRemoteOutdoorRoutingProvider } from 'umn-campus-map/routing';` |
| Signature | `createRemoteOutdoorRoutingProvider(options: RemoteProviderOptions<OutdoorRoutingRequest, RemoteOutdoorRoute>): OutdoorRoutingProvider` |
| Parameters | `providerId`, `endpoint`, `requestMapper?`, `responseMapper`, `fetcher?` |
| Returns | `OutdoorRoutingProvider` |
| Failures | Non-2xx, mapper errors, rejected by `checkProviderLeg` |
| When to call | When you have a better outdoor routing service |
| Wrap it? | Yes: keys stay on the backend |
| Errors / warnings | `<id>: HTTP <n>`; `external-provider` warning |

```ts
import { createRemoteOutdoorRoutingProvider, type RemoteOutdoorRoute } from 'umn-campus-map/routing';

const remote = createRemoteOutdoorRoutingProvider({
	providerId: 'campus-routing-api',
	endpoint: '/api/walking-route',
	responseMapper: (json) => json as RemoteOutdoorRoute
});
console.log(remote.id);
```

### createFallbackOutdoorRoutingProvider {#create-fallback-outdoor-routing-provider}

| | |
|---|---|
| Purpose | Tries providers in order; the first success wins |
| Import | `import { createFallbackOutdoorRoutingProvider } from 'umn-campus-map/routing';` |
| Signature | `createFallbackOutdoorRoutingProvider(providers: OutdoorRoutingProvider[]): OutdoorRoutingProvider` |
| Parameters | `providers` |
| Returns | `OutdoorRoutingProvider` (`id` joined with `>`) |
| Failures | Rejects when all fail |
| When to call | Remote first, local as backup |
| Wrap it? | No |
| Errors / warnings | `no outdoor routing provider answered (…)` |

```ts
import { createFallbackOutdoorRoutingProvider, createLocalOutdoorRoutingProvider, type OutdoorRoutingProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
declare const remote: OutdoorRoutingProvider;
console.log(createFallbackOutdoorRoutingProvider([remote, createLocalOutdoorRoutingProvider(graph)]).id);
```

### checkProviderLeg {#check-provider-leg}

| | |
|---|---|
| Purpose | Rejects unusable provider results |
| Import | `import { checkProviderLeg } from 'umn-campus-map/routing';` |
| Signature | `checkProviderLeg(leg: PlannedRouteLeg, providerId: string): void` |
| Parameters | `leg`, `providerId` |
| Returns | `void` |
| Failures | Throws: no geometry, invalid distance, external straight line > 40 m, no `providerId` |
| When to call | When writing your own provider |
| Wrap it? | No |
| Errors / warnings | See the providers page |

```ts
import { checkProviderLeg, type PlannedRouteLeg } from 'umn-campus-map/routing';

declare const leg: PlannedRouteLeg;
try {
	checkProviderLeg(leg, 'my-provider');
} catch (error) {
	console.log((error as Error).message);
}
```

## Building search {#search}

### createLocalBuildingSearchProvider {#create-local-building-search-provider}

| | |
|---|---|
| Purpose | Local exact + fuzzy building search |
| Import | `import { createLocalBuildingSearchProvider } from 'umn-campus-map/routing';` |
| Signature | `createLocalBuildingSearchProvider(index: CampusMapIndex \| null, options?: LocalBuildingSearchOptions): BuildingSearchProvider` |
| Parameters | `index`, `options.graph?`, `options.aliases?`, `options.providerId?` |
| Returns | `BuildingSearchProvider` |
| Failures | Never rejects; an empty query returns `[]` |
| When to call | Search box |
| Wrap it? | Recommended (graph, aliases, remote) |
| Errors / warnings | None |

```ts
import { createLocalBuildingSearchProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const search = createLocalBuildingSearchProvider(null, { graph });
console.log((await search.search({ query: 'keller' }))[0]?.buildingId); // 01-165
```

### createRemoteBuildingSearchProvider {#create-remote-building-search-provider}

| | |
|---|---|
| Purpose | Any search service |
| Import | `import { createRemoteBuildingSearchProvider } from 'umn-campus-map/routing';` |
| Signature | `createRemoteBuildingSearchProvider(options: RemoteProviderOptions<BuildingSearchRequest, BuildingSearchResult[]>): BuildingSearchProvider` |
| Parameters | RemoteProviderOptions |
| Returns | `BuildingSearchProvider` (results have `matchType: external`) |
| Failures | Rejects on HTTP errors or a non-array mapping |
| When to call | When local search finds nothing |
| Wrap it? | Yes: through your backend |
| Errors / warnings | `<id>: responseMapper must return an array` |

```ts
import { createRemoteBuildingSearchProvider, type BuildingSearchResult } from 'umn-campus-map/routing';

const remote = createRemoteBuildingSearchProvider({
	providerId: 'campus-search',
	endpoint: '/api/building-search',
	requestMapper: (request, endpoint) => ({ url: `${endpoint}?q=${encodeURIComponent(request.query)}` }),
	responseMapper: (json) => json as BuildingSearchResult[]
});
console.log(remote.id);
```

### createFallbackBuildingSearchProvider {#create-fallback-building-search-provider}

| | |
|---|---|
| Purpose | Returns the first non-empty answer |
| Import | `import { createFallbackBuildingSearchProvider } from 'umn-campus-map/routing';` |
| Signature | `createFallbackBuildingSearchProvider(providers, onError?): BuildingSearchProvider` |
| Parameters | `providers`, `onError?(providerId, error)` |
| Returns | `BuildingSearchProvider` |
| Failures | **Never rejects**: failing providers are skipped, all failing gives `[]` |
| When to call | Local → remote |
| Wrap it? | Pass `onError` |
| Errors / warnings | None |

```ts
import { createFallbackBuildingSearchProvider, type BuildingSearchProvider } from 'umn-campus-map/routing';

declare const local: BuildingSearchProvider;
declare const remote: BuildingSearchProvider;
const search = createFallbackBuildingSearchProvider([local, remote], (id, error) => console.warn(id, error));
console.log(search.id);
```

### searchResultToEndpoint {#search-result-to-endpoint}

| | |
|---|---|
| Purpose | Search result → endpoint (never the label point) |
| Import | `import { searchResultToEndpoint } from 'umn-campus-map/routing';` |
| Signature | `searchResultToEndpoint(result: BuildingSearchResult): HybridRouteEndpoint` |
| Parameters | `result` |
| Returns | `HybridRouteEndpoint`: `buildingId` (`undefined` with an `accessPointId`), `accessPointId`, `nodeId`, `floor`, `label` |
| Failures | Does not throw |
| When to call | When the user picks a result |
| Wrap it? | Add the floor the user chose |
| Errors / warnings | None |

```ts
import { searchResultToEndpoint, type BuildingSearchResult } from 'umn-campus-map/routing';

declare const result: BuildingSearchResult;
console.log(searchResultToEndpoint(result)); // { buildingId: '01-165', label: 'Keller Hall' }
```

## Position matching {#position}

### matchPositionToRoute {#match-position-to-route}

| | |
|---|---|
| Purpose | Position vs route: nearest edge, distance, floor, confidence, reroute |
| Import | `import { matchPositionToRoute } from 'umn-campus-map/routing';` |
| Signature | `matchPositionToRoute(graph, position: DevicePosition, route: PlannedRoute, options?: { onRouteMeters?: number }): RouteMatch` |
| Parameters | `graph`, `position`, `route`, `onRouteMeters?` (25) |
| Returns | `RouteMatch` |
| Failures | Does not throw; `distanceToRouteMeters: Infinity` without geometry |
| When to call | Each throttled fix |
| Wrap it? | **Yes** (throttle, sustained off-route, cooldown) |
| Errors / warnings | English `notes` |

```ts
import { matchPositionToRoute, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
declare const route: PlannedRoute;
const match = matchPositionToRoute(graph, { lat: 44.9745, lng: -93.2327, accuracyMeters: 8 }, route);
console.log(match.onRoute, match.shouldReroute, match.confidence);
```

### findNearestRouteNode {#find-nearest-route-node}

| | |
|---|---|
| Purpose | Nearest connected node (respecting floor / building) |
| Import | `import { findNearestRouteNode } from 'umn-campus-map/routing';` |
| Signature | `findNearestRouteNode(graph, position: DevicePosition, options?: { maxDistanceMeters?: number }): RouteNode \| null` |
| Parameters | `graph`, `position`, `maxDistanceMeters?` (no limit by default) |
| Returns | `RouteNode \| null` |
| Failures | Does not throw |
| When to call | "Where am I" without a route |
| Wrap it? | Pass a distance limit |
| Errors / warnings | None |

```ts
import { findNearestRouteNode, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(findNearestRouteNode(graph, { lat: 44.9745, lng: -93.2327 }, { maxDistanceMeters: 50 })?.id); // osm:1702073762
```

### createLocalMapMatcherProvider {#create-local-map-matcher-provider}

| | |
|---|---|
| Purpose | Matching wrapped as a provider |
| Import | `import { createLocalMapMatcherProvider } from 'umn-campus-map/routing';` |
| Signature | `createLocalMapMatcherProvider(graph, currentRoute: () => PlannedRoute \| null): MapMatcherProvider` |
| Parameters | `graph`, `currentRoute()` |
| Returns | `MapMatcherProvider` (`id: local`, with `matchTrace`) |
| Failures | Never rejects |
| When to call | When you want the provider interface |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { createLocalMapMatcherProvider, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
let current: PlannedRoute | null = null;
const matcher = createLocalMapMatcherProvider(graph, () => current);
console.log((await matcher.match({ lat: 44.9745, lng: -93.2327 })).notes); // ['No route to match against.']
```

## Route status {#status}

### getRouteStatus {#get-route-status}

| | |
|---|---|
| Purpose | Status of a segment / connector / access point |
| Import | `import { getRouteStatus } from 'umn-campus-map/routing';` |
| Signature | `getRouteStatus(graph: RouteGraph, targetId: string): RouteStatus \| undefined` |
| Parameters | `graph`, `targetId` |
| Returns | `RouteStatus \| undefined` |
| Failures | Does not throw |
| When to call | Segment details |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { getRouteStatus, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(getRouteStatus(graph, 'routes:1')?.status); // open
```

### getRouteStatusFreshness {#get-route-status-freshness}

| | |
|---|---|
| Purpose | Status time and whether it is stale |
| Import | `import { getRouteStatusFreshness } from 'umn-campus-map/routing';` |
| Signature | `getRouteStatusFreshness(graph: RouteGraph, now?: Date): { updatedAt: string \| null; staleAfterSeconds: number \| null; stale: boolean }` |
| Parameters | `graph`, `now?` |
| Returns | `{ updatedAt, staleAfterSeconds, stale }` |
| Failures | Does not throw |
| When to call | Showing the data date |
| Wrap it? | No |
| Errors / warnings | `stale` only looks at the manifest retrieval time |

```ts
import { getRouteStatusFreshness, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(getRouteStatusFreshness(graph).staleAfterSeconds); // 604800
```

### applyRouteStatuses {#apply-route-statuses}

| | |
|---|---|
| Purpose | Applies statuses on a new graph |
| Import | `import { applyRouteStatuses } from 'umn-campus-map/routing';` |
| Signature | `applyRouteStatuses(graph: RouteGraph, statuses: RouteStatus[]): RouteGraph` |
| Parameters | `graph`, `statuses` |
| Returns | New `RouteGraph` (the same graph for an empty list) |
| Failures | Does not throw; unknown targets are ignored |
| When to call | On a refresh timer |
| Wrap it? | Yes (timer, always from the base graph) |
| Errors / warnings | None |

```ts
import { applyRouteStatuses, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const next = applyRouteStatuses(graph, [{ targetType: 'segment', targetId: 'routes:1', status: 'closed', source: 'test', updatedAt: new Date().toISOString() }]);
console.log(next === graph); // false
```

### createLocalRouteStatusProvider {#create-local-route-status-provider}

| | |
|---|---|
| Purpose | The bundled snapshot |
| Import | `import { createLocalRouteStatusProvider } from 'umn-campus-map/routing';` |
| Signature | `createLocalRouteStatusProvider(graph: RouteGraph): RouteStatusProvider` |
| Parameters | `graph` |
| Returns | `RouteStatusProvider` (`id: local-snapshot`) |
| Failures | Never rejects |
| When to call | End of a fallback chain |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { createLocalRouteStatusProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log((await createLocalRouteStatusProvider(graph).getStatuses()).length); // 1175
```

### createRemoteRouteStatusProvider {#create-remote-route-status-provider}

| | |
|---|---|
| Purpose | Remote status feed |
| Import | `import { createRemoteRouteStatusProvider } from 'umn-campus-map/routing';` |
| Signature | `createRemoteRouteStatusProvider(options: RemoteProviderOptions<{ buildingId?: string; segmentIds?: string[] }, RouteStatus[]>): RouteStatusProvider` |
| Parameters | RemoteProviderOptions |
| Returns | `RouteStatusProvider` |
| Failures | Rejects on HTTP errors, non-arrays, missing `updatedAt` |
| When to call | When you have a live feed |
| Wrap it? | Yes: through your backend |
| Errors / warnings | `<id>: status for <targetId> has no updatedAt` |

```ts
import { createRemoteRouteStatusProvider, type RouteStatus } from 'umn-campus-map/routing';

const remote = createRemoteRouteStatusProvider({ providerId: 'status-api', endpoint: '/api/route-status', responseMapper: (json) => json as RouteStatus[] });
console.log(remote.id);
```

### createFallbackRouteStatusProvider {#create-fallback-route-status-provider}

| | |
|---|---|
| Purpose | First successful answer (an empty list counts) |
| Import | `import { createFallbackRouteStatusProvider } from 'umn-campus-map/routing';` |
| Signature | `createFallbackRouteStatusProvider(providers: RouteStatusProvider[]): RouteStatusProvider` |
| Parameters | `providers` |
| Returns | `RouteStatusProvider` |
| Failures | Rejects when all fail |
| When to call | Remote → snapshot |
| Wrap it? | No |
| Errors / warnings | `no route status provider answered (…)` |

```ts
import { createFallbackRouteStatusProvider, type RouteStatusProvider } from 'umn-campus-map/routing';

declare const remote: RouteStatusProvider;
declare const local: RouteStatusProvider;
console.log(createFallbackRouteStatusProvider([remote, local]).id);
```

## Map component and display data {#map}

### CampusMap {#campus-map}

| | |
|---|---|
| Purpose | Leaflet map: base map, Gopher Way layers, route, position |
| Import | `import { CampusMap } from 'umn-campus-map';` |
| Signature | `component CampusMap(props: CampusMapProps)` |
| Parameters | See the props table on the CampusMap page |
| Returns | — |
| Failures | `onStatusChange('error')` when the Gopher Way data fails to load |
| When to call | Map pages |
| Wrap it? | Optionally wrap to set default props |
| Errors / warnings | None |

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
</script>

<div style="height: 60vh">
	<CampusMap variant="fill" gopherWaySources={bundledGopherWaySources} gopherWayMode />
</div>
```

### ROUTE_MODE_COLORS / ROUTE_MODE_LABELS {#route-mode-colors}

| | |
|---|---|
| Purpose | Default leg colours and English labels (as on a map without `theme` and `labels`) |
| Import | `import { ROUTE_MODE_COLORS, ROUTE_MODE_LABELS } from 'umn-campus-map';` |
| Signature | `const ROUTE_MODE_COLORS: Record<PlannedLegMode, string>; const ROUTE_MODE_LABELS: Record<PlannedLegMode, string>` |
| Parameters | None (constants) |
| Returns | `Record<PlannedLegMode, string>` |
| Failures | — |
| When to call | Legends, step lists |
| Wrap it? | For other languages use `CAMPUS_MAP_LABELS_ZH_CN.routeModes` or your own labels |
| Errors / warnings | None |

```ts
import { ROUTE_MODE_COLORS, ROUTE_MODE_LABELS } from 'umn-campus-map';

console.log(ROUTE_MODE_COLORS['gopher-way'], ROUTE_MODE_LABELS['gopher-way']); // #7a0019 Gopher Way
```

### CAMPUS_MAP_LABELS_ZH_CN / DEFAULT_LABELS / resolveLabels {#labels}

| | |
|---|---|
| Purpose | Map text: the English defaults, Simplified Chinese, and filling partial overrides in |
| Import | `import { CAMPUS_MAP_LABELS_ZH_CN, DEFAULT_LABELS, resolveLabels } from 'umn-campus-map';` |
| Signature | `const DEFAULT_LABELS: CampusMapLabels; const CAMPUS_MAP_LABELS_ZH_CN: CampusMapLabels; resolveLabels(overrides?: CampusMapLabelOverrides \| null, networkName?: string \| null): CampusMapLabels` |
| Parameters | `overrides`: the parts to replace; `networkName`: puts this name in place of "Gopher Way" in the text (the text in `overrides` included) |
| Returns | A complete `CampusMapLabels`, the missing parts in English |
| Failures | — |
| When to call | Usually pass a constant or partial overrides to `labels` directly; call `resolveLabels` to reuse the same text outside the map |
| Wrap it? | Write one like `CAMPUS_MAP_LABELS_ZH_CN` for another language |
| Errors / warnings | None |

```ts
import { CAMPUS_MAP_LABELS_ZH_CN, DEFAULT_LABELS, resolveLabels } from 'umn-campus-map';

const labels = resolveLabels({ zoomIn: 'Plus', routeModes: { stairs: 'Treppe' } });
console.log(labels.zoomIn, labels.zoomOut, labels.routeModes.stairs); // Plus Zoom out Treppe
console.log(DEFAULT_LABELS.routeSummary(988, 12)); // 988 m · about 12 min
console.log(CAMPUS_MAP_LABELS_ZH_CN.routeModes.elevator === DEFAULT_LABELS.routeModes.elevator); // false
```

### directionText / failureReasonText / routeErrorText / failedRouteLines {#label-text}

| | |
|---|---|
| Purpose | The text of steps, failure reasons and errors in one set of `CampusMapLabels`, as CampusMap writes it, for use outside the map too |
| Import | `import { directionText, failureReasonText, routeErrorText, failedRouteLines } from 'umn-campus-map';` |
| Signature | `directionText(labels, d: RouteDirection): string`; `failureReasonText(labels, r: RouteFailureReason): string`; `routeErrorText(labels, error: PlannedRoute['error']): string`; `failedRouteLines(labels, route: PlannedRoute): string[]` |
| Parameters | `labels`: a complete `CampusMapLabels` (a constant or the result of `resolveLabels(...)`) |
| Returns | Text. `failedRouteLines`: `labels.failureReasons` when there are `reasonDetails`, else `labels.routeErrors` when there are `error.params`, else the English `reasons` / `error.message` |
| Failures | Does not throw; an error without `params` or with an unknown code gives its English `message` |
| When to call | Your own route panel, notifications, spoken directions |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { CAMPUS_MAP_LABELS_ZH_CN, directionText, failedRouteLines } from 'umn-campus-map';
import type { PlannedRoute } from 'umn-campus-map/routing';

declare const route: PlannedRoute;
if (route.status === 'success') {
	for (const leg of route.legs) {
		const lines = leg.directions?.map((d) => directionText(CAMPUS_MAP_LABELS_ZH_CN, d)) ?? leg.instructions;
		console.log(lines.join(' '));
	}
} else {
	console.log(failedRouteLines(CAMPUS_MAP_LABELS_ZH_CN, route).join('\n'));
}
```

### DEFAULT_THEME / resolveTheme {#theme}

| | |
|---|---|
| Purpose | Map colours: the UMN defaults, and filling partial overrides in |
| Import | `import { DEFAULT_THEME, resolveTheme } from 'umn-campus-map';` |
| Signature | `const DEFAULT_THEME: CampusMapTheme; resolveTheme(overrides?: CampusMapThemeOverrides \| null): CampusMapTheme` |
| Parameters | `overrides`: the colours to replace |
| Returns | A complete `CampusMapTheme`; a `primary` alone is also used for Gopher Way legs |
| Failures | — |
| When to call | When other parts of the page should match the map |
| Wrap it? | Keep your school's colours in one constant |
| Errors / warnings | None; colours are not checked and go straight to CSS and Leaflet |

```ts
import { DEFAULT_THEME, resolveTheme } from 'umn-campus-map';

const theme = resolveTheme({ primary: '#003366' });
console.log(theme.routeModes['gopher-way'], theme.accent === DEFAULT_THEME.accent); // #003366 true
```

### floorLabel / UNSPECIFIED_FLOOR {#floor-label}

| | |
|---|---|
| Purpose | English display name of a floor code |
| Import | `import { floorLabel, UNSPECIFIED_FLOOR } from 'umn-campus-map';` |
| Signature | `floorLabel(code: string): string; const UNSPECIFIED_FLOOR = 'unspecified'` |
| Parameters | `code` |
| Returns | `string` |
| Failures | — |
| When to call | English UI |
| Wrap it? | Format yourself for other languages |
| Errors / warnings | None |

```ts
import { floorLabel, UNSPECIFIED_FLOOR } from 'umn-campus-map';

console.log(floorLabel('04'), floorLabel('0B'), floorLabel(UNSPECIFIED_FLOOR)); // Floor 4 Level 0B Floor not specified
```

### bundledGopherWaySources {#bundled-gopher-way-sources}

| | |
|---|---|
| Purpose | URLs of the four Gopher Way display layers |
| Import | `import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';` |
| Signature | `const bundledGopherWaySources: GopherWaySources` |
| Parameters | None (constant) |
| Returns | `GopherWaySources` |
| Failures | — |
| When to call | As `CampusMap`'s `gopherWaySources` |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';

console.log(Object.keys(bundledGopherWaySources)); // ['buildings', 'hallways', 'routes', 'differentLevel']
```

### getBuildingInfo / formatAddress / buildingInfo / buildingInfoSource {#building-info}

| | |
|---|---|
| Purpose | Address, official name, abbreviation, type, year built, accessibility category, official page and photo URLs |
| Import | `import { getBuildingInfo, formatAddress, buildingInfo, buildingInfoSource } from 'umn-campus-map/building-info';` |
| Signature | `getBuildingInfo(id: string \| null \| undefined): CampusBuildingInfo \| undefined; formatAddress(info): string \| null` |
| Parameters | `id` (`<site>-<building>`) |
| Returns | `CampusBuildingInfo \| undefined`; address string or `null` |
| Failures | `undefined` without a record. **Only 87 buildings** (Gopher Way buildings), not all 304 in the routing data |
| When to call | Building detail cards |
| Wrap it? | No |
| Errors / warnings | None |

```ts
import { formatAddress, getBuildingInfo } from 'umn-campus-map/building-info';

const info = getBuildingInfo('01-165');
console.log(info?.officialName, formatAddress(info)); // Kenneth H Keller Hall 200 Union Street SE, Minneapolis, MN 55455
```

## Type exports {#types}

`umn-campus-map/routing` re-exports every type of `types.ts` and `hybrid-types.ts` with `export type *` (`RouteNode`, `RouteEdge`, `HybridRouteEndpoint`, `PlannedRoute`, `RouteWarning`, `DevicePosition`, `RouteStatus`, …); `umn-campus-map` exports `CampusMapProps`, `CampusMapIndex`, `CampusBuilding`, `GopherWaySources`, `GopherWayStatus`, …. `EndpointErrorCode` is exported from `umn-campus-map/routing` and `umn-campus-map/routing/core`.
