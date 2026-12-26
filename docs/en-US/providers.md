---
title: External providers
description: The four provider interfaces (outdoor routing, building search, route status, position matching); local, remote and fallback combinations; API keys and backend proxies.
sources:
  - src/lib/routing/providers.ts
  - src/lib/routing/remote.ts
  - src/lib/routing/hybrid-types.ts
---

# External providers

**Everything the library does works without any outside service.** Providers are optional extension points for when you have a better data source (a commercial routing service, a campus search API, a live status feed). The library includes no vendor SDK and stores no API key.

## The four kinds {#kinds}

| Interface | Method | Local implementation | Remote factory | Fallback factory |
|---|---|---|---|---|
| `OutdoorRoutingProvider` | `plan(request): Promise<PlannedRouteLeg>` | `createLocalOutdoorRoutingProvider(graph, options?)` (`id: 'local-osm'`) | `createRemoteOutdoorRoutingProvider(options)` | `createFallbackOutdoorRoutingProvider(providers)` |
| `BuildingSearchProvider` | `search(request): Promise<BuildingSearchResult[]>` | `createLocalBuildingSearchProvider(index, options?)` | `createRemoteBuildingSearchProvider(options)` | `createFallbackBuildingSearchProvider(providers, onError?)` |
| `RouteStatusProvider` | `getStatuses(options?): Promise<RouteStatus[]>` | `createLocalRouteStatusProvider(graph)` (`id: 'local-snapshot'`) | `createRemoteRouteStatusProvider(options)` | `createFallbackRouteStatusProvider(providers)` |
| `MapMatcherProvider` | `match(position)`, `matchTrace?(positions)` | `createLocalMapMatcherProvider(graph, currentRoute)` (`id: 'local'`) | None | None |

Every provider has a read-only `id`, which shows up in `providerIds`, `leg.providerId` and the `providerId` of warnings. A fallback combination's `id` is its members' IDs joined with `>`, such as `remote>local-osm`.

`planHybridRoute` accepts two of these: `providers.outdoorRouting` (one or an array) and `providers.routeStatus`. The caller uses search and matching directly.

## RemoteProviderOptions {#remote-options}

The three remote factories share these options:

| Field | Required | Notes |
|---|---|---|
| `providerId` | Yes | The provider ID |
| `endpoint` | Yes | The base URL. **It should be your own backend**, not the third-party service |
| `requestMapper` | No | `(request, endpoint) => { url, init? }`: builds the URL and the `fetch` options. Default: `GET endpoint` with no parameters |
| `responseMapper` | Yes | `(json, request) => Result`: turns the service's JSON into the library's types |
| `fetcher` | No | A custom `fetch` (tests, request headers, timeouts) |

The call goes (`remote.ts`): `requestMapper` → `fetch` → on a non-2xx status, throw `<providerId>: HTTP <status>` → `response.json()` → `responseMapper`. **There is no timeout**; add one in `fetcher` with `AbortSignal.timeout()`.

## Outdoor routing providers {#outdoor}

### Local OSM {#local-osm}

`createLocalOutdoorRoutingProvider(graph, { maxSnapMeters?, preferences? })` plans on the bundled OpenStreetMap walking network.

- Only `profile: 'walking'` (or none) is supported; anything else throws `local-osm: only walking is supported`.
- The origin and destination snap to the nearest outdoor node within `maxSnapMeters` (default **60 m**), or, when the two nearest nodes are not connected (a courtyard path, for example), to the nearest connected pair in that range; if none is found it throws `local-osm: no outdoor way within 60 m of the origin`.
- From 1 m of snapping, the leg carries a `snap-distance` warning.
- Stage 4 of `planHybridRoute` always adds a local OSM provider; you do not need to. It follows the preferences of the request (`requireAccessible`, `avoidStairs`, …).

### A remote routing service {#remote-outdoor}

`responseMapper` must return a `RemoteOutdoorRoute`: `{ geometry: LineString | MultiLineString, distanceMeters, durationSeconds?, instructions? }`.

```ts
import { createRemoteOutdoorRoutingProvider, type RemoteOutdoorRoute } from 'umn-campus-map/routing';

// Your backend /api/walking-route forwards to a routing service and adds the key server-side.
interface BackendRoute {
	coordinates: [number, number][]; // [lng, lat]
	meters: number;
	seconds: number;
	steps: string[];
}

export const remoteWalking = createRemoteOutdoorRoutingProvider({
	providerId: 'campus-routing-api',
	endpoint: '/api/walking-route',
	requestMapper: (request, endpoint) => ({
		url: endpoint,
		init: {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ from: request.origin, to: request.destination, profile: request.profile ?? 'walking' })
		}
	}),
	responseMapper: (json): RemoteOutdoorRoute => {
		const route = json as BackendRoute;
		return {
			geometry: { type: 'LineString', coordinates: route.coordinates },
			distanceMeters: route.meters,
			durationSeconds: route.seconds,
			instructions: route.steps
		};
	},
	fetcher: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) })
});
```

`checkProviderLeg(leg, providerId)` rejects unusable results (by throwing):

| Case | Error message |
|---|---|
| The geometry has fewer than two points | `<id>: the route has no geometry` |
| The distance is not a finite, non-negative number | `<id>: invalid distance` |
| An external result has only two points and is longer than 40 m (a straight line posing as a route) | `<id>: a straight line is not a walking route` |
| No `providerId` | `<id>: leg without providerId` |

An external leg has `source` `'external'`, empty `edgeIds` and an `external-provider` warning.

### Fallback chain {#outdoor-fallback}

```ts
import {
	createFallbackOutdoorRoutingProvider,
	createLocalOutdoorRoutingProvider,
	loadRouteGraph,
	type OutdoorRoutingProvider
} from 'umn-campus-map/routing';

declare const remoteWalking: OutdoorRoutingProvider;
const graph = await loadRouteGraph();
const outdoor = createFallbackOutdoorRoutingProvider([remoteWalking, createLocalOutdoorRoutingProvider(graph)]);
console.log(outdoor.id); // 'campus-routing-api>local-osm'
```

They are tried in order and the first result that succeeds (and passes `checkProviderLeg`) is used. If all fail, it throws `no outdoor routing provider answered (<each provider's error>)`.

You can also pass an array to `planHybridRoute`: `providers: { outdoorRouting: [remoteWalking] }`. Stage 3 tries them in order; stage 4 appends local OSM to the array. Measured: when the remote provider returns HTTP 503, the full fallback for `02-322 → 01-165` still succeeds (`providerIds: ['local-osm']`) with one `provider-error` warning whose message is `remote: remote: HTTP 503` (the provider ID appears twice because the remote error message already includes it).

## Route status providers {#status}

See [Route status](route-status). In short: every remote status entry must have `updatedAt` or it throws; an empty `source` is filled with the `providerId`.

## Position matching providers {#matcher}

`createLocalMapMatcherProvider(graph, () => currentRoute)`: with a successful route it calls `matchPositionToRoute`; otherwise it only finds the nearest node and returns `onRoute: false`, `distanceToRouteMeters: Infinity` and `notes: ['No route to match against.']`. `matchTrace` matches each position on its own (no trace smoothing). See [Device location](device-navigation).

## API keys and backend proxies {#keys}

> [!DANGER]
> Never put a third-party API key in front-end code, in a `requestMapper`, or in `PUBLIC_*` environment variables. Anyone can read them in the built front end.

The recommended setup:

```mermaid
sequenceDiagram
  participant B as Browser (front end)
  participant P as Your backend /api/walking-route
  participant X as External routing service
  B->>P: POST {from, to} (no key)
  P->>X: Request + API key (server environment)
  X-->>P: Route in the vendor's format
  P-->>B: {coordinates, meters, seconds, steps}
  Note over B: responseMapper → RemoteOutdoorRoute
```

The backend keeps the key, limits and caches requests, turns the vendor format into a simple one, and logs failures. The front end's `endpoint` only points at your own backend.

## Which features need outside services {#which-need-keys}

| Feature | Without outside services | With them |
|---|---|---|
| Gopher Way routes, short outdoor connectors, full outdoor fallback | All available (local data) | Stages 3 / 4 can use better outdoor routes |
| Building search | English names, IDs, codes and aliases of 304 buildings | Fuzzier search, other languages, room names |
| Route status | The bundled snapshot: everything "assumed open" | Real closure and construction information |
| Position matching | Local matching | The library has no remote matching factory; implement `MapMatcherProvider` yourself if needed |
| Base map | `CampusMap` uses the public OpenStreetMap tiles `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png` (no key, but it needs a network connection and is bound by the OSM tile usage policy; a high-traffic production site should use its own tile service, set with `CampusMap`'s `tileUrl` and `tileAttribution`) | — |

These docs and the demo use no outside services and need no API key.
