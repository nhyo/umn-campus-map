---
title: Building search
description: Local building search, remote search providers, fallback chains, and turning a search result into a route endpoint.
sources:
  - src/lib/routing/search.ts
  - src/lib/routing/hybrid-types.ts
---

# Building search

## The search chain {#chain}

```mermaid
flowchart LR
  Q[User input] --> L[Local search<br/>createLocalBuildingSearchProvider]
  L -- results --> R[BuildingSearchResult list]
  L -- none --> X[Remote search (optional)<br/>createRemoteBuildingSearchProvider]
  X -- results --> R
  X -- fails / none --> N[No results]
  R --> E[searchResultToEndpoint]
  E --> P[planHybridRoute's origin / destination]
```

## createLocalBuildingSearchProvider {#local}

```ts
import { createLocalBuildingSearchProvider, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const search = createLocalBuildingSearchProvider(null, {
	graph,
	aliases: { '01-165': ['KHKH', 'CS building'] }
});

const results = await search.search({ query: 'keller', limit: 5 });
console.log(results[0]);
// { buildingId: '01-165', name: 'Keller Hall', providerId: 'local', matchType: 'fuzzy',
//   score: 0.95, lat: 44.974546, lng: -93.2326, label: 'Keller Hall' }
```

| Parameter | Type | Notes |
|---|---|---|
| `index` | `CampusMapIndex \| null` | The index from `CampusMap`'s `onIndexReady` (88 Gopher Way buildings, with building codes). May be `null`. |
| `options.graph` | `RouteGraph` | Adds all 304 buildings of `buildings.json`. **Always pass it**; without it only Gopher Way buildings can be found. |
| `options.aliases` | `Record<string, string[]>` | Building ID → aliases (abbreviations, old names, names in other languages). Only applies to building IDs that exist. |
| `options.providerId` | `string` | Defaults to `'local'`. |

How matching works (source: `search.ts`):

1. The query and the names are normalized: lower case, diacritics removed, every character that is not a letter or digit becomes a space.
2. **Exact match**: the normalized query is **equal** to an ID, building code, name or alias. Returns `matchType: 'exact'` and `score: 1`. So `keller` is not an exact match (the name is `keller hall`); `keller hall` and `01-165` are.
3. **Fuzzy match**: every query word appears among the building's words. The score is `min(0.95, 0.6 + 0.2 prefix bonus + query length / (word list length + 20))`; results are sorted by score, then name.
4. `limit` defaults to 8; `campus` keeps only buildings of that site (for example `'01'` or `'02'`).

> [!NOTE]
> A Chinese query (such as “凯勒楼”) cannot match, not even through `aliases`: normalization turns every character that is not an ASCII letter or digit into a space, so a Chinese alias becomes an empty string. If you need search in Chinese or another non-Latin script, map the name to a building ID or English name before searching, or write your own `BuildingSearchProvider`.

## createRemoteBuildingSearchProvider {#remote}

Connects any search service (a campus API, Mapbox, Google Places …). The library only makes the call and tidies the results; **the URL, key and request format come from the project**.

```ts
import { createRemoteBuildingSearchProvider, type BuildingSearchResult } from 'umn-campus-map/routing';

interface CampusSearchHit {
	code: string; // for example '01-165'
	title: string;
	score: number;
}

const remoteSearch = createRemoteBuildingSearchProvider({
	providerId: 'campus-search',
	endpoint: '/api/building-search', // the project's own backend, the key stays on the server
	requestMapper: (request, endpoint) => ({
		url: `${endpoint}?q=${encodeURIComponent(request.query)}&limit=${request.limit ?? 8}`
	}),
	responseMapper: (json): BuildingSearchResult[] =>
		(json as CampusSearchHit[]).map((hit) => ({
			buildingId: hit.code,
			name: hit.title,
			providerId: 'campus-search',
			matchType: 'external',
			score: hit.score
		}))
});

void remoteSearch;
```

- `responseMapper` must return an array, otherwise it throws `campus-search: responseMapper must return an array`.
- Results without a string `buildingId` are dropped; the rest get `matchType: 'external'` and the provider's `providerId`.
- A non-2xx HTTP status throws `campus-search: HTTP 500`.
- `buildingId` must be an ID from the route data (such as `01-165`). If the remote service uses other IDs, map them in `responseMapper`.

## createFallbackBuildingSearchProvider {#fallback}

```ts
import {
	createFallbackBuildingSearchProvider,
	createLocalBuildingSearchProvider,
	type BuildingSearchProvider
} from 'umn-campus-map/routing';

declare const local: ReturnType<typeof createLocalBuildingSearchProvider>;
declare const remote: BuildingSearchProvider;

const search = createFallbackBuildingSearchProvider([local, remote], (providerId, error) => {
	console.warn(`search provider ${providerId} failed`, error);
});
console.log(search.id); // 'local>campus-search'
```

- Calls the providers in order and returns the **first non-empty result**. The remote service is not called when local search finds something.
- When a provider throws, it calls `onError` and moves on. If every provider fails or finds nothing, it returns `[]` and **does not throw**. So if the UI needs to tell "no results" from "the remote service is down", you must pass `onError`.

## searchResultToEndpoint {#to-endpoint}

```ts
import { searchResultToEndpoint, type BuildingSearchResult } from 'umn-campus-map/routing';

declare const result: BuildingSearchResult;
const endpoint = searchResultToEndpoint(result);
// Keller Hall → { buildingId: '01-165', label: 'Keller Hall' } (undefined fields omitted)
void endpoint;
```

It returns a `HybridRouteEndpoint`:

| Output field | Comes from |
|---|---|
| `buildingId` | `result.buildingId`, **but `undefined` when the result has an `accessPointId`** |
| `accessPointId` | `result.accessPointId` |
| `nodeId` | `result.nodeId` |
| `floor` | `result.floor` |
| `label` | `result.label ?? result.name` |

> [!IMPORTANT]
> A result's `lat` / `lng` is the building's **label point** (the centre of its bounding box) and is only for marking it on the map. `searchResultToEndpoint` does not put it in the endpoint, and a project should not use `{ lat, lng }` as a building's start or end either: the route would start from the nearest outdoor path instead of the building's entrances or Gopher Way nodes.

> [!NOTE]
> The README says `searchResultToEndpoint` returns `{ buildingId, floor?, accessPointId? }`. The implementation also includes `nodeId` and `label`, and sets `buildingId` to `undefined` when there is an `accessPointId` (endpoints resolve in the order `nodeId → accessPointId → buildingId`).

## Adding the floor the user picked {#floor}

Local results have no `floor`. When the user picks a floor inside a Gopher Way building, merge it into the endpoint (`endpointFromSearch` in this site's `route-endpoints.ts`):

```ts
import { searchResultToEndpoint, type BuildingSearchResult, type HybridRouteEndpoint } from 'umn-campus-map/routing';

export function endpointFromSearch(result: BuildingSearchResult, floor?: string): HybridRouteEndpoint {
	const endpoint = searchResultToEndpoint(result);
	return floor && endpoint.buildingId ? { ...endpoint, floor } : endpoint;
}
```

Only floors with Gopher Way nodes in that building can be offered; see [Endpoint resolution](endpoints#floors).

## UI suggestions {#ui}

- Debounce typing by 150–250 ms. Local search is a synchronous computation wrapped in a Promise and is fast for 304 buildings.
- Show `name` and `buildingId`; Gopher Way buildings can get a badge (`gopherWay: true` in `graph.buildings`).
- With no results, suggest "try the full building name or its code (such as 01-165)".
- Do not start planning before the user has picked a result.
