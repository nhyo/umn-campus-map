---
title: Integration architecture
description: Where the app's responsibilities end and umn-campus-map's begin, the suggested folder layout, and what each module does.
sources:
  - src/lib/routing.ts
  - src/lib/CampusMap.svelte
  - src/site/DirectionsPanel.svelte
---

# Integration architecture

## Data generation and application relationship {#data-generation}

The UMN data in `umn-campus-map` is generated with the UMN preset of [`campus-map-builder`](https://github.com/nhyo/campus-map-builder). The builder fetches raw data from UMN's official map services and OpenStreetMap, maps fields, normalizes geometries, builds the routing graph, and validates it. This project stores and releases the generated data, while its components and online map load, plan with, and display it.

The online map is therefore an example application of UMN data processed by the builder. The builder owns the “raw data → normalized data” step; this project owns the “normalized data → map components and online map” step.

## Who does what {#responsibilities}

The library only goes from data to a graph, to a route, to drawing it. Users, storage, secrets, scheduling and the interface belong to the app that uses it. Do not patch the library's internals. When you need different behaviour, handle it in your own wrapper modules or ask for a new library release.

| The app | The library |
|---|---|
| User input and UI state (origin, destination, floors, preferences, loading and error states) | Parsing data and building the graph (`loadRouteGraph`, `parseRouteData`, `buildRouteGraph`) |
| Favourite places, saved routes and history | Gopher Way-first planning (the four stages of `planHybridRoute`) |
| Browser location permission, `watchPosition`, throttling | Modelling entrances, elevators, stairs and floor changes (bundled data and data rules) |
| API keys and backend proxies | Route results, legs, transitions and warnings (`PlannedRoute`) |
| Scheduling live status refreshes (when to call a status provider) | Merging statuses (`applyRouteStatuses`) and judging freshness |
| The navigation UI and when to reroute | Matching a position to a route and the basic reroute check (`matchPositionToRoute().shouldReroute`) |
| Localized interface text (the library's instruction and warning text is English only; for the data behind it see [Route results](route-results#directions)) | The props `CampusMap` uses to draw route layers |
| Showing `unknown` as "unknown" and showing warnings to the user | Marking `unknown`, `inferred` and values set by data rules in the results |

## Suggested layout {#layout}

```text
src/lib/map/
  route-data.ts          Load and cache the RouteGraph; self-hosted sources; retry after a failed load
  route-endpoints.ts     Building list, Gopher Way floors, building search, search result → endpoint, endpoint pre-check
  route-planner.ts       The one planning entry: resolve endpoints → planHybridRoute → validatePlannedRoute → error categories
  route-status.ts        Status provider chain (remote → bundled snapshot) and scheduled refresh
  location-tracker.ts    watchPosition, throttling, off-route duration, reroute cooldown
  route-storage.ts       Favourites, saved routes, history, preferences (stores requests, not route geometry)
  route-format.ts        Distance/time formats, strategy/leg/stage labels, warning advice, localized instructions
  map-picker.ts          Picking places on the map and the building under a click (not in the library; attached through `onMapReady`)
  route-link.ts          Route links: the form's values ↔ the part of the address after `#` (not sent to the server)
src/lib/components/
  BuildingSearch.svelte  Search box: local exact/fuzzy search + optional remote search
  RoutePlanner.svelte    Origin, destination, floors, preferences, full fallback switch
  RouteSummary.svelte    Strategy, distance, time, stages, legs, transitions, warnings, no-route reasons
  DeviceNavigation.svelte Device location, simulated positions, off-route prompt, rerouting
  SavedRoutes.svelte     Favourites and history
```

> [!TIP]
> This website's repository contains an implementation of these modules: `src/site/map/*.ts` and `src/site/components/*.svelte`. The [route demo](demo) is built from them. You can copy them into your app; change the import paths as described in [Docs site](docs-site#imports).

## Modules {#modules}

### route-data.ts {#route-data}

- Exports `getRouteGraph({ sources?, signal? })`. The first call starts loading and later calls share the same Promise. A failed or aborted load clears the cache, so the next call tries again.
- Exports `gopherWayOnlySources()`: the sources without `outdoorNetwork`, about 2.8 MB less to download when you only plan Gopher Way routes.
- Exports `RouteDataError` (`code: 'data-load-error'`), which a page uses to show "the data could not be loaded, retry".
- See [Data loading and caching](data-loading).

### route-endpoints.ts {#route-endpoints}

- `routableBuildings(graph)`: buildings that can be an origin or destination (`gopherWay` is true, or the building has entrance nodes).
- `gopherWayFloors(graph, buildingId)`: only these floors can be passed as `floor`; buildings off the Gopher Way have no floors to pick.
- `createBuildingSearch(graph, { index, aliases, remote })`: local search with an optional remote search as a fallback.
- `endpointFromSearch(result, floor)` and `checkEndpoint(graph, endpoint)`: see [Building search](search) and [Endpoint resolution](endpoints).

### route-planner.ts {#route-planner}

- `planRouteForUi(graph, request)` resolves the origin and the destination separately first, which gives `origin-not-found` / `destination-not-found`. It then calls `planHybridRoute`, calls `validatePlannedRoute` on success, and returns either `{ kind: 'route' }` or `{ kind: 'error', category }`.
- It never throws for routing problems, so a page handles exactly two outcomes.
- See [Errors, warnings and limits](errors#categories).

### route-status.ts {#route-status}

- `createStatusProvider(graph, remoteEndpoint?)`: "remote, then the bundled snapshot" when you have your own status API, otherwise the bundled snapshot alone.
- `refreshRouteStatuses(graph, provider)`: call it on a schedule. It returns a new graph with the statuses applied, or on failure the original graph and a `stale-status` warning.
- See [Route status](route-status).

### location-tracker.ts {#location-tracker}

- `startLocationTracking(options)` wraps `navigator.geolocation.watchPosition` and returns a stop function.
- `createRouteFollower(options)` holds the decision logic without browser APIs, so it can be unit tested. The demo's "simulated position" uses it too.
- See [Device location and rerouting](device-navigation).

### route-storage.ts {#route-storage}

- Stores the origin, destination and preferences, and plans again when a saved route is opened. It does not store a `PlannedRoute`'s geometry or edge IDs, which belong to one data version.
- `allowFullExternalFallback` is not stored as a default preference.
- See [Saved routes and personal data](personal-data).

### route-format.ts {#route-format}

- `formatDistance`, `formatDuration` (always says "about"), `STRATEGY_LABELS`, `LEG_LABELS`, `STAGE_LABELS`, `TRANSITION_LABELS`.
- `WARNING_ADVICE[lang][code]`: what each warning code means for the user.
- `legInstruction(leg, lang, namer)` writes an instruction from `leg.mode`, the floors and the buildings, because the library's `leg.instructions` are English only.

## Components {#components}

| Component | Inputs | Outputs / events | Does not |
|---|---|---|---|
| `BuildingSearch.svelte` | `provider`, `label` | `value: BuildingSearchResult`, `onSelect` | Build an endpoint itself |
| `RoutePlanner.svelte` | `graph`, `provider`; bindable origin, destination, floors and preferences | `onPlan(request: RoutePlanRequest)`, `onClear` | Call a planning function |
| `RouteSummary.svelte` | `outcome: RoutePlanOutcome`, `graph` | `onLegSelect(index)` | Change the route |
| `DeviceNavigation.svelte` | `graph`, `route` | Bindable `position` and `activeEdgeIds`; `onReroute(position)` | Plan again by itself |
| `SavedRoutes.svelte` | The current request and route, the data version | `onOpen(saved)` | Store geometry |

## Where state lives {#state}

| State | Kept in | Why |
|---|---|---|
| `RouteGraph` | A module-level cache (`route-data.ts`) | Large, loaded once, shared by every component |
| The graph with live statuses applied | The refresh result of `route-status.ts` | Refreshed on a schedule, not rebuilt for every plan |
| Origin, destination, preferences, current route | `$state` in the page component | Belongs to the current page |
| Current position and match | `DeviceNavigation` / the page | Only exists while navigating |
| Favourites and history | `route-storage.ts` (localStorage or a backend) | Lasts across sessions |
