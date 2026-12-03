---
title: Project integration checklist
description: Go through it before release — data, endpoints, planning, showing results, the map, device location and personal data — with the full integration flowchart.
sources:
  - src/lib/routing.ts
  - src/lib/CampusMap.svelte
---

# Project integration checklist

## Integration flow {#flow}

```mermaid
flowchart TD
  A[User opens the route feature] --> B[getRouteGraph<br/>cached loadRouteGraph]
  B -- fails --> B1[data-load-error<br/>show retry]
  B --> C[Search buildings<br/>createLocalBuildingSearchProvider + graph]
  C --> D[searchResultToEndpoint<br/>+ Gopher Way floor the user chose]
  D --> E[resolveRouteEndpoint pre-check<br/>origin / destination]
  E -- EndpointError --> E1[origin-not-found /<br/>destination-not-found]
  E --> F[planHybridRoute<br/>allowFullExternalFallback: false]
  F -- invalid-input --> F1[invalid-input]
  F -- no-route --> F2[no-path<br/>show reasons and relaxations]
  F2 -. user explicitly allows .-> F3[planHybridRoute<br/>allowFullExternalFallback: true]
  F3 --> G
  F -- provider-error --> F4[provider-error]
  F -- success --> G[validatePlannedRoute]
  G --> H[Show strategy, distance, about N min,<br/>legs, transitions, warnings]
  H --> I[CampusMap plannedRoute]
  I --> J{Start navigation?}
  J -- yes --> K[watchPosition + throttling]
  K --> L[matchPositionToRoute]
  L -- stays off route --> F
  H --> M[Save request and preferences<br/>not geometry]
```

## 1. Data {#data}

- [ ] `umn-campus-map@0.8.0` is installed from the GitHub Release tgz (not a `github:` address).
- [ ] The route graph loads once per page session; the Promise is cached; a failure clears the cache and can be retried.
- [ ] Route data loads when the user opens the route feature, not in every page's `load` function.
- [ ] Planning always passes `graph` explicitly.
- [ ] Self-hosted data: all 9 files come from one version, and the folder name includes the version.
- [ ] CI runs `validateRouteData` and `ok` is `true`.
- [ ] The page shows the data version (`manifest.version`) and the status date.
- [ ] Nothing in `node_modules/umn-campus-map` has been edited, data or code.

## 2. Endpoints {#endpoints}

- [ ] Building endpoints use `{ buildingId }`, not the building's centre coordinates.
- [ ] Search results go through `searchResultToEndpoint`; a result's `lat` / `lng` is never used as an endpoint.
- [ ] The floor picker lists only the building's Gopher Way floors; buildings off the Gopher Way show no floor picker.
- [ ] Origin and destination are pre-checked separately before planning, and errors are marked on the matching input.
- [ ] Endpoint errors are recognized with `instanceof EndpointError` or `code`, not `error.name`, and messages are not parsed.
- [ ] Coordinate endpoints (the current position) handle `point-off-network` and `snap-distance`.

## 3. Planning {#planning}

- [ ] One module alone calls `planHybridRoute` and returns unified result / error categories.
- [ ] `allowFullExternalFallback` defaults to `false`, is only turned on by an explicit user action, and is not stored as a default preference.
- [ ] The preference form's defaults come from `DEFAULT_HYBRID_ROUTE_PREFERENCES`.
- [ ] The maximum outdoor distance means "each outdoor walk", and the interface says so.
- [ ] The `requireAccessible` option explains that `unknown` is used by default, and an "only confirmed accessible segments" option (`allowUnknownAccessibility: false`) is offered.
- [ ] `no-route` shows `reasons`; "a route exists if" suggestions are buttons; accessibility requirements are never relaxed automatically.
- [ ] In development, `validatePlannedRoute` runs on every route with the same parameters as planning.
- [ ] External providers only point at the project backend; API keys are not in front-end code; `fetcher` sets a timeout.

## 4. Showing results {#results}

- [ ] `routeStrategy` is shown, with a prominent notice for `full-external-fallback` and `outdoor-only`.
- [ ] Times read "about N minutes" and are labelled as estimates.
- [ ] The Gopher Way share, total outdoor length and longest outdoor part are shown.
- [ ] Each leg has its type colour (`ROUTE_MODE_COLORS`), length and instruction; instructions in the page's language come from the project.
- [ ] Transitions are shown: elevators, stairs, floor name changes, entering and leaving buildings.
- [ ] Every warning is shown (at least `unknown-accessibility`, `card-access-unknown`, `assumed-open`, `no-gopher-way`, `stale-status`), none hidden for being `severity: 'info'`.
- [ ] Every `unknown` is shown as "unknown", never as "yes" or "no".
- [ ] Routes are never described as official routes or as accessibility or safety guarantees.

## 5. The map {#map}

- [ ] The parent of `CampusMap` has an explicit height.
- [ ] `gopherWaySources={bundledGopherWaySources}` (or self-hosted URLs) is passed.
- [ ] Only successful routes are passed to `plannedRoute`; `null` clears the route.
- [ ] Clicking a leg or step highlights it with `activeRouteEdgeIds`.
- [ ] The map's `label` is in the page's language.
- [ ] On mobile, `focusPadding` keeps clear of panels.
- [ ] The team knows the base map uses public OpenStreetMap tiles (network required, usage policy applies).

## 6. Device location {#device}

- [ ] Location permission is requested only after the user clicks; if denied, the location can be picked by hand.
- [ ] Position updates are throttled; leaving the route must last a while before rerouting; rerouting has a cooldown.
- [ ] Indoors, a manual "building + floor" picker writes `DevicePosition.floor` / `buildingId`.
- [ ] The accuracy is shown; `confidence` `low` / `unknown` is flagged as imprecise.
- [ ] `clearWatch` runs when navigation ends or the page is left.
- [ ] Rerouting keeps the original preferences and fallback choice.

## 7. Personal data {#personal-data}

- [ ] Saved routes store endpoints and preferences, not a `PlannedRoute`'s geometry or edge IDs.
- [ ] The data version is stored, and a different version on opening is pointed out.
- [ ] Opening a saved route plans again; on failure the user is asked to pick again, and nothing is silently deleted.
- [ ] History has a limit and can be cleared.
- [ ] No continuous position trail is stored.
- [ ] A failed `localStorage` write (private mode, quota) does not break anything.
