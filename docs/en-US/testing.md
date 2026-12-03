---
title: Testing strategy
description: What a project should test, loading the real data in Node, testing failure paths with fake providers, injecting time into position tracking, and the library's own tests.
sources:
  - tests/hybrid.test.mjs
  - tests/real-data.test.mjs
  - tests/register.mjs
---

# Testing strategy

## Layers {#layers}

| Layer | What to test | Data | Tools |
|---|---|---|---|
| Library | Planning algorithms, providers, matching, data rules | Small fixtures + bundled data | The library's own tests (projects need not repeat them) |
| Project modules (`src/lib/map/*`) | Error categories, caching, pre-checks, throttling, storage | The real bundled data + fake providers | `node:test` or Vitest |
| Components | Rendering of the loading / error / no-route / success states | Fixed `PlannedRoute` objects | `@testing-library/svelte` or Playwright component tests |
| End to end | Search → plan → map → change preferences | The real page | Playwright |

> [!NOTE]
> These docs currently have **no** automated tests of project modules or components. What they have are documentation checks (matching Chinese and English pages and anchors, type checks of code blocks), `svelte-check`, and the prerender checks at build time; see [Docs site](docs-site#checks). The test code below is the recommended approach.

## The library's existing tests {#library-tests}

`npm test` in the library repository (`node --import ./tests/register.mjs --test tests/*.test.mjs`) covers:

- `tests/hybrid.test.mjs` (a small fixture graph): pure Gopher Way, floor and stair transitions, buildings not resolving to their centre; outdoor connectors, choosing the access point pair with shorter outdoor parts, listing access points by walking distance, providers only used for the side local data cannot walk; explaining no route, avoiding a closed entrance, `no-route` when everything is closed, stairs never counting as accessible and `unknown` counting as accessible by default, `no-route` still returned when a provider fails, invalid input; the full fallback only used when allowed and flagged, falling back to local when the remote fails; remote provider mapping with the key kept out of the package, rejecting straight lines, local-first search; position matching and indoor floor uncertainty, applying statuses.
- `tests/real-data.test.mjs` (bundled data): the data checks pass; a pure Gopher Way route between Keller Hall floors; "building A → short walk → Gopher Way → short walk → building B"; St. Paul → Minneapolis not handed to an outdoor route unless allowed; the project rules (everything open both ways, gaps in the network joined, entrances linked to every floor of Gopher Way buildings, buildings with no mapped entrance using the nearest point, elevators and stairs linking every floor, no floor change through entrances); compatibility (`planRoute` still works, and so does a graph without the outdoor network or the building list).

A project does not need to repeat these. When upgrading the library, run them once in the library repository.

## Loading the real data in Node {#node-data}

```ts
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRouteGraph, type RouteGraph } from 'umn-campus-map/routing';

const fileFetch: typeof fetch = async (input) => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	return new Response(await readFile(fileURLToPath(url), 'utf8'));
};

let graph: Promise<RouteGraph> | null = null;
/** One graph for the whole test run (loading takes about a second). */
export const testGraph = () => (graph ??= loadRouteGraph({ fetch: fileFetch }));
```

## What project modules should test {#what-to-test}

### The planning wrapper {#planner-tests}

```ts no-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRouteForUi } from '#site/map/route-planner.js';
import { testGraph } from './graph.js';

test('route between two non-Gopher Way buildings', async () => {
	const outcome = await planRouteForUi(await testGraph(), {
		origin: { buildingId: '01-050' },
		destination: { buildingId: '01-068' }
	});
	assert.equal(outcome.kind, 'route');
	if (outcome.kind !== 'route') return;
	assert.equal(outcome.route.routeStrategy, 'gopher-way-with-outdoor-connector');
	assert.ok(outcome.validation.ok);
	assert.ok(outcome.route.summary.longestOutdoorMeters <= 350);
});

test('unknown origin is reported as origin-not-found', async () => {
	const outcome = await planRouteForUi(await testGraph(), {
		origin: { buildingId: 'nope' },
		destination: { buildingId: '01-068' }
	});
	assert.deepEqual([outcome.kind, outcome.kind === 'error' && outcome.category], ['error', 'origin-not-found']);
});

test('St. Paul to Minneapolis is no-path unless the full fallback is allowed', async () => {
	const graph = await testGraph();
	const request = { origin: { buildingId: '02-322' }, destination: { buildingId: '01-165' } };
	const strict = await planRouteForUi(graph, request);
	assert.equal(strict.kind === 'error' && strict.category, 'no-path');
	const allowed = await planRouteForUi(graph, { ...request, allowFullExternalFallback: true });
	assert.equal(allowed.kind === 'route' && allowed.route.routeStrategy, 'full-external-fallback');
	assert.ok(allowed.kind === 'route' && allowed.notices.includes('non-gopher-way'));
});

test('strict accessibility explains itself', async () => {
	const outcome = await planRouteForUi(await testGraph(), {
		origin: { buildingId: '01-165', floor: '04' },
		destination: { buildingId: '01-152' },
		preferences: { requireAccessible: true, allowUnknownAccessibility: false }
	});
	assert.equal(outcome.kind, 'error');
	assert.ok(outcome.kind === 'error' && outcome.route?.reasons?.some((r) => r.includes('accessibility is unknown')));
});
```

### Failing providers {#provider-tests}

Never call real outside services in tests. Inject fake responses through `fetcher`:

```ts
import { createRemoteOutdoorRoutingProvider, planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const failing = createRemoteOutdoorRoutingProvider({
	providerId: 'remote',
	endpoint: 'https://routing.invalid/route',
	fetcher: async () => new Response('unavailable', { status: 503 }),
	responseMapper: (json) => json as never
});

const route = await planHybridRoute({
	graph,
	origin: { buildingId: '02-322' },
	destination: { buildingId: '01-165' },
	allowFullExternalFallback: true,
	providers: { outdoorRouting: failing }
});
// Expect: still a route (local OSM), providerIds ['local-osm'], and a provider-error warning
console.log(route.status, route.providerIds, route.warnings.some((w) => w.code === 'provider-error'));
```

A failing status provider:

```ts
import { planHybridRoute, type RouteGraph, type RouteStatusProvider } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const down: RouteStatusProvider = { id: 'status-api', getStatuses: async () => Promise.reject(new Error('timeout')) };
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' }, providers: { routeStatus: down } });
console.log(route.warnings.find((w) => w.code === 'stale-status')?.severity); // 'warning'
```

### Position tracking {#tracker-tests}

This site's `createRouteFollower` takes the time as an argument, `update(position, now)`, so tests never actually wait:

```ts no-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouteFollower } from '#site/map/location-tracker.js';

test('reroutes only after 10 s off the route', async () => {
	const graph = await testGraph();
	const route = /* a PlannedRoute from planHybridRoute */ await planned();
	let reroutes = 0;
	const follower = createRouteFollower({ graph, getRoute: () => route, onReroute: () => reroutes++ });
	const off = { lat: 44.9775, lng: -93.2270, accuracyMeters: 8 }; // about 120 m off
	follower.update(off, 0);
	follower.update({ ...off, lat: off.lat + 0.0001 }, 5_000);
	assert.equal(reroutes, 0);
	follower.update({ ...off, lat: off.lat + 0.0002 }, 10_000);
	assert.equal(reroutes, 1);
});
```

### Storage {#storage-tests}

`createRouteStorage(backend)` accepts an in-memory implementation:

```ts no-check
const memory = new Map<string, string>();
const storage = createRouteStorage({ read: (k) => memory.get(k) ?? null, write: (k, v) => void memory.set(k, v) });
storage.setPreferences({ requireAccessible: true, allowFullExternalFallback: true });
assert.deepEqual(storage.load().preferences, { requireAccessible: true }); // the fallback choice is not stored
```

## Component tests {#component-tests}

- Use a fixed `PlannedRoute` JSON (saved once from a real plan) as the fixture instead of planning each time.
- Cover at least: loading, data load failure, `no-route` (shows `reasons`), `invalid-input` (error on the matching input), success (strategy, distance and warnings all shown), `full-external-fallback` (prominent notice).
- `CampusMap` needs Leaflet and browser layout. In jsdom, only check the props it receives; verify map rendering in Playwright.

## When upgrading the library {#upgrades}

1. Read the new version's CHANGELOG and `DATA_SOURCES.md`.
2. Run `validateRouteData` in CI and compare the `checked` counts.
3. Run the project's planning tests again: assertions on building IDs, floors and distances may need updating (the data changes).
4. Assert strategies and categories rather than exact distances; when a distance matters, use a range (such as 900–1100 m).
5. Update the version numbers and measured figures in these docs.
