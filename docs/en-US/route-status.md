---
title: Route status
description: The bundled status snapshot, getRouteStatus, getRouteStatusFreshness, applyRouteStatuses, status providers and scheduling refreshes.
sources:
  - src/lib/routing/status.ts
  - src/lib/routing/types.ts
---

# Route status

## The bundled statuses are not live {#snapshot}

> [!WARNING]
> The 0.8.0 `route-status.json` has 1,175 statuses, **all `open`**, all from the project rule `project rule: every connection is open in both directions (no live status is used)`. UMN publishes no live open / closed data for the Gopher Way. So every route has an `assumed-open` warning, and a project must not present a route as "confirmed open".

One status record:

```json
{
	"targetType": "segment",
	"targetId": "routes:1",
	"segmentId": "routes:1",
	"status": "open",
	"reason": "project rule: every connection is open in both directions (no live status is used)",
	"source": "project rule: every connection is open in both directions (no live status is used)",
	"updatedAt": "2026-12-03T10:27:10.119Z"
}
```

`RouteStatus` fields: `targetType` (`segment` / `vertical-connector` / `access-point`), `targetId`, `segmentId?`, `status` (`open` / `closed` / `restricted` / `unknown`), `restriction?` (`partial-closure` / `card` / `hours` / `other`), `reason?`, `startsAt?`, `endsAt?`, `requiresCard?`, `accessible?`, `coveredFraction?`, `matchMethod?`, `matchConfidence?`, `needsManualReview?`, `source`, `sourceUrl?`, `sourceUpdatedAt?`, `updatedAt` (required).

## Reading statuses {#read}

```ts
import { getRouteStatus, getRouteStatusFreshness, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
console.log(getRouteStatus(graph, 'routes:1')?.status); // 'open'
console.log(getRouteStatusFreshness(graph));
// { updatedAt: '2026-12-03T10:27:10.119Z', staleAfterSeconds: 604800, stale: false }
console.log(getRouteStatusFreshness(graph, new Date('2027-01-01T00:00:00Z')).stale); // true
```

- `getRouteStatus(graph, targetId)` returns that target's status or `undefined`.
- `getRouteStatusFreshness(graph, now = new Date())`: `updatedAt` is the latest of `manifest.sourceRetrievedAt` (or `generatedAt`) and every status's `updatedAt`; `stale` only compares **the manifest's retrieval time** with `staleAfterSeconds` (604,800 seconds = 7 days in 0.8.0).

> [!NOTE]
> `stale` ignores the `updatedAt` of remote statuses. Even after fresh remote statuses are applied, `stale` stays `true` once the bundled data is older than 7 days, and `planHybridRoute` still adds a `stale-status` (`info`) warning. A project with reliable live statuses can decide from its own refresh time whether to show that warning.

## Applying statuses {#apply}

`applyRouteStatuses(graph, statuses)` returns a **new graph** (the original is unchanged; with no `statuses` it returns the original):

- A `segment` status changes every edge of that segment;
- An `access-point` status changes the edges attached to that entrance node (outdoor path edges excepted);
- A `vertical-connector` status changes the edges through its nodes;
- A changed edge gets the new `status`, `temporarilyClosed` set to `status === 'closed'`, and `statusSource` `'route status provider'`;
- Older records with the same `targetId` in the `routeStatus` list are replaced.

```ts
import { applyRouteStatuses, loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const closedGraph = applyRouteStatuses(graph, [
	{
		targetType: 'segment',
		targetId: 'differentLevel:7',
		segmentId: 'differentLevel:7',
		status: 'closed',
		reason: 'Construction',
		source: 'facilities feed',
		updatedAt: new Date().toISOString()
	}
]);

const route = await planHybridRoute({
	graph: closedGraph,
	origin: { buildingId: '01-165' },
	destination: { buildingId: '01-152' }
});
console.log(route.routeStrategy, Math.round(route.distanceMeters));
// gopher-way-with-outdoor-connector 474 (gopher-way-only 434 when open)
```

Measured: after closing `differentLevel:7`, which the pure Gopher Way route from Keller Hall to Williamson Hall uses, the planner switches to a short outdoor connector (474.2 m). With `avoidClosedSegments: false` it keeps the original route (434 m) with a `closed` warning.

> [!IMPORTANT]
> `applyRouteStatuses` rebuilds the whole graph (`buildRouteGraph`), which takes a moment for 45,000 edges. **Do not call it for every plan.**

## Status providers {#providers}

```ts
import {
	createFallbackRouteStatusProvider,
	createLocalRouteStatusProvider,
	createRemoteRouteStatusProvider,
	loadRouteGraph,
	type RouteStatus
} from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const remote = createRemoteRouteStatusProvider({
	providerId: 'project-status-api',
	endpoint: '/api/route-status', // the project's own backend
	requestMapper: (request, endpoint) => ({
		url: request.buildingId ? `${endpoint}?building=${encodeURIComponent(request.buildingId)}` : endpoint
	}),
	responseMapper: (json) => json as RouteStatus[]
});
const status = createFallbackRouteStatusProvider([remote, createLocalRouteStatusProvider(graph)]);
console.log(status.id); // 'project-status-api>local-snapshot'
```

| Factory | Behaviour |
|---|---|
| `createLocalRouteStatusProvider(graph)` | Returns the bundled snapshot (`id: 'local-snapshot'`), filterable by `buildingId` / `segmentIds` |
| `createRemoteRouteStatusProvider(options)` | `responseMapper` must return an array; every entry must have `updatedAt` or it throws `<id>: status for <targetId> has no updatedAt`; an empty `source` is filled with the `providerId` |
| `createFallbackRouteStatusProvider(providers)` | Tries them in order and returns the first **successful** result (an empty array counts as success); if all fail, it throws `no route status provider answered (…)` |

## Two ways to integrate {#integration}

### Option A: let planHybridRoute do it (simple) {#per-plan}

```ts no-check
const route = await planHybridRoute({ graph, origin, destination, providers: { routeStatus: status } });
```

Every plan calls `getStatuses()` and rebuilds the graph with `applyRouteStatuses()`. When the provider throws, planning **does not fail**: it uses the original graph and adds a `stale-status` warning (`severity: 'warning'`) with a message such as:

```text
Live status unavailable (timeout); using the bundled snapshot from 2026-12-03T10:27:10.119Z.
```

Suits apps that plan rarely and have a fast status API.

### Option B: refresh on a schedule (recommended) {#scheduled}

The project fetches and applies statuses at its own pace (every 5 minutes, say, or when the page becomes visible again) and passes the graph with statuses applied when planning. This is a simplified version of this site's `src/site/map/route-status.ts`:

```ts
import {
	applyRouteStatuses,
	getRouteStatusFreshness,
	type RouteGraph,
	type RouteStatusProvider,
	type RouteWarning
} from 'umn-campus-map/routing';

export interface StatusRefresh {
	graph: RouteGraph;
	warning?: RouteWarning;
	providerId: string;
	refreshedAt: string;
}

export async function refreshRouteStatuses(base: RouteGraph, provider: RouteStatusProvider): Promise<StatusRefresh> {
	const refreshedAt = new Date().toISOString();
	try {
		const graph = applyRouteStatuses(base, await provider.getStatuses());
		const freshness = getRouteStatusFreshness(graph);
		return {
			graph,
			providerId: provider.id,
			refreshedAt,
			warning: freshness.stale
				? { code: 'stale-status', severity: 'info', message: `Status data is from ${freshness.updatedAt}.` }
				: undefined
		};
	} catch (error) {
		return {
			graph: base,
			providerId: provider.id,
			refreshedAt,
			warning: { code: 'stale-status', severity: 'warning', message: (error as Error).message, providerId: provider.id }
		};
	}
}
```

```ts no-check
let current = await refreshRouteStatuses(baseGraph, status);
setInterval(async () => {
	current = await refreshRouteStatuses(baseGraph, status); // always from the base graph, so statuses do not stack
}, 5 * 60_000);
// When planning: planHybridRoute({ graph: current.graph, … }) and show current.warning next to the route
```

> [!TIP]
> Apply each refresh to the **original graph** (`baseGraph`), not to the previous result. That way, when a segment reopens and the remote no longer returns it, its status falls back to the snapshot value.

## Statuses in the UI {#ui}

| Situation | Show |
|---|---|
| Bundled snapshot only | "No live opening information; treated as open" (`assumed-open`) |
| Remote statuses loaded | When the statuses were updated; the reason when the route passes something `restricted` |
| Remote statuses failed | "Live status unavailable, using the snapshot from {date}" (`stale-status` warning) |
| The user allows closed segments | Mark each closed segment in red and mention it in the summary |
