---
title: Route results on the map
description: Every field of PlannedRoute, legs, transitions, the summary, the 20 warnings, and how to show them in the UI and on the map.
sources:
  - src/lib/routing/hybrid-types.ts
  - src/lib/routing/legs.ts
  - src/lib/route-layer.ts
---

# Route results on the map

## PlannedRoute {#planned-route}

| Field | Type | Notes |
|---|---|---|
| `id` | `string` | Such as `route-mx7g1hd4-1`; different for every plan; do not persist it |
| `status` | `'success' \| 'no-route' \| 'invalid-input' \| 'provider-error'` | Check this first |
| `origin` / `destination` | `HybridRouteEndpoint \| ResolvedRouteEndpoint` | The resolved endpoints on success (with a `label`) |
| `legs` | `PlannedRouteLeg[]` | The legs, see below; `[]` on failure |
| `geometry` | `LineString \| MultiLineString` | Geometry of the whole route (in walking direction) |
| `edgeIds` | `string[]` | Every edge used, in order; parts from an external provider have no edges |
| `distanceMeters` | `number` | Total length |
| `estimatedSeconds` | `number` | Time **estimated by the project** |
| `floors` | `string[]` | The `<buildingId>:<floor>` values passed through, in order |
| `transitions` | `RouteTransition[]` | Entering and leaving buildings, elevators, stairs, floor name changes |
| `warnings` | `RouteWarning[]` | Warnings for the whole route (deduplicated) |
| `routeStrategy` | `RouteStrategy \| 'none'` | See [Hybrid routing](hybrid-routing#strategies) |
| `providerIds` | `string[]` | Providers used, such as `['local-osm', 'local-gopher-way']` |
| `createdAt` | ISO time | When it was planned |
| `summary` | `PlannedRouteSummary` | See below |
| `stages` | `RouteStageResult[]` | The result of each planning stage |
| `reasons` | `string[]?` | On failure: why there is no route (English) |
| `error` | `{ code, message }?` | On failure: error code and message (English) |

The Barn → Centennial Hall (measured with 0.8.0): `distanceMeters` 988, `estimatedSeconds` 995.7, 13 legs, 47 edges, and `floors` `01-188:0B → 01-182:0B → 01-182:01 → name:Graduate Hotel:02 → 01-158:03 → 01-103:02`.

## Legs: PlannedRouteLeg {#legs}

| Field | Notes |
|---|---|
| `mode` | Display type, see the table below |
| `geometry` | Geometry of this leg |
| `distanceMeters`, `estimatedSeconds` | Length and estimated time (external legs use the provider's time) |
| `from`, `to` | `LegEndpoint`: `nodeId?`, `buildingId?`, `floor?`, `lat`, `lng`, `label?` |
| `edgeIds` | The edges of this leg; empty for an external leg |
| `providerId`, `source` | `local-gopher-way` / `local-osm` / an external provider ID; `'local' \| 'external'` |
| `buildingId`, `fromFloor`, `toFloor` | Building and floors of an indoor leg |
| `status` | The worst status in the leg (`closed` > `restricted` > `unknown` > `open`) |
| `segments` | `PlannedRouteSegment[]`: one per edge, `{ edgeId, geometry, status, lengthMeters, schematic? }`, for highlighting and clicking |
| `instructions` | Instruction text (**English**), such as `Take the elevator in McNamara Alumni Ctr from floor 0B to floor 01.` |
| `warnings` | Warnings that belong to this leg only |

### Leg types {#leg-modes}

| `mode` | Meaning | `ROUTE_MODE_COLORS` | `ROUTE_MODE_LABELS` |
|---|---|---|---|
| `gopher-way` | An official Gopher Way route segment | `#7a0019` | `Gopher Way` |
| `indoor-hallway` | A connection inside one building (a straight line; the actual way is not in the data) | `#a23b5c` | `Indoor hallway` |
| `entrance` | Between a building entrance and the Gopher Way (a straight line, inferred) | `#6b4fa0` | `Building entrance` |
| `outdoor-connector` | A short outdoor walk between Gopher Way access points | `#1d64d8` | `Short outdoor walk` |
| `outdoor-walk` | An outdoor route (`outdoor-only` or the full fallback) | `#1d64d8` | `Outdoor walk` |
| `stairs` | Stairs | `#b45309` | `Stairs` |
| `elevator` | Elevator | `#b45309` | `Elevator` |
| `floor-transition` | A floor transition (floor name change and the like) | `#b45309` | `Floor change` |

Import `ROUTE_MODE_COLORS` and `ROUTE_MODE_LABELS` from the root entry `umn-campus-map` (not `umn-campus-map/routing`). `CampusMap` draws with the same colours, so a project's legend and lists should use these two constants. The labels are English only; labels in other languages come from the project (`LEG_LABELS` in this site's `route-format.ts`).

## Transitions: RouteTransition {#transitions}

| `type` | Meaning | 0.8.0 example |
|---|---|---|
| `enter-building` | Entering a building through an entrance | Into University Avenue Ramp (`01-188`), floor `0B` |
| `exit-building` | Leaving a building through an entrance | Out of `01-103` |
| `elevator` | Taking an elevator | McNamara Alumni Ctr `0B → 01` |
| `stairs` | Taking stairs | — |
| `floor-name-change` | Same height, different floor codes in two buildings | Graduate Hotel `02 → 03` |
| `same-building` | The "connected inside the building" assumption | — |
| `unknown` | Passing a `transition:*` placeholder node | — |

Each has `nodeId?`, `buildingId?`, `fromFloor?`, `toFloor?`, `lat`, `lng` and `legIndex` (its position in `legs`). Mark them on the map or insert "take the elevator to floor 01" into the step list.

## Summary: PlannedRouteSummary {#summary}

| Field | The Barn → Centennial Hall |
|---|---|
| `gopherWayMeters` | 314.3 |
| `indoorMeters` | 110 (same-building and entrance connections) |
| `outdoorMeters` | 461.4 |
| `externalMeters` | 0 |
| `gopherWayShare` | 0.318 (shown as 32%) |
| `outdoorConnectors` | 2 |
| `floorChanges` | 2 |
| `longestOutdoorMeters` | 290.9 |

## Warnings: RouteWarning {#warnings}

Each warning is `{ code, severity: 'info' | 'warning' | 'error', message, edgeIds?, providerId? }`. `message` is English only; the UI should show its own text per `code` (`WARNING_ADVICE` in this site's `route-format.ts`).

| `code` | Meaning | Suggested UI text |
|---|---|---|
| `estimated-times` | Times are project estimates | "Times are estimates" |
| `status-unknown` | Some segments have an unknown status | "Whether some segments are open is unknown" |
| `assumed-open` | Assumed open under the project rules (no live statuses) | "Assumed open; no live opening information" |
| `restricted` | Passes a restricted segment | "Some segments are restricted and may be impassable" |
| `closed` | Passes a closed segment (only with `avoidClosedSegments: false`) | "The route passes a closed segment" |
| `inferred-connections` | Uses inferred connections | "Some connections are inferred from the data" |
| `unknown-connections` | Uses placeholder connections | "Some connections are unconfirmed" |
| `unknown-accessibility` | Some edges have unknown accessibility | "Accessibility of some segments is unknown" |
| `card-access-unknown` | Door / U Card access is unknown | "Some doors may need a U Card" |
| `same-building-assumption` | Assumes the parts of a building connect | "Assumed connected inside the building; the exact way is not in the data" |
| `schematic-geometry` | A line is straight between two points, not the actual path | "Straight lines on the map are only schematic" |
| `outdoor-rule` | Outdoor paths are treated as passable under the project rules | "Outdoor parts ignore weather, construction and traffic" |
| `outdoor-stairs` | There are steps outdoors | "The outdoor part has steps" |
| `direction-unknown` | Some edges have an unknown direction | "The direction of travel on some segments is unknown" |
| `snap-distance` | The distance from a coordinate endpoint to the network is not part of the route | "A short stretch between the start / end and the paths is not planned" |
| `synthetic-entrance` | Uses an assumed entrance | "The entrance position is assumed" |
| `external-provider` | A leg comes from an external provider | "Part of the route comes from an external service" |
| `no-gopher-way` | Full outdoor fallback, no Gopher Way | "This route does not use the Gopher Way" |
| `provider-error` | A provider failed (the next one was used) | "An external service failed; local data was used" |
| `stale-status` | Status data is stale, or live statuses could not be fetched | "Opening information may be out of date" |

The whole-route warnings for The Barn → Centennial Hall (all `info`): `estimated-times`, `schematic-geometry`, `outdoor-rule`, `assumed-open`, `inferred-connections`, `unknown-accessibility`, `card-access-unknown`, `same-building-assumption`.

> [!WARNING]
> Do not hide warnings because they are all `info`. `unknown-accessibility`, `card-access-unknown` and `assumed-open` all mean the route **might** not be passable. At the very least, list one sentence per warning code in the route summary; details can be collapsed.

## Showing a route in the UI {#ui}

Show at least:

1. The strategy (`routeStrategy`) and the Gopher Way share;
2. The total distance and "about N minutes";
3. Each leg: type (colour), length, instruction;
4. Transitions (elevators, stairs, entering and leaving buildings);
5. Warnings;
6. If `routeStrategy` is `full-external-fallback` or `outdoor-only`, a prominent "does not use the Gopher Way" at the top;
7. The data version (`graph.manifest.version`).

```svelte
<script lang="ts">
	import { ROUTE_MODE_COLORS } from 'umn-campus-map';
	import type { PlannedRoute } from 'umn-campus-map/routing';

	let { route }: { route: PlannedRoute } = $props();
	const minutes = $derived(Math.max(1, Math.round(route.estimatedSeconds / 60)));
</script>

{#if route.status === 'success'}
	<p>{Math.round(route.distanceMeters)} m · about {minutes} min · Gopher Way {Math.round(route.summary.gopherWayShare * 100)}%</p>
	<ol>
		{#each route.legs as leg, i (i)}
			<li style:border-left="4px solid {ROUTE_MODE_COLORS[leg.mode]}">
				{leg.mode} · {Math.round(leg.distanceMeters)} m · {leg.instructions.join(' ')}
			</li>
		{/each}
	</ol>
	<ul>
		{#each route.warnings as warning (warning.code)}
			<li>{warning.code}</li>
		{/each}
	</ul>
{:else}
	<p>{route.error?.message}</p>
	<ul>
		{#each route.reasons ?? [] as reason (reason)}
			<li>{reason}</li>
		{/each}
	</ul>
{/if}
```

This site's `RouteSummary.svelte` is the full version (Chinese and English labels, warning advice, clickable legs, stages, validation result).

## Showing it on the map {#map}

Hand the result to `CampusMap`:

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import type { PlannedRoute, PlannedRouteLeg } from 'umn-campus-map/routing';

	let { route }: { route: PlannedRoute | null } = $props();
	let activeEdgeIds = $state<string[]>([]);

	function selectLeg(leg: PlannedRouteLeg) {
		activeEdgeIds = leg.edgeIds;
	}
</script>

<div style="height: 60vh">
	<CampusMap
		variant="fill"
		gopherWaySources={bundledGopherWaySources}
		gopherWayMode
		plannedRoute={route}
		activeRouteEdgeIds={activeEdgeIds}
		onRouteEdgeClick={(_edgeId, leg) => selectLeg(leg)}
	/>
</div>
```

- The route is coloured by `mode`, with A / B markers and elevator / stairs icons; closed segments are marked in red.
- After a new route is drawn the map zooms to it (the same `route.id` does not zoom again).
- `activeRouteEdgeIds` highlights the current step; external legs have no edge IDs and cannot be highlighted this way.
- See [CampusMap integration](campus-map).

## Validating results {#validate}

In development and tests, call `validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters })` on every successful route. `maxOutdoorDistanceMeters` must be the value used for planning, or it reports false problems:

```ts
import { loadRouteGraph, planHybridRoute, validatePlannedRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
console.log(validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: 350 }).ok); // true
console.log(validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: 250 }).errors);
// [{ check: 'outdoor', message: 'connector of 290.9 m exceeds 250 m', id: 'leg 12' }]
```

## How long a result is valid {#lifecycle}

- A `PlannedRoute` belongs to **one data version and one set of statuses**. After the data, the statuses or the preferences change, plan again instead of editing the old result.
- Do not store a `PlannedRoute` (geometry, edge IDs) in a database. Store the origin, destination and preferences and plan again on opening; see [Saved routes and personal data](personal-data).
- `id` only means something within the current page session.
