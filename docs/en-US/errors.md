---
title: Errors, warnings and limits
description: How an app's error categories map to what the library actually returns, notice categories, UI wording, and the known limits of the data and features.
sources:
  - src/lib/routing/hybrid-planner.ts
  - src/lib/routing/endpoints.ts
  - src/lib/routing/planner.ts
  - DATA_SOURCES.md
---

# Errors, warnings and limits

## Error categories {#categories}

The library reports failure in different ways in different functions (a thrown `EndpointError`, `PlannedRoute.status`, `RouteNotFound.reason`, a rejected Promise). An app should turn them into one set of categories and have pages display only categories. `RouteErrorCategory` in this site's `route-planner.ts`:

| Category | When | Where it comes from in the library | What the user sees |
|---|---|---|---|
| `invalid-input` | The endpoint object itself is invalid (an empty object, say) or the preferences make no sense | `planHybridRoute` returns `status: 'invalid-input'`; `EndpointError` code `empty-endpoint` | "Choose an origin and a destination" |
| `origin-not-found` | The origin cannot be resolved | Pre-check `resolveRouteEndpoint(origin)` throws an `EndpointError`; or `invalid-input` with `error.message` starting with `origin: `; `reason` of `planRoute` | "Origin not found: {reason}", marked on the origin input |
| `destination-not-found` | The destination cannot be resolved | The same (`destination: `) | "Destination not found: {reason}", marked on the destination input |
| `no-path` | Both endpoints are valid but cannot be connected with the current preferences | `status: 'no-route'` (`error.code: 'no-route'`); `no-path` of `planRoute` | "No route with the current settings", listing `reasons` and what could be relaxed |
| `provider-error` | Every provider failed in the full fallback | `status: 'provider-error'` | "The external routing service is unavailable" |
| `data-load-error` | The route data failed to download or parse | `loadRouteGraph()` rejects | "The route data could not be loaded" with a "retry" button |

> [!NOTE]
> The library has **no** `planHybridRoute` result named `origin-not-found` / `destination-not-found` / `no-path` / `data-load-error`. The first three only appear in the older `planRoute`; `planHybridRoute` reports every endpoint problem as `invalid-input`. So a caller either pre-checks the two endpoints separately before planning (what this site does) or parses the `origin: ` / `destination: ` prefix of `error.message` (not recommended: the wording may change).

### Endpoint error codes to categories {#endpoint-codes}

| `EndpointError.code` | For the origin | For the destination |
|---|---|---|
| `unknown-node`, `unknown-access-point`, `access-point-not-in-graph`, `unknown-building`, `floor-not-in-network`, `building-has-no-entrance`, `point-off-network` | `origin-not-found` | `destination-not-found` |
| `empty-endpoint` | `invalid-input` (this site simplifies it to `origin-not-found`) | `invalid-input` (this site simplifies it to `destination-not-found`) |

### One planning function {#plan-for-ui}

```ts
import { planHybridRoute, type HybridRouteEndpoint, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';
import { checkEndpoint } from '#site/map/route-endpoints.js';

type Outcome =
	| { kind: 'route'; route: PlannedRoute }
	| { kind: 'error'; category: 'invalid-input' | 'origin-not-found' | 'destination-not-found' | 'no-path' | 'provider-error'; message: string; route?: PlannedRoute };

export async function planForUi(graph: RouteGraph, origin: HybridRouteEndpoint, destination: HybridRouteEndpoint): Promise<Outcome> {
	const from = checkEndpoint(graph, origin);
	if (!from.ok) return { kind: 'error', category: 'origin-not-found', message: from.message };
	const to = checkEndpoint(graph, destination);
	if (!to.ok) return { kind: 'error', category: 'destination-not-found', message: to.message };

	const route = await planHybridRoute({ graph, origin, destination, allowFullExternalFallback: false });
	if (route.status === 'success') return { kind: 'route', route };
	const message = route.error?.message ?? 'No route.';
	if (route.status === 'invalid-input') return { kind: 'error', category: 'invalid-input', message, route };
	if (route.status === 'provider-error') return { kind: 'error', category: 'provider-error', message, route };
	return { kind: 'error', category: 'no-path', message, route };
}
```

`data-load-error` is handled while loading (see [Data loading](data-loading#failures)) and never reaches the planning function.

## Notice categories {#notices}

A successful route can still need a special notice. This site derives `RouteNoticeCategory` from `route.warnings` and `summary`:

| Category | Condition | Notice |
|---|---|---|
| `stale-status` | A `stale-status` warning | "Opening information may be out of date" |
| `unknown-accessibility` | An `unknown-accessibility` warning | "Accessibility of some segments is unknown"; more prominent if the user asked for accessibility |
| `unknown-connections` | An `unknown-connections` warning | "The route uses unconfirmed connections" |
| `synthetic-entrance` | A `synthetic-entrance` warning | "The entrance position is assumed; check on site" |
| `provider-error` | A `provider-error` warning (a provider failed but a fallback answered) | "An external service failed; local data was used" |
| `long-outdoor` | `summary.longestOutdoorMeters > 250` | "There is a longer outdoor walk ({n} m)" |
| `non-gopher-way` | `routeStrategy` is `full-external-fallback` or `outdoor-only` | "This route does not use the Gopher Way" |

The 250 m threshold of `long-outdoor` is this site's choice (`LONG_OUTDOOR_METERS`), not a library rule.

## What must be shown {#must-show}

| Situation | Must |
|---|---|
| Any successful route | Say "times are estimates"; show `warnings` |
| `requireAccessible: true` with `unknown-accessibility` | Say clearly that accessibility is unconfirmed; never just "accessible route" |
| `full-external-fallback` | Say at the top that the Gopher Way is not used; it only appears when the user turned it on |
| `assumed-open` | Say that opening status is not live |
| `no-route` | Show `reasons`, not a blank map |
| Device location `confidence` `low` / `unknown` | Say the position is imprecise |

## Known limits {#limits}

### Data {#data-limits}

| Limit | In 0.8.0 |
|---|---|
| Live statuses | None. All 1,175 statuses are `open` by data rule |
| Accessibility | Edge `accessible`: `true` 774, `false` 79, `unknown` 884; segments: `unknown` 142, `false` 6, `true` 0 |
| Door access | Edge `requiresCard`: `unknown` 754, `false` 983 (`false` on entrances comes from a data rule) |
| Connection confidence | Edges: `official` 211, `inferred` 1,526, `unknown` 0 (outdoor edges not counted) |
| Placeholder nodes | 8 `transition:*` nodes and 20 inferred edges with `needsManualReview: true`, **used by default** (transition type `unknown`) |
| Assumed entrances | 121 `synthetic` entrances (the point nearest a path when a building has no mapped entrance) |
| Access point floors | `floor` in `access-points.geojson` is always `'unknown'` |
| Floor codes | Local to each building; the same code in two buildings does not mean the same height |
| Indoor paths | Same-building and entrance connections are schematic straight lines (`schematic-geometry`) |
| Direction | Everything is two-way (data rule); there is no one-way data |
| Times | All estimates (walking speed, elevator wait and so on) |
| Coverage | The Twin Cities campuses; no data outside `TWIN_CITIES_BOUNDS` |

### Features {#feature-limits}

| Limit | Notes |
|---|---|
| Floor positioning | GPS cannot tell the floor; only the user can pick it |
| Room-level navigation | Not supported; endpoints go down to building + Gopher Way floor |
| Languages | The map's own text can be replaced with `labels` (Simplified Chinese built in: `CAMPUS_MAP_LABELS_ZH_CN`); the instructions, warning messages, `reasons` and `error.message` from route planning are English, but each comes with data (`directions`, `params`, `reasonDetails`) for writing it in another language, and CampusMap's step list follows `labels` (see [Steps as data](route-results#directions)); `notes`, `ROUTE_MODE_LABELS` and `floorLabel` are English only |
| Chinese search | Local search normalization drops non-ASCII characters, so Chinese aliases do not work |
| Base map | Public OpenStreetMap tiles by default; needs a network connection; `tileUrl` changes it |
| Building information | `building-info` covers only 87 Gopher Way buildings |
| Remote provider timeouts | The library sets none; set one in the caller's `fetcher` |

## Where documentation and implementation differ {#discrepancies}

| Where | The docs / types say | Actually |
|---|---|---|
| Comment on `GopherWaySources` in `types.ts` | The data is not bundled | Bundled since 0.3.0 (`umn-campus-map/gopher-way-data`) |
| The `RouteDataManifest` type | No `projectRules` field | `manifest.json` has `projectRules` (undeclared in the type) |
| README: `searchResultToEndpoint` | Returns `{ buildingId, floor?, accessPointId? }` | Also returns `nodeId` and `label`; `buildingId` is `undefined` when there is an `accessPointId` |
| `EndpointError` | — | `name` is `'Error'`; `EndpointErrorCode` is not exported from the entry point |
| The `floor-not-in-network` message | — | The floor list may end with an empty item (`02, 04, `) |
| Error categories | `origin-not-found` and the like, as commonly written | Only exist in `planRoute`; see above |
| Default of `allowUnknownAccessibility` | "unknown does not mean passable" | Planning treats `unknown` as passable by default (data rule) and flags it with a warning. Displays must still show `unknown` as "unknown" |
| `planHybridRoute` without `graph` | Loads automatically | The loaded result is cached in a module variable and is not cleared even after a failure |
| `provider-error` warning message | — | The ID appears twice when a remote provider fails (`remote: remote: HTTP 503`) |
