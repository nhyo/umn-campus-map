---
title: Route graph and low-level planning
description: The RouteGraph structure, planRoute, checkEdge, neighbors, nearestNode, reachableFrom, isOutdoorEdge, and how they differ from planHybridRoute.
sources:
  - src/lib/routing/graph.ts
  - src/lib/routing/planner.ts
---

# Route graph and low-level planning

A project's route feature should use [`planHybridRoute`](hybrid-routing). The functions on this page sit one level below it. They are useful for checking data, debugging tools, reachability analysis, or features the library does not offer.

## RouteGraph {#route-graph}

`RouteGraph` extends `RouteData` (`manifest`, `nodes`, `edges`, `accessPoints`, `verticalConnectors`, `segmentAttributes`, `routeStatus`, `buildings?`) and adds these indexes:

| Field | Type | Contents |
|---|---|---|
| `nodeById` | `Map<string, RouteNode>` | Node ID → node |
| `edgeById` | `Map<string, RouteEdge>` | Edge ID → edge |
| `adjacency` | `Map<string, RouteStep[]>` | Node ID → the edges you can take from it; nodes without edges are **not** in this Map |
| `attributesBySegment` | `Map<string, SegmentAttributes>` | Segment ID → segment attributes |
| `statusByTarget` | `Map<string, RouteStatus>` | Status target ID → status |
| `connectorById` | `Map<string, VerticalConnector>` | Vertical connector ID → feature |
| `accessPointById` | `Map<string, AccessPoint>` | Access point ID → feature |

A `RouteStep` is `{ edge, to, reverse, directionKnown }`. `reverse` means walking the edge backwards; an edge with `direction: 'unknown'` appears in both directions with `directionKnown: false`.

> [!TIP]
> Treat a `RouteGraph` as **read-only**. To change statuses, get a new graph from `applyRouteStatuses()` (see [Route status](route-status)); to change edges, edit the `RouteData` and rebuild with `buildRouteGraph()`.

## checkEdge {#check-edge}

```ts
import { checkEdge, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const edge = graph.edges.find((e) => e.mode === 'stairs');
if (edge) {
	console.log(checkEdge(edge));
	// { usable: true, reasons: [...] }: reasons are caveats that do not block the edge
	console.log(checkEdge(edge, { accessibleOnly: true }));
	// { usable: false, reasons: ['stairs', …] }: reasons are what blocks it
}
```

| | |
|---|---|
| Purpose | Whether an edge can be used under some preferences, and why |
| Parameters | `edge: RouteEdge`, `preferences?: RoutePreferences` |
| Returns | `EdgeCheck`: `{ usable: boolean; reasons: string[] }`. When `usable` is false, `reasons` are what blocks it; otherwise they are things to note |
| Throws | Never |

`RoutePreferences` (the low-level preferences, **not** `HybridRoutePreferences`):

| Field | Default | Meaning |
|---|---|---|
| `accessibleOnly` | `false` | Only accessible edges: no stairs and no `accessible: false` |
| `allowUnknownAccessibility` | `true` | With `accessibleOnly`: `unknown` also counts as accessible (**a project rule**) |
| `allowInferredConnections` | `true` | Allow `inferred` connections (outdoor edges are not affected) |
| `allowUnknownConnections` | `false` | Allow `unknown` placeholder connections |
| `allowRestricted` | `false` | Allow `restricted` edges |
| `allowCardRequired` | `true` | Allow edges that need a U Card (0.8.0 has no edges known to need one) |
| `allowElevators` | `true` | Allow elevators |
| `allowStairs` | `true` | Allow stairs (ignored with `accessibleOnly`) |

The possible reasons: `closed`, `restricted`, `status unknown`, `connection unknown`, `connection inferred`, `elevator`, `stairs`, `not accessible`, `accessibility unknown`, `U Card required`, `card access unknown`, `direction unknown`. **A closed edge is never usable.**

## neighbors / reachableFrom {#neighbors}

```ts
import { loadRouteGraph, neighbors, reachableFrom } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const start = 'entrance:official:288';
const steps = neighbors(graph, start, { accessibleOnly: true });
console.log(steps.map((step) => `${step.edge.mode} → ${step.to}`));

const reachable = reachableFrom(graph, start, { accessibleOnly: true, allowUnknownAccessibility: false });
console.log(reachable.size);
```

- `neighbors(graph, nodeId, preferences?)`: the edges out of a node in `adjacency`, filtered by `checkEdge`. Returns `[]` for a node that does not exist.
- `reachableFrom(graph, start, preferences?)`: the set of reachable node IDs found breadth-first (including `start`). It answers "where can I get to from here with strict accessibility?".

## nearestNode {#nearest-node}

```ts
import { loadRouteGraph, nearestNode } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const hit = nearestNode(graph, 44.9745, -93.2327, (node) => node.type === 'entrance' && graph.adjacency.has(node.id));
console.log(hit?.node.id, hit?.distanceMeters);
```

- Parameters: `graph`, `lat`, `lng`, `filter?` (default: nodes that have edges).
- Returns `{ node, distanceMeters } | null`. The distance is a flat approximation, which is enough at campus scale.
- **There is no distance limit**; the caller decides whether `distanceMeters` is too far.
- It scans all 30,758 nodes. Do not call it on the whole graph for every GPS update; pass a filter at least.

## isOutdoorEdge {#is-outdoor-edge}

`isOutdoorEdge(edge)` returns `true` when `edge.mode` is `outdoor` or `outdoor-connection`. Project rule: outdoor OpenStreetMap paths have no restrictions, and `allowInferredConnections` does not apply to them.

## planRoute {#plan-route}

`planRoute` is the single-pass shortest path planner of earlier versions (still exported in 0.8.0). It has **no** staged Gopher Way-first logic and no outdoor distance limit.

```ts
import { loadRouteGraph, planRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const result = planRoute(graph, { buildingId: '01-165' }, { buildingId: '01-152' }, { accessibleOnly: true });
if (result.found) {
	console.log(Math.round(result.totalLengthMeters), result.legs.map((leg) => leg.kind));
	console.log(result.warnings); // plain-text notes (English)
} else {
	console.log(result.reason, result.message, result.relaxations?.map((r) => r.description));
}
```

| | |
|---|---|
| Parameters | `graph`, `origin: RouteEndpoint`, `destination: RouteEndpoint`, `preferences?: PlanRouteOptions` |
| Returns | `RouteResult = RouteFound \| RouteNotFound` (tell them apart by `found`) |
| Throws | Never; an endpoint that cannot be found gives `reason` `origin-not-found` / `destination-not-found`, and no path gives `no-path` |
| Extra `PlanRouteOptions` fields | `optimize` (`'time'` by default / `'distance'`), `requireKnownDirection`, `inferredPenaltySeconds`, `unknownAccessibilityPenaltySeconds`, `floorChangePenaltySeconds`, `maxSnapMeters` (default 75), `diagnose` (default `true`: with no route, relaxes preferences one at a time and reports them in `relaxations`) |

The key differences from `planHybridRoute`:

| | `planRoute` | `planHybridRoute` |
|---|---|---|
| Building endpoints | **Every** node of the building that has edges (entrances included), so it may walk straight out of an entrance | Gopher Way buildings use only Gopher Way nodes; other buildings use their entrances |
| Gopher Way first | No: shortest time or distance only | Yes: four stages |
| Outdoor distance limit | None | `maxOutdoorDistanceMeters` (default 350 m) |
| Result type | `RouteFound` (`steps`, legs with `kind`) | `PlannedRoute` (legs with `mode`, `warnings` objects, `summary`) |
| Can `CampusMap` draw it directly | No | Yes (`plannedRoute` prop) |
| Explaining no route | `relaxations` (structured) | `reasons` (text) |

For example, Keller Hall (`01-165`) → Williamson Hall (`01-152`): `planHybridRoute` returns a 434 m `gopher-way-only` route; `planRoute` returns a 449 m route out through an entrance and outdoors.

> [!IMPORTANT]
> The usual error categories `origin-not-found`, `destination-not-found` and `no-path` appear in the library **only** as `RouteNotFound.reason` of `planRoute`. `planHybridRoute` uses `status` (`invalid-input` / `no-route` / `provider-error`) and `error.code`. This site unifies the two in the project layer; see [Errors, warnings and limits](errors#categories).

## When to use the low-level functions {#when}

| Need | Use |
|---|---|
| Route planning on a page | `planHybridRoute`, not `planRoute` |
| "Can this entrance reach the Gopher Way without barriers?" | `reachableFrom` + `accessibleOnly` |
| Explaining in the route details why an edge was avoided | `checkEdge` |
| A point clicked on the map: find the nearest entrance | `nearestNode` + a filter |
| A data quality report | `validateRouteData` + going through `graph.edges` |
