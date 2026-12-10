---
title: Core interfaces
description: The six interfaces most uses need — signature, input, output and how each fails — and a framework-free wrapper file you can copy as it is.
sources:
  - src/lib/routing/loader.ts
  - src/lib/routing/search.ts
  - src/lib/routing/hybrid-planner.ts
  - src/lib/routing/hybrid-types.ts
  - src/lib/routing/matcher.ts
  - src/lib/CampusMap.svelte
---

# Core interfaces

Almost every use needs only the six interfaces below. The first five are plain TypeScript functions that work in any framework (React, Vue, Svelte, plain JavaScript) and in Node; only `CampusMap` is a Svelte 5 component. None of them needs an API key or calls an outside service. For every other export, see the [API reference](api).

## Overview {#overview}

| # | Interface | Input | Output | On failure |
|---|---|---|---|---|
| 1 | [`loadRouteGraph`](#load-route-graph) | Optional `fetch`, `signal` | `Promise<RouteGraph>` | The Promise rejects (network or data error) |
| 2 | [`createLocalBuildingSearchProvider`](#search) → `search()` | A query | `Promise<BuildingSearchResult[]>` | Never throws; `[]` when nothing matches |
| 3 | [`planHybridRoute`](#plan-hybrid-route) | Origin, destination, preferences | `Promise<PlannedRoute>` | Never throws; read `route.status` |
| 4 | [`getRouteInstructions`](#instructions) | `PlannedRoute` | `string[]` | Never throws |
| 5 | [`matchPositionToRoute`](#match-position) | Device position, route | `RouteMatch` | Never throws |
| 6 | [`CampusMap`](#campus-map) | Props | A map | `onStatusChange('error')` |

```mermaid
flowchart LR
  L[loadRouteGraph] --> G[(RouteGraph)]
  G --> S[search]
  S -- searchResultToEndpoint --> P[planHybridRoute]
  G --> P
  P --> R[(PlannedRoute)]
  R --> I[getRouteInstructions]
  R --> M[matchPositionToRoute]
  R --> C[CampusMap]
```

Everything except `CampusMap` is imported from `umn-campus-map/routing`.

## 1. loadRouteGraph: load the route graph {#load-route-graph}

```text
loadRouteGraph(options?: {
  fetch?: typeof fetch;      // needed in Node, see below
  signal?: AbortSignal;      // cancels the load
  sources?: RouteDataSources // defaults to the bundled data files
}): Promise<RouteGraph>
```

- Reads the bundled routing data (about 7 MB of JSON, much less with HTTP compression) and returns a read-only `RouteGraph`. Every other interface takes it as input.
- Load it **once per session**: cache the Promise and share it between all planning calls. If the load fails, clear the cache so the next call tries again.
- Load it when the user opens the route feature, not when every page starts.
- Node's `fetch` cannot read `file://` URLs, so pass your own `fetch`; see [Getting started](getting-started#node).

## 2. Search for buildings {#search}

```text
createLocalBuildingSearchProvider(
  index: CampusMapIndex | null,   // null is fine
  options?: { graph?: RouteGraph; aliases?: Record<string, string[]>; providerId?: string }
): BuildingSearchProvider

provider.search({ query: string; limit?: number; campus?: string }): Promise<BuildingSearchResult[]>
searchResultToEndpoint(result: BuildingSearchResult): HybridRouteEndpoint
```

- **Pass `graph`** to search all 304 buildings. Without it, only the 88 Gopher Way buildings are found.
- Search by name, building code or ID. `'keller hall'` and `'01-165'` are exact matches (`score: 1`); `'centennial'` is a fuzzy match (`score: 0.95`). Results are sorted by `score`, highest first. `limit` defaults to 8.
- A result's `lat` / `lng` is the building's label point, for display only. To plan a route, turn the result into an endpoint with `searchResultToEndpoint(result)`.
- Only ASCII letters and digits are matched. Map names in other scripts to a building ID or English name first; see [Building search](search).

```ts
import { createLocalBuildingSearchProvider, searchResultToEndpoint, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const search = createLocalBuildingSearchProvider(null, { graph });
const [barn] = await search.search({ query: 'the barn', limit: 5 });
if (barn) console.log(searchResultToEndpoint(barn)); // { buildingId: '01-050', label: 'The Barn' }
```

## 3. planHybridRoute: plan a route {#plan-hybrid-route}

```text
planHybridRoute({
  graph: RouteGraph,
  origin: HybridRouteEndpoint,
  destination: HybridRouteEndpoint,
  preferences?: Partial<HybridRoutePreferences>,
  waypoints?: HybridRouteEndpoint[]
}): Promise<PlannedRoute>
```

An **endpoint** (`HybridRouteEndpoint`) sets just one of these:

| Form | Meaning |
|---|---|
| `{ buildingId: '01-050' }` | A building: the route goes to its Gopher Way nodes, or to its entrances when it has no Gopher Way |
| `{ buildingId: '01-165', floor: '02' }` | One floor of a building (Gopher Way floors only) |
| `{ lat: 44.9745, lng: -93.2327 }` | A point, snapped to the nearest outdoor path or entrance within 75 m |
| `searchResultToEndpoint(result)` | A search result |

The optional `label` is used in the instructions.

**The most used preferences** (the rest are in [Hybrid routing](hybrid-routing#preferences)):

| Preference | Default | Effect |
|---|---|---|
| `maxOutdoorDistanceMeters` | `350` | Longest single outdoor walk, in metres |
| `requireAccessible` | `false` | Step-free route: no stairs and no segments known to be inaccessible |
| `avoidStairs` / `avoidElevators` | `false` | Avoid stairs / elevators |
| `allowFullExternalFallback` | `false` | When there is no Gopher Way route, allow a route that is outdoors the whole way |

**The return value** is always a `PlannedRoute`; route errors are not thrown. Check `status` first:

| `status` | Meaning | Fields to read |
|---|---|---|
| `'success'` | A route was found | `distanceMeters`, `estimatedSeconds`, `routeStrategy`, `legs`, `warnings`, `summary.gopherWayShare` |
| `'invalid-input'` | An endpoint is invalid, for example an unknown building ID | `error.code` (such as `unknown-building`), `error.message` |
| `'no-route'` | No connection under the current preferences | `error`, `reasons` |
| `'provider-error'` | Every configured outside provider failed | `error`, `reasons` |

It throws in one case only: no `graph` was passed and loading one failed. So always pass `graph`.

```ts
import { planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-050' }, // The Barn
	destination: { buildingId: '01-068' }, // Centennial Hall
	preferences: { maxOutdoorDistanceMeters: 350 }
});
if (route.status === 'success') {
	console.log(route.routeStrategy, Math.round(route.distanceMeters)); // gopher-way-with-outdoor-connector 988
} else {
	console.log(route.status, route.error?.code, route.error?.message);
}
```

> [!WARNING]
> Routes are not official routes and guarantee neither accessibility nor safety; times are estimates. The interface must show `route.warnings`; see [Route results](route-results#warnings). `warning.message` is English; an interface in another language should show its own wording by `warning.code` (and `warning.params`).

## 4. getRouteInstructions: step-by-step text {#instructions}

```text
getRouteInstructions(route: PlannedRoute, networkName?: string): string[]
```

- On success it returns each leg's English instruction in order (13 lines for the route above), such as `Walk 171 m outside to Accessible exterior entrance, University Avenue Ramp.`
- On failure it returns one line: `route.error.message`.
- For other languages, build the text yourself from each leg's `mode`, `distanceMeters` and `from` / `to` in `route.legs`; see [Route results](route-results).

## 5. matchPositionToRoute: match a position {#match-position}

```text
matchPositionToRoute(
  graph: RouteGraph,
  position: { lat: number; lng: number; accuracyMeters?: number; floor?: string; buildingId?: string },
  route: PlannedRoute,
  options?: { onRouteMeters?: number }   // default 25 m, widened by the reported accuracy up to 50 m
): RouteMatch
```

- Returns `onRoute`, `distanceToRouteMeters`, `shouldReroute` and `confidence` (`high` / `medium` / `low` / `unknown`, from `accuracyMeters`).
- `shouldReroute: true` means the device has left the route and the fix is accurate enough to plan again from here.
- The function does no throttling. The caller throttles and replans only after several off-route fixes in a row; see [Device navigation](device-navigation).
- GPS never gives a floor. Pass `floor` only when the user chose one.

## 6. CampusMap: the map component {#campus-map}

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import type { PlannedRoute } from 'umn-campus-map/routing';

	let { route = null }: { route?: PlannedRoute | null } = $props();
</script>

<div style="height: 70vh">
	<CampusMap variant="fill" gopherWaySources={bundledGopherWaySources} gopherWayMode plannedRoute={route} />
</div>
```

- The parent element needs a height. Leaflet loads in the browser only, so the component can sit on a server-rendered page.
- `plannedRoute` is coloured by leg type. Use the same colours, `ROUTE_MODE_COLORS`, in legends and lists.
- Without Svelte, draw `route.geometry` (a GeoJSON `LineString` / `MultiLineString`) or each `leg.geometry` with your own map library, again with colours from `ROUTE_MODE_COLORS`. All props are in [CampusMap integration](campus-map).

## A wrapper file to copy {#portable-module}

The file below wraps the first five interfaces in four functions, with no framework dependency. To use it:

1. Install the library (see [Install](getting-started#install)).
2. Save the file as `campus-routing.ts` anywhere in your source folder.
3. Import `searchBuildings`, `planCampusRoute` and `checkPosition` in your pages or components.

```ts file=campus-routing.ts
// A wrapper with no framework dependency: save it as campus-routing.ts and use it.
import {
	createLocalBuildingSearchProvider,
	getRouteInstructions,
	loadRouteGraph,
	matchPositionToRoute,
	planHybridRoute,
	searchResultToEndpoint,
	type BuildingSearchProvider,
	type BuildingSearchResult,
	type DevicePosition,
	type HybridRouteEndpoint,
	type HybridRoutePreferences,
	type PlannedRoute,
	type RouteGraph
} from 'umn-campus-map/routing';

let graphPromise: Promise<RouteGraph> | null = null;
let searchProvider: BuildingSearchProvider | null = null;

/** The route graph: loaded once per session; a failed load clears the cache so the next call retries. Pass fetch in Node. */
export function getGraph(options: { fetch?: typeof fetch } = {}): Promise<RouteGraph> {
	return (graphPromise ??= loadRouteGraph(options).catch((error: unknown) => {
		graphPromise = null;
		throw error;
	}));
}

/** Searches every building by name, building code or ID. */
export async function searchBuildings(query: string, limit = 8): Promise<BuildingSearchResult[]> {
	if (!query.trim()) return [];
	searchProvider ??= createLocalBuildingSearchProvider(null, { graph: await getGraph() });
	return searchProvider.search({ query, limit });
}

/** An endpoint: a building ID, a search result or an endpoint object. */
export type Place = string | BuildingSearchResult | HybridRouteEndpoint;

export type PlanOutcome =
	| { ok: true; route: PlannedRoute; instructions: string[]; warningCodes: string[] }
	| { ok: false; code: string; message: string };

/** Plans a route. Route errors are never thrown; they come back as { ok: false }. */
export async function planCampusRoute(
	from: Place,
	to: Place,
	preferences: Partial<HybridRoutePreferences> = {}
): Promise<PlanOutcome> {
	const route = await planHybridRoute({
		graph: await getGraph(),
		origin: toEndpoint(from),
		destination: toEndpoint(to),
		preferences
	});
	if (route.status !== 'success') {
		return { ok: false, code: route.error?.code ?? route.status, message: route.error?.message ?? 'No route.' };
	}
	return {
		ok: true,
		route,
		instructions: getRouteInstructions(route),
		warningCodes: route.warnings.map((warning) => warning.code)
	};
}

/** Whether the device is still on the route and whether to plan again. The caller throttles. */
export async function checkPosition(route: PlannedRoute, position: DevicePosition) {
	const match = matchPositionToRoute(await getGraph(), position, route);
	return { onRoute: match.onRoute, shouldReroute: match.shouldReroute, distanceMeters: match.distanceToRouteMeters };
}

function toEndpoint(place: Place): HybridRouteEndpoint {
	if (typeof place === 'string') return { buildingId: place };
	return 'providerId' in place ? searchResultToEndpoint(place) : place;
}
```

Example (any framework):

```ts
import { checkPosition, planCampusRoute, searchBuildings } from './campus-routing';

const [from] = await searchBuildings('the barn');
const outcome = await planCampusRoute(from ?? '01-050', '01-068', { maxOutdoorDistanceMeters: 350 });

if (outcome.ok) {
	console.log(Math.round(outcome.route.distanceMeters), 'm'); // 988 m
	console.log(outcome.instructions.length); // 13
	const here = await checkPosition(outcome.route, { lat: 44.97733, lng: -93.22913, accuracyMeters: 8 });
	console.log(here.onRoute, here.shouldReroute); // true false
} else {
	console.log(outcome.code, outcome.message); // for example unknown-building
}
```

With an unknown building ID, the result is `{ ok: false, code: 'unknown-building', message: 'origin: No building nope in the routing data.' }`.

When porting:

| Environment | What to do |
|---|---|
| Browser (Vite, webpack 5, Rollup) | Nothing: the bundler copies the data files into the build |
| Node | Call `getGraph({ fetch: fileFetch })` before anything else; `fileFetch` is in [Getting started](getting-started#node) |
| Server-side rendering | Call these functions in the browser only; do not load the graph on every request |
| No TypeScript | Remove the type annotations, or import from the built `.js`; the functions and arguments are the same |
