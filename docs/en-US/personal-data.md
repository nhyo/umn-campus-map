---
title: Saved routes and personal data
description: What favourite places, saved routes, history and default preferences should store, where to store them, and what to do when the data version changes.
sources:
  - src/lib/routing/hybrid-types.ts
---

# Saved routes and personal data

The library **stores nothing**. Favourites, history and preferences are the project's features. This page describes the recommended data structures; this site's `src/site/map/route-storage.ts` is an implementation on `localStorage`, whose storage backend can be swapped for the project's database API.

## Store requests, not results {#store-requests}

| Store | Do not store |
|---|---|
| Origin and destination (`HybridRouteEndpoint`: `buildingId` / `floor` / `accessPointId` / `label`) | A `PlannedRoute`'s `geometry`, `edgeIds` or `legs` |
| Preferences (`Partial<HybridRoutePreferences>`) | Endpoints given as node IDs (`node:…`, `osm:…`, which may disappear after a data update) |
| The data version at planning time (`graph.manifest.version`) | `route.id` (different every time) |
| A summary at planning time (distance, strategy), only for list display | The device's past position trail (unless the user explicitly agrees) |

Why: route geometry and edge IDs belong to one data version and one set of statuses. When a saved route is opened, **plan again** from the saved request to get a route based on the latest data and statuses.

## Data structures {#schema}

```ts
import type { HybridRouteEndpoint, HybridRoutePreferences } from 'umn-campus-map/routing';

export interface FavoritePlace {
	id: string;
	label: string; // the user's name for it, e.g. 'Lab'
	endpoint: HybridRouteEndpoint; // { buildingId: '01-165', floor: '04' }
	createdAt: string;
}

export interface SavedRoute {
	id: string;
	name: string;
	origin: HybridRouteEndpoint;
	destination: HybridRouteEndpoint;
	preferences: Partial<HybridRoutePreferences>;
	allowFullExternalFallback: boolean; // the choice for this request, not a default
	dataVersion: string; // graph.manifest.version
	createdAt: string;
}

export interface RouteHistoryEntry extends Omit<SavedRoute, 'name'> {
	distanceMeters: number;
	routeStrategy: string;
}

export interface RouteStore {
	version: 1;
	favorites: FavoritePlace[];
	savedRoutes: SavedRoute[];
	history: RouteHistoryEntry[]; // last 20
	preferences: Partial<HybridRoutePreferences>; // defaults, never allowFullExternalFallback
}
```

## Default preferences {#preferences}

- Store only the preferences the user **changed** (`Partial`), not the whole `DEFAULT_HYBRID_ROUTE_PREFERENCES`. Then when the library changes a default later, users get the new default too.
- **Do not store `allowFullExternalFallback` as a default preference.** It means "this time the route may skip the Gopher Way", which the user should choose explicitly each time.
- Accessibility preferences such as `requireAccessible` can be stored; show them in the preferences panel when the page opens so the user knows the route was planned for accessibility.

## Opening a saved route {#open}

```ts
import { planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';
import type { SavedRoute } from '#site/map/route-storage.js';

export async function openSavedRoute(graph: RouteGraph, saved: SavedRoute) {
	const route = await planHybridRoute({
		graph,
		origin: saved.origin,
		destination: saved.destination,
		preferences: saved.preferences,
		allowFullExternalFallback: saved.allowFullExternalFallback
	});
	const dataChanged = saved.dataVersion !== graph.manifest.version;
	return { route, dataChanged };
}
```

- If the data version changed (`dataChanged`), say "the map data has been updated; the route may differ from when it was saved".
- If planning again fails (for example `invalid-input` / `unknown-building` because the building was removed or renamed in the new data), ask the user to pick the endpoint again; do not silently delete the saved route.

## Where to store it {#where}

| Option | Good for | Watch out for |
|---|---|---|
| `localStorage` | Signed-out users, one device | Writes fail in private mode or when the quota is full, so ignore errors; nothing syncs across devices |
| The project's backend database | Signed-in users, syncing devices | Keep data separate per user ID; the API needs authentication |
| Both | Store locally first, merge into the server after sign-in | Deduplicate by `id` when merging |

This site's implementation reads and writes through `StorageBackend { read(key), write(key, value) }`, defaults to `localStorage` (key `umn-route-store`), and ignores read and write errors. For a database, implement the same interface or make `createRouteStorage` asynchronous.

## Privacy {#privacy}

- History and favourite places can reveal a user's class schedule and home. Offer a "clear history" button and keep only the latest 20 entries by default.
- Do not store continuous device positions. The current position used for rerouting is used for that one request only.
- If history is uploaded to a server, say in the privacy notice what it is used for and how long it is kept.
- A remote search provider sends search terms to the project's backend (and on to a third party); do not keep queries tied to a user's identity in backend logs.

## Ideas for extensions {#extensions}

| Feature | How |
|---|---|
| "Start from my location" | Use a `DevicePosition` as the origin; see [Device location](device-navigation#reroute) |
| Reminders for the route to class | The project builds `SavedRoute`s from the schedule and plans again when reminding |
| Sharing a route | Put only building IDs and preferences in the shared URL (such as `?from=01-050&to=01-068&maxOutdoor=350`), never a position; plan again when it is opened |
| Accessibility profile | Store the default preferences `{ requireAccessible: true, avoidStairs: true }` and show them prominently on the route page |
