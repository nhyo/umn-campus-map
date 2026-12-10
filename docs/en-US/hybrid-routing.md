---
title: Gopher Way-first hybrid routing
description: The four planning stages of planHybridRoute, the four route strategies, every preference and its default, cost rules, the full outdoor fallback and handling no-route.
sources:
  - src/lib/routing/hybrid-planner.ts
  - src/lib/routing/hybrid-types.ts
  - src/lib/routing/engine.ts
---

# Gopher Way-first hybrid routing

## planHybridRoute {#plan-hybrid-route}

```ts
import { loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-050' }, // The Barn
	destination: { buildingId: '01-068' }, // Centennial Hall
	preferences: {
		preferGopherWay: true,
		maxOutdoorDistanceMeters: 350,
		requireAccessible: false
	},
	allowFullExternalFallback: false
});

console.log(route.status, route.routeStrategy, Math.round(route.distanceMeters));
// success gopher-way-with-outdoor-connector 988
console.log(route.stages);
// [{ stage: 'gopher-way-only', outcome: 'no-path', note: 'the Gopher Way alone does not connect the endpoints' },
//  { stage: 'hybrid-local', outcome: 'found' }]
```

| | |
|---|---|
| Purpose | The one recommended route planning entry point |
| Import | `import { planHybridRoute } from 'umn-campus-map/routing'` |
| Parameters | `PlanHybridRouteInput` (see the table below) |
| Returns | `Promise<PlannedRoute>`; see [Route results](route-results) |
| Throws | **Not for routing problems**: they come back in `status`. It only rejects when no `graph` is passed and loading the data fails |
| When to call | When the user presses "plan", opens a saved route, or has left the route and needs a new one |
| Wrap it? | Yes: call it from one module only (`planRouteForUi` in this site's `route-planner.ts`) |

### Input {#input}

| Field | Type | Default | Notes |
|---|---|---|---|
| `graph` | `RouteGraph` | Loaded and cached automatically | **Always pass it**; see [Data loading](data-loading#cache) |
| `origin` / `destination` | `HybridRouteEndpoint \| string` | — | See [Endpoint resolution](endpoints) |
| `waypoints` | `(HybridRouteEndpoint \| string)[]` | `[]` | Visited in order; each part is planned on its own and merged, and `routeStrategy` is the "widest" strategy of the parts |
| `preferences` | `Partial<HybridRoutePreferences>` | See the table below | |
| `allowOutdoorConnector` | `boolean` | — | Shorthand for `preferences.allowOutdoorFallback`; **wins over** the value in `preferences` |
| `allowFullExternalFallback` | `boolean` | — | Shorthand for `preferences.allowFullExternalFallback`; **wins over** the value in `preferences` |
| `providers` | `RoutingProviders` | None | `outdoorRouting`, `routeStatus`; see [External providers](providers) |
| `maxCandidateAccessPoints` | `number` | 5 | Stage 3: Gopher Way access points tried on each side |
| `maxCandidatePairs` | `number` | 9 | Stage 3: access point pairs tried |
| `buildingName` | `BuildingNamer` | Names from the route data | `(buildingId) => string \| undefined`, used in the English instructions |
| `loadOptions` | `LoadRouteDataOptions` | — | Used to load the data when no `graph` is passed |
| `maxSnapMeters` | `number` | 75 | Snap radius for coordinate endpoints |

## The four planning stages {#stages}

```mermaid
flowchart TD
  S[Resolve endpoints] -->|fails| I[status: invalid-input]
  S --> A{preferGopherWay<br/>and both ends on the network?}
  A -- yes --> A1[Stage 1 gopher-way-only<br/>Gopher Way only]
  A -- no --> B
  A1 -- found --> R1[gopher-way-only]
  A1 -- no-path --> B{allowOutdoorFallback?}
  B -- yes --> B1[Stage 2 hybrid-local<br/>Gopher Way + local outdoor connectors<br/>each ≤ maxOutdoorDistanceMeters]
  B1 -- found --> R2[gopher-way-with-outdoor-connector<br/>or outdoor-only]
  B1 -- no-path --> C{outdoorRouting configured?}
  C -- yes --> C1[Stage 3 hybrid-provider<br/>provider walks the endpoint side]
  C -- no --> D
  C1 -- found --> R2
  C1 -- no-path --> D
  B -- no --> D{allowFullExternalFallback?}
  D -- yes --> D1[Stage 4 full-external-fallback<br/>provider chain + local OSM]
  D1 -- found --> R4[full-external-fallback<br/>+ no-gopher-way warning]
  D1 -- all fail --> PE[status: provider-error]
  D -- no --> NR[status: no-route + reasons]
```

| Stage (`stage`) | What it does | `outcome` |
|---|---|---|
| `gopher-way-only` | Searches the Gopher Way network only, with no outdoor connections. Skipped when `preferGopherWay: false` or when an endpoint snapped to an outdoor node | `found` / `no-path` / `skipped` |
| `hybrid-local` | Allows walking on outdoor OpenStreetMap paths between Gopher Way access points, each outdoor walk at most `maxOutdoorDistanceMeters`. Skipped when `allowOutdoorFallback: false` | `found` / `no-path` / `skipped` |
| `hybrid-provider` | Uses `providers.outdoorRouting` for the outdoor part between an endpoint and nearby Gopher Way access points. Skipped when no provider is configured | `found` / `no-path` / `skipped` |
| `full-external-fallback` | Runs **only** with `allowFullExternalFallback: true`: hands the whole route to the provider chain, which always ends with the local OSM provider | `found` (`note` is the provider ID) / `error` / `skipped` |

`route.stages` records each stage in the order it ran, with an English `note`. On success, `stages` stops at the stage that succeeded.

## The four route strategies {#strategies}

| `routeStrategy` | Meaning | The UI should |
|---|---|---|
| `gopher-way-only` | Gopher Way the whole way (plus connections inside Gopher Way buildings) | Show it normally |
| `gopher-way-with-outdoor-connector` | Gopher Way plus one or more short outdoor walks | Make the length and position of the outdoor parts stand out |
| `outdoor-only` | A stage 2 / 3 route with no Gopher Way part (for example two neighbouring buildings off the Gopher Way) | Say "this route does not use the Gopher Way" |
| `full-external-fallback` | A complete outdoor route from a provider or local OSM | **Must** warn clearly that it is not a Gopher Way route; it has a `no-gopher-way` warning |
| `none` | No route (`status !== 'success'`) | Show the error and the `reasons` |

> [!NOTE]
> Stage names and strategy names overlap but mean different things. The `hybrid-local` stage can produce the `gopher-way-with-outdoor-connector` or `outdoor-only` strategy; the `gopher-way-only` stage usually produces the strategy of the same name. The UI should show `routeStrategy`; use `stages` to explain why a route is not pure Gopher Way.

## Preferences {#preferences}

`HybridRoutePreferences`. The defaults come from the exported, frozen constant `DEFAULT_HYBRID_ROUTE_PREFERENCES`:

| Field | Default | Effect |
|---|---|---|
| `preferGopherWay` | `true` | Try pure Gopher Way first; `false` skips stage 1 |
| `allowOutdoorFallback` | `true` | Allow short outdoor walks between Gopher Way access points (stages 2 and 3) |
| `allowFullExternalFallback` | `false` | Allow the complete outdoor route of stage 4 |
| `maxOutdoorDistanceMeters` | `350` | The limit for **each** outdoor walk in metres, not for all outdoor walking together |
| `requireAccessible` | `false` | Accessibility: no stairs and no `accessible: false` edges |
| `allowUnknownAccessibility` | `true` | With `requireAccessible`: edges with `accessible: 'unknown'` may still be used (**a data rule**) |
| `avoidStairs` | `false` | No stairs (including outdoor `highway=steps`) |
| `avoidElevators` | `false` | No elevators |
| `preferIndoor` | `true` | Outdoor edge cost × 1.5 |
| `avoidFloorChanges` | `false` | Adds 120 seconds of cost per floor change |
| `avoidClosedSegments` | `true` | No closed or partly closed segments; with `false` they are allowed, at +900 s cost for closed and +300 s for restricted |
| `allowUnknownConnections` | `false` | Allow placeholder connections with `connectionConfidence: 'unknown'` (the 0.15.1 data has none) |
| `preferShortestDistance` | `false` | Cost by distance instead of time |
| `preferShortestTime` | `true` | Cost by estimated time |

`resolvePreferences(request)` returns the full merged preferences:

1. `{ ...DEFAULT_HYBRID_ROUTE_PREFERENCES, ...request.preferences }`;
2. `allowOutdoorConnector`, when present, overrides `allowOutdoorFallback`; `allowFullExternalFallback`, when present, overrides the preference of the same name;
3. With `preferShortestDistance: true` and no explicit `preferShortestTime`, `preferShortestTime` becomes `false`.

```ts
import { resolvePreferences } from 'umn-campus-map/routing';

const prefs = resolvePreferences({
	origin: { buildingId: '01-165' },
	destination: { buildingId: '01-152' },
	preferences: { preferShortestDistance: true }
});
console.log(prefs.preferShortestTime, prefs.maxOutdoorDistanceMeters); // false 350
```

> [!DANGER]
> **`requireAccessible: true` does not guarantee accessibility.** The default `allowUnknownAccessibility: true` keeps `unknown` edges in use (in 0.15.1, 884 edges have unknown accessibility and only 774 are `true`). The result carries an `unknown-accessibility` warning, which the UI must show. To use only edges known to be accessible, also set `allowUnknownAccessibility: false`. With the 0.15.1 data that gives `no-route` for many origin–destination pairs, and `reasons` says a route exists if edges with unknown accessibility are allowed.

### Cost rules {#costs}

| Rule | Value | Source |
|---|---|---|
| Base cost | Estimated seconds (`preferShortestTime`) or metres (`preferShortestDistance` without time) | `edgeCost` |
| Outdoor edges | × 1.5 (`preferIndoor`) | `OUTDOOR_COST_FACTOR` |
| Each outdoor connector | + 30 | `CONNECTOR_PENALTY` |
| Floor change | + 120 (`avoidFloorChanges`; 60 each for entering and leaving a transition node) | `FLOOR_CHANGE_PENALTY` |
| Stairs | + 10 (always) | `STAIRS_PENALTY` |
| Closed segment | + 900 (only with `avoidClosedSegments: false`) | `CLOSED_PENALTY` |
| Restricted segment | + 300 (only with `avoidClosedSegments: false`) | `RESTRICTED_PENALTY` |
| Edge with no time estimate | Length / 1.2 m/s | `edgeSeconds` |

These constants are not exported; they are listed here to explain how routes are chosen. Times are estimates, not official walking times.

## Outdoor connectors and the outdoor distance limit {#outdoor-connector}

- Stage 2 looks for outdoor connectors only on the **local outdoor network** (the bundled OpenStreetMap walking paths). It needs no network request and no API key.
- Every outdoor connector is limited by `maxOutdoorDistanceMeters`. The Barn → Centennial Hall with the default 350 m has two outdoor connectors, 171 m and 291 m (`summary.longestOutdoorMeters` is 290.9), 988 m in total. Measured with the 0.15.1 data at different limits:

| `maxOutdoorDistanceMeters` | Result |
|---|---|
| 350 (default) | `gopher-way-with-outdoor-connector`, 988 m, longest outdoor part 290.9 m |
| 250 / 200 | `gopher-way-with-outdoor-connector`, 1052.8 m, longest outdoor part 176 m (another pair of access points) |
| 100 | `no-route`; `reasons` includes `A route exists if you allow outdoor walks up to 200 m.` |
| 0 | `no-route`: both ends are buildings off the Gopher Way, so no Gopher Way access point can be reached |

- A UI slider from 0 to 1000 m in 25 m steps, defaulting to 350, works well, with the current route's longest outdoor part shown next to it.
- `findNearbyGopherWayAccessPoints(graph, endpoint, { limit?, maxDistanceMeters?, preferences? })` returns the usable Gopher Way access points near an endpoint, sorted by **walking distance along outdoor paths** (not straight-line distance). Use it to show the user where the nearest Gopher Way entrance is:

```ts
import { findNearbyGopherWayAccessPoints, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const nearby = findNearbyGopherWayAccessPoints(graph, { buildingId: '01-050' }, { limit: 3 });
for (const entrance of nearby) {
	console.log(entrance.buildingName, entrance.walkingDistanceMeters, entrance.straightDistanceMeters, entrance.accessible);
}
// University Avenue Ramp 170.5 136.7 true
// University Avenue Ramp 251.7 97.8 true
// McNamara Alumni Ctr 273 182.7 true
```

Note that the second access point is only 97.8 m away in a straight line but 251.7 m along the paths. That is why the list is not sorted by straight-line distance.

## Full outdoor fallback {#full-external-fallback}

`allowFullExternalFallback` **defaults to `false`**. Set it to `true` only when the user explicitly chooses "allow a full outdoor route", and do not store it as a default preference.

| | `outdoor-connector` (stages 2 / 3) | `full-external-fallback` (stage 4) |
|---|---|---|
| Uses the Gopher Way | Yes; outdoor parts only connect | **No** |
| Length of outdoor parts | Each ≤ `maxOutdoorDistanceMeters` | No limit |
| Leg `mode` | `outdoor-connector` | `outdoor-walk` |
| Allowed by default | Yes | No |
| Warnings | `outdoor-rule` and others | Also `no-gopher-way` |

Example: `02-322` on the St. Paul campus → Keller Hall (`01-165`). There is no Gopher Way between them and no short connection:

```ts
import { loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const strict = await planHybridRoute({ graph, origin: { buildingId: '02-322' }, destination: { buildingId: '01-165' } });
console.log(strict.status, strict.reasons);
// no-route ['A full outdoor route is not allowed (allowFullExternalFallback: false).']

const fallback = await planHybridRoute({
	graph,
	origin: { buildingId: '02-322' },
	destination: { buildingId: '01-165' },
	allowFullExternalFallback: true
});
console.log(fallback.routeStrategy, Math.round(fallback.distanceMeters), fallback.providerIds);
// full-external-fallback 4826 ['local-osm']
console.log(fallback.warnings.map((w) => w.code));
// ['no-gopher-way', 'estimated-times', 'outdoor-stairs', 'outdoor-rule', 'snap-distance']
```

The stage 4 provider chain is `[...providers.outdoorRouting, local OSM]`. The caller's remote providers are tried first; a failure records a `provider-error` warning and the next one is tried, and local OSM is always last. If they all fail, `status` is `'provider-error'`.

## When there is no route {#no-route}

With `status` `no-route`, `reasons` holds English explanations (the same as data in `reasonDetails`; see [Steps as data](route-results#directions)), which may include:

| Sentence in `reasons` | Meaning |
|---|---|
| `No usable Gopher Way entrance can be reached within N m of outdoor walking from the origin.` | No usable Gopher Way access point within N m of the origin |
| `… from the destination.` | The same for the destination |
| `Outdoor connectors are not allowed (allowOutdoorFallback: false).` | Outdoor connectors are turned off |
| `A full outdoor route is not allowed (allowFullExternalFallback: false).` | A full outdoor route is not allowed |
| `A route exists if you allow edges whose accessibility is unknown.` | Relaxing this gives a route |
| `A route exists if you drop the accessibility requirement.` | Same |
| `A route exists if you allow closed or partly closed segments.` | Same |
| `A route exists if you allow placeholder connections.` | Same |
| `A route exists if you allow stairs.` / `… allow elevators.` | Same |
| `A route exists if you allow outdoor walks up to 2N m.` | Doubling the outdoor limit gives a route |
| `A route exists if you allow short outdoor connectors.` | Turning on outdoor connectors gives a route |

UI suggestion: turn the "a route exists if" sentences into buttons (such as "allow outdoor walks up to 700 m") that plan again with the new preference. **Never relax** the accessibility requirement automatically.

## Related functions {#related}

| Function | Notes |
|---|---|
| `planGopherWayRoute(graph, origin, destination, preferences?, options?)` | **Synchronous**; runs stage 1 only and uses no provider. Good for "can the Gopher Way alone get there?". Keller Hall → Williamson Hall: `gopher-way-only`, 434 m. An invalid endpoint gives `invalid-input` (without the `origin: ` prefix in `error.message`). |
| `createFallbackRoutePlanner(options)` | Returns `{ graph(), plan(request) }`, fixing `graph`, `providers`, default preferences and `buildingName`; each `plan` merges the request's preferences. Good for reuse on a server or in a store. |
| `getRouteInstructions(route)` | The `instructions` (English) of all legs in one array; for `full-external-fallback` the first line is `This route does not use the Gopher Way indoor network.`; on failure it is `[error.message]`. For other languages, `getRouteDirections(route)` gives the steps as data. |
| `validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters? })` | Checks a result: every edge exists, closed edges are not shown as something else, unknown accessibility is flagged, outdoor parts come from the network or a named provider, external straight lines over 40 m are rejected, and outdoor connectors stay within the limit. Returns a `ValidationReport` (`warnings` is always empty). |
| `combineRouteLegs(legs, options)` | Combines several `PlannedRouteLeg`s into one `PlannedRoute` (for assembling routes yourself; rarely needed). |

## Try it on this page {#demo}

This is the embedded interactive demo, from The Barn to Centennial Hall by default. Change the preferences or turn on "allow a full outdoor route" and watch how `stages`, `routeStrategy` and the warnings change. The full version is the [interactive route demo](demo).

<div data-embed="route-demo"></div>
