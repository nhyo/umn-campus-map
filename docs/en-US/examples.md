---
title: Complete examples
description: Twelve examples ready to copy, from the smallest plan to search, floors, accessibility, the outdoor limit, the full fallback, providers, live statuses, device location, saved routes and an end-to-end page.
sources:
  - src/lib/routing.ts
  - examples/hybrid-routing/plan-route.mjs
---

# Complete examples

Unless stated otherwise, the examples use only the bundled data and need no API key. `getRouteGraph()` in the examples comes from this site's `src/site/map/route-data.ts` (a cached `loadRouteGraph()`, see [Data loading](data-loading#cache)); without that module, use your own cached `loadRouteGraph()`. The figures were measured with the 0.8.0 bundled data.

## 1. The smallest plan {#minimal}

```ts
import { getRouteInstructions, planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });

if (route.status === 'success') {
	console.log(route.routeStrategy, Math.round(route.distanceMeters)); // gopher-way-with-outdoor-connector 988
	getRouteInstructions(route).forEach((line) => console.log(line));
} else {
	console.log(route.status, route.error?.message, route.reasons);
}
```

## 2. Search for buildings, then plan {#search-then-plan}

```ts
import { createLocalBuildingSearchProvider, planHybridRoute, searchResultToEndpoint } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const search = createLocalBuildingSearchProvider(null, { graph, aliases: { '01-165': ['KHKH'] } });

const [from] = await search.search({ query: 'keller hall', limit: 1 });
const [to] = await search.search({ query: 'williamson', limit: 1 });
if (!from || !to) throw new Error('Building not found');

const route = await planHybridRoute({ graph, origin: searchResultToEndpoint(from), destination: searchResultToEndpoint(to) });
console.log(from.name, '→', to.name, route.routeStrategy, Math.round(route.distanceMeters)); // Keller Hall → Williamson Hall gopher-way-only 434
```

## 3. A specific Gopher Way floor {#floor}

```ts
import { EndpointError, planHybridRoute, resolveRouteEndpoint } from 'umn-campus-map/routing';
import { gopherWayFloors } from '#site/map/route-endpoints.js';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
console.log(gopherWayFloors(graph, '01-165')); // ['02', '04']

try {
	resolveRouteEndpoint(graph, { buildingId: '01-165', floor: '99' });
} catch (error) {
	if (error instanceof EndpointError) console.log(error.code); // floor-not-in-network
}

const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-165', floor: '04' },
	destination: { buildingId: '01-152' }
});
console.log(route.floors.slice(0, 3)); // ['01-165:04', '01-265:02', '01-265:0B']
console.log(route.transitions.map((t) => t.type)); // includes 'elevator', 'floor-name-change' and 'unknown' (placeholder nodes)
```

## 4. Accessible routes (lenient and strict) {#accessible}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const base = { graph, origin: { buildingId: '01-165', floor: '04' }, destination: { buildingId: '01-152' } };

// Lenient (default): unknown counts as passable; the route carries an unknown-accessibility warning
const lenient = await planHybridRoute({ ...base, preferences: { requireAccessible: true } });
console.log(lenient.status, lenient.warnings.some((w) => w.code === 'unknown-accessibility')); // success true

// Strict: only edges known to be accessible
const strict = await planHybridRoute({ ...base, preferences: { requireAccessible: true, allowUnknownAccessibility: false } });
console.log(strict.status, strict.reasons);
// no-route ['A full outdoor route is not allowed …', 'A route exists if you allow edges whose accessibility is unknown.', 'A route exists if you drop the accessibility requirement.']
```

The UI must present the lenient result as "accessibility unconfirmed", not as an "accessible route".

## 5. Avoiding stairs or elevators {#stairs-elevators}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const trip = { graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } };

const noStairs = await planHybridRoute({ ...trip, preferences: { avoidStairs: true } });
const noElevators = await planHybridRoute({ ...trip, preferences: { avoidElevators: true } });
console.log(Math.round(noStairs.distanceMeters), noStairs.legs.some((l) => l.mode === 'stairs')); // 988 false
console.log(Math.round(noElevators.distanceMeters), noElevators.legs.some((l) => l.mode === 'elevator')); // 1415 false
```

## 6. Limiting outdoor walks and handling "relax" suggestions {#max-outdoor}

```ts
import { planHybridRoute, type PlannedRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();

async function plan(maxOutdoorDistanceMeters: number): Promise<PlannedRoute> {
	return planHybridRoute({
		graph,
		origin: { buildingId: '01-050' },
		destination: { buildingId: '01-068' },
		preferences: { maxOutdoorDistanceMeters }
	});
}

const tight = await plan(100);
console.log(tight.status); // no-route
const hint = tight.reasons?.find((r) => r.startsWith('A route exists if you allow outdoor walks up to'));
const suggested = Number(hint?.match(/up to (\d+) m/)?.[1]);
if (suggested) {
	// UI: show a button 'Allow outdoor walks up to 200 m'; when the user clicks it:
	const relaxed = await plan(suggested);
	console.log(relaxed.status, relaxed.summary.longestOutdoorMeters); // success 176
}
```

## 7. The user explicitly allows a full outdoor route {#full-fallback}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const request = { graph, origin: { buildingId: '02-322' }, destination: { buildingId: '01-165' } };

const first = await planHybridRoute(request);
if (first.status === 'no-route') {
	// UI: show the reasons and a checkbox 'Allow a full outdoor route (no Gopher Way)'
	const userAllowed = true;
	if (userAllowed) {
		const outdoor = await planHybridRoute({ ...request, allowFullExternalFallback: true });
		console.log(outdoor.routeStrategy, Math.round(outdoor.distanceMeters)); // full-external-fallback 4826
		console.log(outdoor.warnings.find((w) => w.code === 'no-gopher-way')?.message);
	}
}
```

## 8. A remote outdoor provider with a local fallback (needs a project backend) {#remote-provider}

```ts
import { createRemoteOutdoorRoutingProvider, planHybridRoute, type RemoteOutdoorRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const remote = createRemoteOutdoorRoutingProvider({
	providerId: 'campus-routing-api',
	endpoint: '/api/walking-route', // the project's backend; the service key stays there
	requestMapper: (request, endpoint) => ({
		url: endpoint,
		init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) }
	}),
	responseMapper: (json) => json as RemoteOutdoorRoute,
	fetcher: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) })
});

const route = await planHybridRoute({
	graph,
	origin: { buildingId: '02-322' },
	destination: { buildingId: '01-165' },
	allowFullExternalFallback: true,
	providers: { outdoorRouting: [remote] } // stage 4 falls back to local OSM on its own
});
console.log(route.providerIds, route.warnings.filter((w) => w.code === 'provider-error').map((w) => w.message));
```

## 9. Refreshing live statuses on a schedule (needs a project status API) {#status-refresh}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';
import { createStatusProvider, refreshRouteStatuses, type StatusRefresh } from '#site/map/route-status.js';

const baseGraph = await getRouteGraph();
const provider = createStatusProvider(baseGraph, '/api/route-status'); // without the second argument: bundled snapshot only
let current: StatusRefresh = await refreshRouteStatuses(baseGraph, provider);

const timer = setInterval(async () => {
	current = await refreshRouteStatuses(baseGraph, provider); // always from the base graph
}, 5 * 60_000);

const route = await planHybridRoute({ graph: current.graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
const notes = [...route.warnings, ...(current.warning ? [current.warning] : [])].map((w) => w.code);
console.log(notes);
clearInterval(timer);
```

## 10. Device location, leaving the route and rerouting {#tracking}

```ts
import { planHybridRoute, type HybridRouteEndpoint, type PlannedRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';
import { startLocationTracking } from '#site/map/location-tracker.js';

const graph = await getRouteGraph();
const destination: HybridRouteEndpoint = { buildingId: '01-068' };
let route: PlannedRoute | null = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination });
let manual: { buildingId?: string; floor?: string } | null = null; // set from the 'Where am I' picker

const stop = startLocationTracking({
	graph,
	getRoute: () => route,
	getManualFloor: () => manual,
	onMatch: (match) => console.log(match.onRoute, match.distanceToRouteMeters, match.confidence),
	onReroute: async (position) => {
		route = await planHybridRoute({ graph, origin: { lat: position.lat, lng: position.lng, label: 'Current location' }, destination });
	},
	onError: (error) => console.warn(error.message)
});

manual = { buildingId: 'name:Graduate Hotel', floor: '02' };
// When leaving the page or ending navigation:
stop();
```

## 11. Favourite places, saved routes and history {#favorites}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';
import { createRouteStorage } from '#site/map/route-storage.js';

const graph = await getRouteGraph();
const storage = createRouteStorage(); // localStorage by default
storage.addFavorite('Lab', { buildingId: '01-165', floor: '04', label: 'Keller Hall' });

const origin = { buildingId: '01-050', label: 'The Barn' };
const destination = { buildingId: '01-068', label: 'Centennial Hall' };
const preferences = { maxOutdoorDistanceMeters: 250 };
const route = await planHybridRoute({ graph, origin, destination, preferences });

const common = { origin, destination, preferences, allowFullExternalFallback: false, dataVersion: graph.manifest.version };
storage.addHistory({ ...common, distanceMeters: route.distanceMeters, routeStrategy: route.routeStrategy });
storage.saveRoute({ ...common, name: 'To Centennial Hall' });

// Opening a saved route: plan again from the saved request
const [saved] = storage.load().savedRoutes;
const reopened = await planHybridRoute({ graph, origin: saved.origin, destination: saved.destination, preferences: saved.preferences });
console.log(reopened.status, saved.dataVersion === graph.manifest.version);
```

## 12. End to end: a SvelteKit route page {#end-to-end}

The complete Svelte page (loading, picking buildings, planning, showing the result and the map, handling errors) is in [CampusMap integration · A complete page](campus-map#page-example). It ties the steps above together:

```mermaid
sequenceDiagram
  participant U as User
  participant P as Page component
  participant M as src/lib/map
  participant L as umn-campus-map
  U->>P: Open the route page
  P->>M: getRouteGraph()
  M->>L: loadRouteGraph() (once)
  L-->>P: RouteGraph
  U->>P: Choose origin / destination / preferences
  P->>M: planRouteForUi(graph, request)
  M->>L: resolveRouteEndpoint ×2
  M->>L: planHybridRoute
  M->>L: validatePlannedRoute
  M-->>P: { kind: 'route' | 'error', … }
  P->>L: <CampusMap plannedRoute={route} />
  P-->>U: Strategy, distance, warnings, map
```

This site's [route demo](demo) implements the whole flow; its source is `src/site/components/RouteDemo.svelte`.
