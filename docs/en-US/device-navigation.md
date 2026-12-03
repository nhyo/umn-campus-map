---
title: Device location and rerouting
description: watchPosition, DevicePosition, matchPositionToRoute, findNearestRouteNode, throttling, off-route decisions, manual floors and rerouting.
sources:
  - src/lib/routing/matcher.ts
  - src/lib/routing/hybrid-types.ts
---

# Device location and rerouting

## The limits first {#limits}

> [!WARNING]
> - GPS **cannot tell the floor**. Indoors, GPS is often tens of metres off, or stays at the last outdoor position.
> - The library never sets `floor` from GPS. The floor can only come from the user or a trusted indoor positioning system (`DevicePosition.floor`).
> - Indoor matching without a floor has at most `low` confidence and **never** triggers rerouting.
> - Browsers only provide location over HTTPS (or on `localhost`) and with the user's permission; a page in the background may have `watchPosition` paused.

## The flow {#flow}

```mermaid
flowchart LR
  W[watchPosition] --> T{Throttle<br/>≥3 s or moved ≥5 m}
  T -- skip --> W
  T --> F[Merge the building / floor<br/>the user chose]
  F --> M[matchPositionToRoute]
  M --> U[Update the map position,<br/>highlight the current leg]
  M --> O{shouldReroute?}
  O -- no --> W
  O -- yes --> D{Off route ≥10 s<br/>and ≥30 s since last reroute?}
  D -- no --> W
  D -- yes --> R[Plan again from here]
```

## DevicePosition {#device-position}

| Field | Notes |
|---|---|
| `lat`, `lng` | Required |
| `accuracyMeters` | `GeolocationCoordinates.accuracy`; decides the confidence |
| `heading`, `speedMetersPerSecond` | Optional; the library does not use them yet |
| `floor` | A floor given by the user or an indoor positioning system; **GPS never sets it** |
| `buildingId` | The building the user picked |
| `updatedAt` | ISO time |

## matchPositionToRoute {#match}

```ts
import { loadRouteGraph, matchPositionToRoute, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });

// on the first outdoor leg, 8 m accuracy
const outdoor = matchPositionToRoute(graph, { lat: 44.97615, lng: -93.22836, accuracyMeters: 8 }, route);
console.log(outdoor.onRoute, outdoor.confidence, outdoor.legIndex);

// inside the Graduate Hotel, the user picked floor 02
const indoor = matchPositionToRoute(
	graph,
	{ lat: 44.97438, lng: -93.23005, accuracyMeters: 8, buildingId: 'name:Graduate Hotel', floor: '02' },
	route
);
console.log(indoor.floor, indoor.floorSource, indoor.confidence); // '02' 'device' 'high'
```

| | |
|---|---|
| Parameters | `graph`, `position: DevicePosition`, `route: PlannedRoute`, `options?: { onRouteMeters?: number }` (default 25) |
| Returns | `RouteMatch` |
| Throws | Never |
| How often | For every **accepted** position (after throttling), not for every raw one |

`RouteMatch`:

| Field | Notes |
|---|---|
| `onRoute` | Distance to the route ≤ `onRouteMeters + min(accuracyMeters, 25)` |
| `nearestEdgeId`, `nearestNodeId`, `legIndex` | The nearest route edge, its closer end, and its leg; use `legIndex` to highlight the current step |
| `distanceToRouteMeters` | Distance to the route (0.1 m); `Infinity` when the route has no geometry (serialized to JSON as `null`) |
| `buildingId`, `floor` | The building / floor of the position: the values in `position` first, otherwise those of the route edge on an indoor leg; `undefined` outdoors |
| `floorSource` | `device` (from `position.floor`), `route` (from the matched route edge), `unknown` |
| `confidence` | Accuracy ≤ 10 m `high`; ≤ 30 m `medium`; > 30 m `low`; no accuracy `unknown`. On an indoor leg without `position.floor`, `high` / `medium` drop to `low` |
| `shouldReroute` | `!onRoute` and confidence `high` or `medium` |
| `notes` | English notes, such as `Indoors: GPS cannot tell the floor; choose the building and floor to confirm the position.` |

Measured with 0.8.0:

| Position | Result |
|---|---|
| On an outdoor leg, accuracy 8 m | `onRoute: true`, `confidence: 'high'` |
| On an indoor leg, no floor | `onRoute: true`, `confidence: 'low'`, `floorSource: 'unknown'`, with the indoor note |
| On an indoor leg, floor `02` chosen | `floor: '02'`, `floorSource: 'device'`, `confidence: 'high'` |
| 117.8 m off the route, accuracy 8 m | `onRoute: false`, `shouldReroute: true` |
| Off the route, accuracy 60 m | `confidence: 'low'`, `shouldReroute: false` |

With `position.floor` set, matching skips indoor edges on other floors.

## findNearestRouteNode {#nearest}

`findNearestRouteNode(graph, position, { maxDistanceMeters? })` returns the nearest node that has edges, or `null`. With `position.floor` / `buildingId`, indoor nodes are limited to that floor / building; outdoor nodes and entrances always take part. There is **no distance limit** by default, so pass `maxDistanceMeters`.

## Throttling and rerouting (the project's job) {#throttle}

The library only says whether a reroute is advisable; it does not decide when to reroute. The rules of this site's `src/site/map/location-tracker.ts`:

| Rule | Default | Why |
|---|---|---|
| Minimum time between accepted positions | 3,000 ms (not applied after moving ≥ 5 m) | GPS updates several times a second; matching each one is pointless |
| Ignore moves shorter than | 5 m | Jitter |
| How long off-route before rerouting | 10,000 ms | A single jump does not trigger it |
| Minimum time between reroutes | 30,000 ms | Stops back-and-forth rerouting |
| Manual floor | `getManualFloor()` | The building and floor the user picked are merged into every position |

```ts
import { matchPositionToRoute, type DevicePosition, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

export function startLocationTracking(options: {
	graph: RouteGraph;
	getRoute: () => PlannedRoute | null;
	getManualFloor: () => { buildingId?: string; floor?: string } | null;
	onReroute: (position: DevicePosition) => void;
	onError: (error: GeolocationPositionError) => void;
}): () => void {
	let lastAt = 0;
	let offSince: number | null = null;
	let lastReroute = -Infinity;
	const id = navigator.geolocation.watchPosition(
		(event) => {
			const now = Date.now();
			if (now - lastAt < 3000) return;
			lastAt = now;
			const position: DevicePosition = {
				lat: event.coords.latitude,
				lng: event.coords.longitude,
				accuracyMeters: event.coords.accuracy,
				updatedAt: new Date(event.timestamp).toISOString(),
				...(options.getManualFloor() ?? {})
			};
			const route = options.getRoute();
			if (!route || route.status !== 'success') return;
			const match = matchPositionToRoute(options.graph, position, route);
			if (!match.shouldReroute) {
				offSince = null;
				return;
			}
			offSince ??= now;
			if (now - offSince >= 10_000 && now - lastReroute >= 30_000) {
				lastReroute = now;
				offSince = null;
				options.onReroute(position);
			}
		},
		options.onError,
		{ enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 }
	);
	return () => navigator.geolocation.clearWatch(id);
}
```

This site's full version also skips the time limit after moving ≥ 5 m, has an `onMatch` callback, and puts the decisions in `createRouteFollower`, which needs no browser, for unit tests and the demo's simulated positions.

## Rerouting from the current position {#reroute}

```ts
import { planHybridRoute, type DevicePosition, type HybridRouteEndpoint, type RouteGraph } from 'umn-campus-map/routing';

export async function rerouteFrom(graph: RouteGraph, position: DevicePosition, destination: HybridRouteEndpoint) {
	// Start from the building (and floor) the user picked; otherwise from the coordinates.
	const origin: HybridRouteEndpoint = position.buildingId
		? { buildingId: position.buildingId, floor: position.floor, lat: position.lat, lng: position.lng, label: 'Current location' }
		: { lat: position.lat, lng: position.lng, label: 'Current location' };
	return planHybridRoute({ graph, origin, destination });
}
```

- A coordinate origin needs an outdoor path or entrance within 75 m; otherwise the result is `invalid-input` (`point-off-network`).
- A coordinate origin produces a `snap-distance` warning.
- Keep the original preferences and the `allowFullExternalFallback` choice when rerouting.
- When the new route arrives, `CampusMap` zooms to it (`route.id` changed).

## UI suggestions {#ui}

- Ask for location permission only after the user presses "start navigation"; if it is denied, explain that they can pick their building by hand.
- Show the accuracy (such as "accurate to about 25 m"); with `confidence` `low` / `unknown`, say the position is imprecise.
- Indoors, offer an "I am in: building + floor" picker and write the choice into `DevicePosition`.
- When off the route, first say "you seem to have left the route" with a "plan again" button; automatic rerouting should be announced too.
- Call `clearWatch` when navigation stops or the page is left.
- Draw the position on the map: `<CampusMap currentPosition={position} />` (a dot and an accuracy circle).
