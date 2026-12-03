---
title: Endpoint resolution
description: The five ways to write an origin or destination, the order they resolve in, floor limits, EndpointError codes and pre-checking.
sources:
  - src/lib/routing/endpoints.ts
  - src/lib/routing/hybrid-types.ts
---

# Endpoint resolution

## Ways to write an endpoint {#forms}

`origin`, `destination` and `waypoints` of `planHybridRoute` accept `HybridRouteEndpoint | string`. A string is the same as `{ nodeId }`.

| Form | Example | Resolves to | Good for |
|---|---|---|---|
| Node ID | `'entrance:official:288'` or `{ nodeId }` | That node | Debugging; a route node clicked on the map |
| Access point | `{ accessPointId: 'entrance:Accessible_Exterior_Entrances:288' }` | Its `graphNodeId`, or else its `connectedNodeId` | The user picked a particular entrance |
| Building | `{ buildingId: '01-050' }` | A Gopher Way building: all its Gopher Way nodes; otherwise all its entrance nodes | **The usual case** |
| Building + floor | `{ buildingId: '01-165', floor: '04' }` | The Gopher Way nodes on that floor | A given floor inside a Gopher Way building |
| Coordinates | `{ lat: 44.9745, lng: -93.2327 }` | The nearest **outdoor path node or entrance node** within 75 m | Device location; a point picked on the map |

**Resolution order**: `nodeId` → `accessPointId` → `buildingId` (+ `floor`) → `lat` / `lng`. If an object has several of these, only the first one present is used. One exception: with both `buildingId` and `lat`/`lng`, it still resolves as the building, and the coordinates only put the nodes closest to them first.

`label` is only used in instructions and result display; it does not affect resolution.

## resolveRouteEndpoint {#resolve}

```ts
import { loadRouteGraph, resolveRouteEndpoint } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const barn = resolveRouteEndpoint(graph, { buildingId: '01-050' });
console.log(barn.kind, barn.label, barn.onGopherWay, barn.nodeIds.length);
// building The Barn false 4 (four entrance nodes)

const point = resolveRouteEndpoint(graph, { lat: 44.9745, lng: -93.2327 });
console.log(point.kind, point.outdoorNodeId, point.snapDistanceMeters);
// point osm:1702073762 14.3
```

| | |
|---|---|
| Purpose | Resolve an endpoint to graph nodes before planning, so you know which side has a problem |
| Import | `import { resolveRouteEndpoint } from 'umn-campus-map/routing'` |
| Parameters | `graph: RouteGraph`, `endpoint: HybridRouteEndpoint \| string`, `options?: { maxSnapMeters?: number }` (default 75) |
| Returns | `ResolvedRouteEndpoint`: `kind` (`node` / `access-point` / `building` / `point`), `label`, `buildingId?`, `floor?`, `nodeIds`, `outdoorNodeId?`, `lat`, `lng`, `snapDistanceMeters?`, `onGopherWay` |
| Failure | Throws `EndpointError` (see below) |
| When to call | After the user picks an origin or destination; `planHybridRoute` also calls it internally |
| Wrap it? | Yes: wrap it as a `checkEndpoint` that does not throw (see below) |

About the return value:

- A coordinate endpoint has empty `nodeIds`, and `outdoorNodeId` is the outdoor node it snapped to (if the nearest node is an entrance, `nodeIds` holds that entrance).
- A coordinate endpoint's `lat` / `lng` are **the input coordinates themselves**, and `snapDistanceMeters` is the straight-line distance to the snapped node (rounded to 0.1 m). That distance is not part of the route; the result carries a `snap-distance` warning (from 1 m; with severity `warning` above 30 m).
- Coordinates **only snap to outdoor nodes and entrances**, never to indoor Gopher Way nodes: GPS cannot tell the floor.

## Floors {#floors}

- Only **Gopher Way buildings** accept a `floor`, and only floors where the building has Gopher Way nodes. Floor codes are local to each building (`02`, `0B`, `SB` …); the same code in two buildings does not mean the same height.
- Buildings off the Gopher Way have no indoor data and their floors are unknown: a `floor` is ignored and the route starts at their entrances.
- Listing the floors a building offers (this site's `route-endpoints.ts`):

```ts
import type { RouteGraph } from 'umn-campus-map/routing';

export function gopherWayFloors(graph: RouteGraph, buildingId: string): string[] {
	const floors = new Set<string>();
	for (const node of graph.nodes) {
		if (node.buildingId !== buildingId || !node.floor) continue;
		if (node.type === 'entrance' || node.type === 'outdoor') continue;
		if (!graph.adjacency.has(node.id)) continue;
		floors.add(node.floor);
	}
	return [...floors].sort();
}
```

To display a floor, use `floorLabel(code)` from the root entry `umn-campus-map`: numeric codes show as `Floor 4`, other codes as `Level 0B` (English only). Always pass the original code in endpoints.

## EndpointError {#endpoint-error}

When `resolveRouteEndpoint` cannot resolve an endpoint it throws an `EndpointError`, which has read-only `code` and `message`.

| `code` | When | Actual 0.8.0 message | UI hint |
|---|---|---|---|
| `unknown-node` | The node does not exist or has no edges | `No connected route node node:bad.` | Pick the location again |
| `unknown-access-point` | The access point ID does not exist | `No access point x.` | Pick the entrance again |
| `access-point-not-in-graph` | The access point exists but has no `graphNodeId` / `connectedNodeId` | `Access point … is not linked to the route graph …` | Pick another entrance or the building |
| `unknown-building` | The building is not in the route data | `No building nope in the routing data.` | The building is not covered |
| `floor-not-in-network` | That floor has no Gopher Way nodes | `Floor 99 of Keller Hall has no Gopher Way nodes (floors in the network: 02, 04, ).` | List the floors that work |
| `building-has-no-entrance` | The building exists but has no entrance or route node | `… has no entrance or route node in the data.` | This building cannot be an endpoint for now |
| `point-off-network` | No outdoor path or entrance within 75 m of the coordinates | `No outdoor way or entrance within 75 m of 45.5, -93.` | The position is not near the campus paths |
| `empty-endpoint` | The object has none of the four kinds of field | `The endpoint needs a nodeId, accessPointId, buildingId or lat / lng.` | A programming error |

> [!WARNING]
> Where the implementation differs from the types:
> - `EndpointError` does not set `name`, so `error.name` is `'Error'`. Check with `instanceof EndpointError` or look at `code`.
> - The `EndpointErrorCode` union is **not** exported from `umn-campus-map/routing`; use `EndpointError['code']` when you need it.
> - The floor list in the `floor-not-in-network` message can end with an empty item (such as `02, 04, `) because that building has a Gopher Way node without a `floor`. Use your own floor list in the UI instead of parsing this message.
> - These messages are English only.

## Pre-checking before planning {#check}

`planHybridRoute` does not throw for an invalid endpoint. It returns `status: 'invalid-input'` with `error.code` from the table above, and prefixes `error.message` with `origin: `, `destination: ` or `waypoint N: `. If the UI wants to mark the error on the matching input, it is simpler to check each endpoint first:

```ts
import {
	EndpointError,
	resolveRouteEndpoint,
	type HybridRouteEndpoint,
	type ResolvedRouteEndpoint,
	type RouteGraph
} from 'umn-campus-map/routing';

export type EndpointCheck =
	| { ok: true; resolved: ResolvedRouteEndpoint }
	| { ok: false; code: EndpointError['code'] | 'invalid-endpoint'; message: string };

export function checkEndpoint(graph: RouteGraph, endpoint: HybridRouteEndpoint | string): EndpointCheck {
	try {
		return { ok: true, resolved: resolveRouteEndpoint(graph, endpoint) };
	} catch (error) {
		if (error instanceof EndpointError) return { ok: false, code: error.code, message: error.message };
		return { ok: false, code: 'invalid-endpoint', message: (error as Error).message };
	}
}
```

This site's `planRouteForUi` uses it to produce the `origin-not-found` / `destination-not-found` categories; see [Errors, warnings and limits](errors#categories).

## Notes on coordinate endpoints {#points}

- The default snap radius is 75 m; `maxSnapMeters` of `planHybridRoute` changes it (for the origin, destination and waypoints together).
- Inside a building GPS is often tens of metres off, and the coordinates snap to a path outside the building. Asking the user "which building am I in" and using `{ buildingId }` as the origin is more reliable; see [Device location and rerouting](device-navigation).
- When coordinates snap to an outdoor node, `nodeIds` is empty and planning skips stage 1 (pure Gopher Way, `note: 'an endpoint is an outdoor point'`); see [Hybrid routing](hybrid-routing#stages).
