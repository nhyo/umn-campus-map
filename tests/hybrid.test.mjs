// Hybrid planner on the synthetic campus (tests/fixtures.mjs).
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { at, fixtureData, fixtureGraph, mockProvider } from './fixtures.mjs';
import {
	applyRouteStatuses,
	buildRouteGraph,
	createFallbackBuildingSearchProvider,
	createFallbackOutdoorRoutingProvider,
	createLocalBuildingSearchProvider,
	createRemoteBuildingSearchProvider,
	createRemoteOutdoorRoutingProvider,
	findNearbyGopherWayAccessPoints,
	findNearestRouteNode,
	getRouteInstructions,
	matchPositionToRoute,
	planGopherWayRoute,
	planHybridRoute,
	resolveRouteEndpoint,
	searchResultToEndpoint,
	validatePlannedRoute
} from '../src/lib/routing.ts';

const modes = (route) => route.legs.map((leg) => leg.mode);
const valid = (graph, route, max = 350) => {
	const report = validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: max });
	assert.deepEqual(report.errors, [], JSON.stringify(report.errors));
};

describe('Gopher Way only', () => {
	it('uses the Gopher Way when it connects the endpoints', async () => {
		const graph = fixtureGraph();
		const route = await planHybridRoute({ graph, origin: { buildingId: 'C' }, destination: { buildingId: 'D' } });
		assert.equal(route.status, 'success');
		assert.equal(route.routeStrategy, 'gopher-way-only');
		assert.deepEqual(modes(route), ['gopher-way']);
		assert.deepEqual(route.floors, ['C:01', 'D:01']);
		assert.equal(route.summary.outdoorMeters, 0);
		assert.equal(route.stages[0].outcome, 'found');
		valid(graph, route);
	});

	it('shows floors and stairs transitions', () => {
		const graph = fixtureGraph();
		const route = planGopherWayRoute(graph, { buildingId: 'G', floor: '01' }, { buildingId: 'G', floor: '02' });
		assert.equal(route.routeStrategy, 'gopher-way-only');
		assert.deepEqual(modes(route), ['stairs']);
		assert.equal(route.transitions[0].type, 'stairs');
		assert.equal(route.transitions[0].fromFloor, '01');
		assert.equal(route.transitions[0].toFloor, '02');
	});

	it('never resolves a building to its centre', () => {
		const graph = fixtureGraph();
		const a = resolveRouteEndpoint(graph, { buildingId: 'A' });
		assert.deepEqual(a.nodeIds, ['entrance:A']);
		assert.throws(() => resolveRouteEndpoint(graph, { buildingId: 'Z' }), /No building Z/);
		assert.throws(() => resolveRouteEndpoint(graph, { buildingId: 'C', floor: '09' }), /floor 09/i);
	});
});

describe('Gopher Way with outdoor connectors', () => {
	it('walks a short way to the Gopher Way and back out', async () => {
		const graph = fixtureGraph();
		const route = await planHybridRoute({ graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' } });
		assert.equal(route.status, 'success');
		assert.equal(route.routeStrategy, 'gopher-way-with-outdoor-connector');
		assert.deepEqual(modes(route), ['outdoor-connector', 'entrance', 'gopher-way', 'entrance', 'outdoor-connector']);
		assert.equal(route.summary.outdoorConnectors, 2);
		assert.ok(route.summary.longestOutdoorMeters <= 350);
		assert.ok(route.legs.length > 1);
		assert.ok(route.transitions.some((t) => t.type === 'enter-building'));
		assert.ok(route.transitions.some((t) => t.type === 'exit-building'));
		valid(graph, route);
	});

	it('picks the pair of access points with the shorter outdoor walks', async () => {
		const graph = fixtureGraph();
		const route = await planHybridRoute({ graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' } });
		// Via C / D: 2 × ~110 m outside. Via E / F would be 2 × ~260 m outside.
		const buildings = route.legs.filter((l) => l.mode === 'entrance').map((l) => l.buildingId);
		assert.deepEqual(buildings, ['C', 'D']);
		assert.ok(route.summary.outdoorMeters < 260);
	});

	it('lists nearby access points by walking distance', () => {
		const graph = fixtureGraph();
		const near = findNearbyGopherWayAccessPoints(graph, { buildingId: 'A' });
		assert.deepEqual(
			near.map((c) => c.buildingId),
			['C', 'E']
		);
		assert.ok(near[0].walkingDistanceMeters < near[1].walkingDistanceMeters);
	});

	it('uses a provider only for the short side the local network cannot walk', async () => {
		// A is cut off from the street in the local data.
		const graph = fixtureGraph({ remove: ['edge:osm:1'] });
		const { provider, calls } = mockProvider();
		const route = await planHybridRoute({
			graph,
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			providers: { outdoorRouting: provider }
		});
		assert.equal(route.status, 'success');
		assert.equal(route.routeStrategy, 'gopher-way-with-outdoor-connector');
		assert.equal(route.legs[0].source, 'external');
		assert.equal(route.legs[0].providerId, 'mock');
		assert.equal(route.legs.at(-1).source, 'local');
		assert.ok(route.providerIds.includes('mock'));
		assert.ok(calls.length > 0);
		for (const call of calls) {
			const d = Math.hypot((call.origin.lng - call.destination.lng) * 78655, (call.origin.lat - call.destination.lat) * 111195);
			assert.ok(d <= 350, `provider asked for ${d} m`);
		}
		valid(graph, route);
	});
});

describe('no route', () => {
	it('explains when the outdoor walk would be too long', async () => {
		const graph = fixtureGraph();
		const route = await planHybridRoute({
			graph,
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			preferences: { maxOutdoorDistanceMeters: 50 }
		});
		assert.equal(route.status, 'no-route');
		assert.equal(route.routeStrategy, 'none');
		assert.ok(route.reasons.some((r) => r.includes('within 50 m')));
		assert.ok(route.reasons.some((r) => r.includes('allowFullExternalFallback')));
	});

	it('avoids a closed access point and uses another', async () => {
		const graph = fixtureGraph({ 'edge:entrance:C/indoor': { status: 'closed', temporarilyClosed: true } });
		const route = await planHybridRoute({ graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' } });
		assert.equal(route.status, 'success');
		assert.deepEqual(
			route.legs.filter((l) => l.mode === 'entrance').map((l) => l.buildingId),
			['E', 'F']
		);
		assert.ok(!route.edgeIds.includes('edge:entrance:C/indoor'));
	});

	it('returns no-route when every Gopher Way route is closed', async () => {
		const closed = { status: 'closed', temporarilyClosed: true };
		const graph = fixtureGraph({ 'edge:CD': closed, 'edge:EF': closed });
		const route = await planHybridRoute({ graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' } });
		assert.equal(route.status, 'no-route');
		assert.ok(route.reasons.some((r) => r.includes('closed')));
	});

	it('never treats stairs as accessible; unknown accessibility is accessible unless turned off', async () => {
		const graph = fixtureGraph();
		const stairs = planGopherWayRoute(graph, { buildingId: 'G', floor: '01' }, { buildingId: 'G', floor: '02' }, { requireAccessible: true });
		assert.equal(stairs.status, 'no-route');
		const byDefault = await planHybridRoute({
			graph,
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			preferences: { requireAccessible: true }
		});
		assert.equal(byDefault.status, 'success');
		const strict = await planHybridRoute({
			graph,
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			preferences: { requireAccessible: true, allowUnknownAccessibility: false }
		});
		assert.equal(strict.status, 'no-route');
		assert.ok(strict.reasons.some((r) => r.includes('accessibility is unknown')));
	});

	it('reports a failing provider and still returns no-route without the full fallback', async () => {
		const graph = fixtureGraph({ remove: ['edge:osm:1'] });
		const { provider } = mockProvider('broken', { fail: true });
		const route = await planHybridRoute({
			graph,
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			providers: { outdoorRouting: provider }
		});
		assert.equal(route.status, 'no-route');
		assert.ok(route.warnings.some((w) => w.code === 'provider-error' && w.providerId === 'broken'));
	});

	it('rejects invalid input', async () => {
		const route = await planHybridRoute({ graph: fixtureGraph(), origin: { buildingId: 'nope' }, destination: { buildingId: 'B' } });
		assert.equal(route.status, 'invalid-input');
		assert.equal(route.error.code, 'unknown-building');
	});
});

describe('full external fallback', () => {
	it('is used only when allowed, and is marked', async () => {
		const graph = fixtureGraph();
		const request = { graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' }, preferences: { maxOutdoorDistanceMeters: 50 } };
		assert.equal((await planHybridRoute(request)).status, 'no-route');
		const { provider, calls } = mockProvider('remote');
		const route = await planHybridRoute({ ...request, allowFullExternalFallback: true, providers: { outdoorRouting: provider } });
		assert.equal(route.status, 'success');
		assert.equal(route.routeStrategy, 'full-external-fallback');
		assert.deepEqual(route.providerIds, ['remote']);
		assert.ok(route.warnings.some((w) => w.code === 'no-gopher-way'));
		assert.equal(getRouteInstructions(route)[0], 'This route does not use the Gopher Way indoor network.');
		assert.ok(calls.length >= 1);
		valid(graph, route);
	});

	it('falls back to the local network when the remote provider fails', async () => {
		const graph = fixtureGraph();
		const { provider } = mockProvider('remote', { fail: true });
		const route = await planHybridRoute({
			graph,
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			preferences: { maxOutdoorDistanceMeters: 50, allowFullExternalFallback: true },
			providers: { outdoorRouting: provider }
		});
		assert.equal(route.status, 'success');
		assert.equal(route.routeStrategy, 'full-external-fallback');
		assert.deepEqual(route.providerIds, ['local-osm']);
		assert.ok(route.legs[0].edgeIds.length > 0);
		assert.ok(route.warnings.some((w) => w.code === 'provider-error'));
	});

	it('does not start on a path that is cut off from the network', async () => {
		// A courtyard path, closer to the entrance of A than the street is.
		const data = fixtureData();
		const street = data.edges.find((e) => e.id === 'edge:osm:1');
		const node = data.nodes.find((n) => n.id === 'osm:0');
		data.nodes.push({ ...node, id: 'osm:court1', ...at(0, 3) }, { ...node, id: 'osm:court2', ...at(5, 3) });
		data.edges.push({ ...street, id: 'edge:osm:court', from: 'osm:court1', to: 'osm:court2' });
		const graph = buildRouteGraph(data);
		for (const [from, to] of [['A', 'B'], ['B', 'A']]) {
			const route = await planHybridRoute({
				graph,
				origin: { buildingId: from },
				destination: { buildingId: to },
				preferences: { maxOutdoorDistanceMeters: 50, allowFullExternalFallback: true }
			});
			assert.equal(route.status, 'success');
			assert.equal(route.legs[0].edgeIds.length, 5);
			valid(graph, route);
		}
	});

	it('keeps to the preferences of the request', async () => {
		const graph = fixtureGraph({ 'edge:osm:3': { accessible: false } });
		const request = { graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' }, allowFullExternalFallback: true };
		const limit = { maxOutdoorDistanceMeters: 50 };
		assert.equal((await planHybridRoute({ ...request, preferences: limit })).status, 'success');
		assert.notEqual((await planHybridRoute({ ...request, preferences: { ...limit, requireAccessible: true } })).status, 'success');
	});
});

describe('providers', () => {
	it('maps a remote routing service into a leg and keeps keys out of the package', async () => {
		let seenUrl = '';
		const provider = createRemoteOutdoorRoutingProvider({
			providerId: 'example-directions',
			endpoint: 'https://routing.example/walk',
			requestMapper: (request, endpoint) => ({
				url: `${endpoint}?from=${request.origin.lat},${request.origin.lng}&to=${request.destination.lat},${request.destination.lng}&key=HOST_SUPPLIED`
			}),
			responseMapper: (json) => ({ geometry: json.line, distanceMeters: json.meters, durationSeconds: json.seconds }),
			fetcher: async (url) => {
				seenUrl = url;
				const a = at(0, 0);
				const b = at(50, 10);
				return new Response(JSON.stringify({ line: { type: 'LineString', coordinates: [[a.lng, a.lat], [a.lng, b.lat], [b.lng, b.lat]] }, meters: 60, seconds: 50 }));
			}
		});
		const leg = await provider.plan({ origin: at(0, 0), destination: at(50, 10) });
		assert.equal(leg.providerId, 'example-directions');
		assert.equal(leg.source, 'external');
		assert.equal(leg.distanceMeters, 60);
		assert.ok(seenUrl.includes('key=HOST_SUPPLIED'));
		const files = await readdir(new URL('../src/lib/routing/', import.meta.url));
		for (const file of files) {
			const text = await readFile(new URL(`../src/lib/routing/${file}`, import.meta.url), 'utf8');
			assert.doesNotMatch(text, /(api[_-]?key|access[_-]?token)\s*[:=]\s*['"][A-Za-z0-9_-]{8,}/i, file);
		}
	});

	it('rejects a straight line presented as a long walk, and falls back to the next provider', async () => {
		const straight = mockProvider('straight', { straight: true });
		const good = mockProvider('good');
		const chain = createFallbackOutdoorRoutingProvider([straight.provider, good.provider]);
		const leg = await chain.plan({ origin: at(0, 0), destination: at(300, 0) });
		assert.equal(leg.providerId, 'good');
	});

	it('searches locally first, then remote; a failing provider is skipped', async () => {
		const graph = fixtureGraph();
		const local = createLocalBuildingSearchProvider(null, { graph, aliases: { C: ['Coffee Hall'] } });
		const broken = { id: 'broken', search: async () => { throw new Error('down'); } };
		const remote = createRemoteBuildingSearchProvider({
			providerId: 'remote-search',
			endpoint: 'https://search.example',
			responseMapper: () => [{ buildingId: 'D', name: 'Building D', score: 0.5 }],
			fetcher: async () => new Response('{}')
		});
		const search = createFallbackBuildingSearchProvider([local, broken, remote]);
		const exact = await search.search({ query: 'coffee hall' });
		assert.equal(exact[0].buildingId, 'C');
		assert.equal(exact[0].matchType, 'exact');
		const fuzzy = await search.search({ query: 'building' });
		assert.equal(fuzzy[0].matchType, 'fuzzy');
		const external = await search.search({ query: 'zzz unknown' });
		assert.equal(external[0].matchType, 'external');
		assert.equal(external[0].providerId, 'remote-search');
		const endpoint = searchResultToEndpoint(external[0]);
		assert.equal(endpoint.buildingId, 'D');
		assert.equal(endpoint.lat, undefined);
		const route = await planHybridRoute({ graph, origin: searchResultToEndpoint(exact[0]), destination: endpoint });
		assert.equal(route.status, 'success');
	});
});

describe('position matching and status', () => {
	it('matches positions to the route and flags indoor floors as uncertain', async () => {
		const graph = fixtureGraph();
		const route = await planHybridRoute({ graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' } });
		const outside = matchPositionToRoute(graph, { ...at(50, -10), accuracyMeters: 5 }, route);
		assert.equal(outside.onRoute, true);
		assert.equal(outside.confidence, 'high');
		const indoor = matchPositionToRoute(graph, { ...at(350, 20), accuracyMeters: 5 }, route);
		assert.equal(indoor.onRoute, true);
		assert.equal(indoor.confidence, 'low');
		assert.equal(indoor.floorSource, 'route');
		const manual = matchPositionToRoute(graph, { ...at(350, 20), accuracyMeters: 5, floor: '01' }, route);
		assert.equal(manual.floorSource, 'device');
		const away = matchPositionToRoute(graph, { ...at(350, 300), accuracyMeters: 5 }, route);
		assert.equal(away.onRoute, false);
		assert.equal(away.shouldReroute, true);
		const vague = matchPositionToRoute(graph, { ...at(350, 300), accuracyMeters: 80 }, route);
		assert.equal(vague.shouldReroute, false);
		assert.equal(findNearestRouteNode(graph, { ...at(600, 18), floor: '01' }).id, 'node:D:01');
	});

	it('applies statuses from a provider', async () => {
		const graph = applyRouteStatuses(fixtureGraph(), [
			{ targetType: 'segment', targetId: 'routes:1', status: 'closed', source: 'test', updatedAt: '2026-12-03T00:00:00Z' }
		]);
		const route = await planHybridRoute({ graph, origin: { buildingId: 'A' }, destination: { buildingId: 'B' } });
		assert.ok(route.edgeIds.includes('edge:EF'));
		assert.ok(!route.edgeIds.includes('edge:CD'));
	});
});
