---
title: Troubleshooting
description: Causes and fixes for common problems with installing, loading data, planning results, the map and device location.
sources:
  - package.json
  - src/lib/routing/loader.ts
  - src/lib/routing/hybrid-planner.ts
---

# Troubleshooting

## Installing and importing {#install}

| Symptom | Cause | Fix |
|---|---|---|
| `Cannot find module 'umn-campus-map/routing'`, or no `dist` | Installed with `github:nhyo/umn-campus-map`, which has no build output | Use the Release asset: `npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz` |
| `npm install umn-campus-map` gives 404 | The package is not published to the npm registry | Same as above |
| TypeScript cannot find the `geojson` types | `@types/geojson` is not installed | `npm install -D @types/geojson` |
| `$lib` does not resolve in SvelteKit (Kit 3) | Kit 3 uses `imports` in `package.json` | Use `#lib/*` subpath imports (how this website's repository does it: [Docs site](docs-site#imports)) |
| `CampusMap` reports runes errors | The app uses Svelte 4 | Svelte 5 is required |

## Loading data {#loading}

| Symptom | Cause | Fix |
|---|---|---|
| `Routing data request for … failed with status 404` | A wrong self-hosted path, or the deployment left out the data files of the build | Check the URL in the Network panel; make sure `build/_app/immutable/assets/` has the `.geojson` / `.json` files |
| `Unexpected token '<'` | The data URL returned HTML (an SPA's 404 fallback page) | Same; check the fallback rules of the CDN / static server |
| `fetch failed` / `not implemented... yet...` in Node | Node's `fetch` does not support `file://` | Pass a `fetch` that reads local files ([Getting started](getting-started#node)) |
| The first plan is slow | `loadRouteGraph()` is called for each plan, or `graph` is not passed and several modules load their own | Cache the graph; always pass `graph` |
| The page stutters while planning | `providers.routeStatus` is passed for every plan, rebuilding the whole graph | Refresh statuses on a schedule instead ([Route status](route-status#scheduled)) |

## Planning results {#results}

| Symptom | Cause | Fix |
|---|---|---|
| `invalid-input` with the message `origin: No building … in the routing data.` | The building ID is not in the route data (a typo, or an ID from outside the map data) | Take IDs from `graph.buildings` or search results |
| `floor-not-in-network` | A floor without Gopher Way nodes in that building was chosen | Offer only Gopher Way floors ([Endpoint resolution](endpoints#floors)) |
| Goes outdoors although there is a Gopher Way | A Gopher Way segment is unusable under the current preferences (closed, accessibility, avoiding elevators), or no pure Gopher Way route exists and the shortest combination includes an outdoor connector | Look at `stages`: `no-path` for `gopher-way-only` means the Gopher Way alone does not connect; narrow it down with `planGopherWayRoute` and `checkEdge` |
| `no-route` whose only reason is `A full outdoor route is not allowed` | No Gopher Way and no short connection between the two places (such as St. Paul ↔ Minneapolis) | Tell the user and offer an "allow a full outdoor route" option |
| Strict accessibility always gives `no-route` | Many edges have `unknown` accessibility in 0.15.1 | Explain the data limit; offer the lenient mode (with the `unknown-accessibility` warning shown) |
| The route is longer than expected | `preferIndoor` makes outdoor cost × 1.5; `maxOutdoorDistanceMeters` is too small; `avoidFloorChanges` | Adjust preferences; compare with `preferShortestDistance: true` |
| `validatePlannedRoute` reports `connector of … exceeds …` | Validation used a different `maxOutdoorDistanceMeters` than planning | Take the planning value from `resolvePreferences` |
| No results for a Chinese search | Local search only matches ASCII letters and digits | Map Chinese names to building IDs first, or write your own search provider |
| `buildingId` from `searchResultToEndpoint` is `undefined` | The result has an `accessPointId` | Expected: the endpoint resolves by the access point |

## The map {#map}

| Symptom | Cause | Fix |
|---|---|---|
| The map area has zero height | The parent has no height | Give the parent a height, or use `variant="card"` |
| The Gopher Way switch is grey | No `gopherWaySources` | Pass `bundledGopherWaySources` |
| The Gopher Way layers fail to load | The files return 404 | Same as for data loading; `onStatusChange` receives `error` |
| The route does not show | A failed route was passed, or the same object was modified | Pass only successful routes; every plan is a new object |
| Base map tiles do not show | Offline, or OSM tiles are blocked on the network | Use `tileUrl` for a tile service you can reach; the Gopher Way layers and the route still show |

## Device location {#location}

| Symptom | Cause | Fix |
|---|---|---|
| No location permission prompt | The page is not served over HTTPS | Use HTTPS or `localhost` |
| Indoors it keeps saying "off route" | Large GPS error | Normally `confidence` is `low` and `shouldReroute` is `false`; check that `accuracyMeters` is passed |
| Wrong floor indoors | GPS does not provide a floor | Let the user pick the floor and write it into `DevicePosition.floor` |
| Rerouting too often | No throttling or cooldown | See [Device location](device-navigation#throttle) |

## The docs site {#docs-site}

| Symptom | Fix |
|---|---|
| `npm run build` reports `404 /docs/…` | A navigation page is missing its Chinese or English Markdown; run `npm run check:docs` |
| The build reports `handleMissingId` | Markdown links to an anchor `#…` that does not exist; fix the link or the heading's `{#id}` |
| Code block type checks fail | `npm run check:snippets` names the file and line under `.snippets/`; mark fragments that cannot stand alone as `ts no-check` |
