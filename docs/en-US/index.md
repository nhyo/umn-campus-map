---
title: Overview
description: Technical documentation for umn-campus-map 0.8.0 — Gopher Way-first campus walking routes, the data, the API, the limits and the smallest working setup.
sources:
  - README.md
  - DATA_SOURCES.md
  - src/lib/routing.ts
---

# UMN-Campus-Map-Project-Integration-Technical-Documentation

[umn-campus-map](https://github.com/nhyo/umn-campus-map) **0.8.0** is a campus map data and walking route library. It bundles buildings, the Gopher Way and an outdoor walking network for UMN Twin Cities, and provides search, route planning, position matching and a map component. These docs explain which data to load, which functions to call, how to handle what they return, and which jobs stay with the app that uses it. Every API, field and default here was checked against the `v0.8.0` source and the bundled data. Where the README says something different, the page concerned points it out.

> [!WARNING]
> Routes planned by umn-campus-map are **not official routes**, **not an accessibility guarantee**, **not a safety guarantee**, and **not a live door, access or construction system**. Times are estimates. `unknown` does not mean passable. Your interface must show every route's `warnings`; see [Errors, warnings and limits](errors).

## Scope {#scope}

| Covered | Not covered |
|---|---|
| UMN Twin Cities: Minneapolis East Bank, West Bank (site `01`) and St. Paul (site `02`) | Other campuses; city navigation off campus |
| Search over the 304 buildings that can be a start or end point (88 of them are on the Gopher Way) | Room numbers or classroom-level indoor navigation |
| Buildings, floors (Gopher Way floors only), entrances, Gopher Way nodes and coordinates as endpoints | Working out the floor from GPS |
| Gopher Way first; the nearest access point plus a short walk outside; a full outdoor route only when explicitly allowed | Live closures, construction, door access and opening hours |
| Accessible routes, avoiding stairs, avoiding elevators, preferring indoors, a cap on outdoor walking | Accessibility certification; weather and traffic |
| Matching the device position to the route, off-route detection, rerouting | Background navigation, spoken directions |
| The contracts for favourites, history, preferences and live status providers | Accounts and server-side storage (the app builds these) |

## How to read these docs {#how-to-read}

1. Start with [Getting started](getting-started): installing, the import entry points and a first route.
2. Then read [Core interfaces](core-api): the input and output of the six most used interfaces, and a wrapper file you can copy as it is.
3. For a full interface, read [Integration architecture](architecture): what the app does, what the library does, and a suggested split into modules.
4. While building pages, use [Gopher Way-first hybrid routing](hybrid-routing), [Route results on the map](route-results) and [CampusMap integration](campus-map).
5. Before release, go through [Errors, warnings and limits](errors), [Testing strategy](testing) and the [Release checklist](checklist).
6. To see it working first, open the [interactive route demo](demo). It uses only the bundled data and needs no API key.

## 中文 / English switch {#language}

- The **中文 / English** button at the top right switches language. Chinese pages live under `/docs/zh-CN/...` and English pages under `/docs/en-US/...`, one for one.
- Switching keeps the current page, the section you are reading (its anchor) and an open search (`?q=`).
- The choice is stored in `localStorage` and in a cookie named `docs-lang`. Opening `/docs` takes you to the language you used last, and reloading keeps it.
- The Chinese and English pages are separate Markdown sources (`docs/zh-CN/*.md` and `docs/en-US/*.md`), written on their own rather than translated by the browser. Function, type and field names, code and commands are identical in both.
- If a page exists in only one language, the sidebar marks it, and the page shows a "not translated yet" note above the text in the other language.

## The architecture in one picture {#at-a-glance}

```mermaid
flowchart LR
  subgraph P[Your app]
    UI[Pages and components] --> M[src/lib/map/*]
  end
  subgraph L[umn-campus-map 0.8.0]
    R[umn-campus-map/routing] --> D[(Bundled route data)]
    C[CampusMap component]
    G[umn-campus-map/gopher-way-data] --> GD[(Gopher Way layers)]
  end
  M --> R
  UI --> C
  C --> G
  M -. optional .-> S[Your backend proxy] -. API Key .-> X[External routing / search / status services]
```

## The smallest integration {#minimal-integration}

With the bundled data only and no outside services, this is all the code you need. The input and output of each interface are in [Core interfaces](core-api); full examples are in [End-to-end examples](examples).

```ts
import { getRouteInstructions, loadRouteGraph, planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

// 1. Load the route graph once per page session; drop it on failure so the next call retries.
let graphPromise: Promise<RouteGraph> | null = null;
export const getGraph = () =>
	(graphPromise ??= loadRouteGraph().catch((error: unknown) => {
		graphPromise = null;
		throw error;
	}));

// 2. Plan: Gopher Way first, short outdoor connectors, no full outdoor fallback by default.
export async function planBetween(originBuildingId: string, destinationBuildingId: string) {
	const graph = await getGraph();
	const route = await planHybridRoute({
		graph,
		origin: { buildingId: originBuildingId },
		destination: { buildingId: destinationBuildingId },
		allowFullExternalFallback: false
	});
	if (route.status !== 'success') {
		// 3. No route: show route.error and route.reasons, not an empty map.
		return { ok: false as const, message: route.error?.message ?? 'No route', reasons: route.reasons ?? [] };
	}
	// 4. A route: show strategy, distance, warnings and steps; pass it to <CampusMap plannedRoute={route} />.
	return { ok: true as const, route, lines: getRouteInstructions(route) };
}
```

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

## Versions {#versions}

| Item | Value |
|---|---|
| Library | `umn-campus-map@0.13.0` (Git tag `v0.13.0`) |
| Route data | `version: 1.0.0` in `manifest.json`, `generatedAt: 2026-12-03T10:27:10.119Z` |
| Documentation | Same version as the library, released with the website |

The version button at the top of every page shows the same values. They are read at build time from this repository's `package.json` and `src/lib/data/routing/manifest.json`. The "Source" links at the bottom of each page point to the files at the `v0.8.0` tag on GitHub.
