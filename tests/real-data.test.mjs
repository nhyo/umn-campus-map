// The planners on the bundled routing data (src/lib/data/routing/).
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';
import {
	buildRouteGraph,
	findNearbyGopherWayAccessPoints,
	parseRouteData,
	planHybridRoute,
	planRoute,
	validatePlannedRoute,
	validateRouteData
} from '../src/lib/routing.ts';

const DATA = new URL('../src/lib/data/routing/', import.meta.url);
const read = async (file) => JSON.parse(await readFile(new URL(file, DATA), 'utf8'));

let raw;
let graph;
before(async () => {
	const manifest = await read('manifest.json');
	raw = { manifest };
	for (const [key, file] of Object.entries(manifest.files)) raw[key] = await read(file);
	graph = buildRouteGraph(parseRouteData(raw));
});

const legModes = (route) => route.legs.map((l) => l.mode);
const assertValid = (route) => {
	const report = validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: 350 });
	assert.deepEqual(report.errors, []);
};

describe('bundled data', () => {
	it('passes the data checks', () => {
		const report = validateRouteData(parseRouteData(raw));
		assert.deepEqual(report.errors, []);
	});

	it('plans a Gopher Way-only route between floors of Keller Hall', async () => {
		const route = await planHybridRoute({ graph, origin: { buildingId: '01-165', floor: '04' }, destination: { buildingId: '01-165', floor: '02' } });
		assert.equal(route.status, 'success');
		assert.equal(route.routeStrategy, 'gopher-way-only');
		assert.ok(route.transitions.some((t) => t.type === 'elevator'));
		assertValid(route);
	});

	it('plans building A -> short walk -> Gopher Way -> short walk -> building B', async () => {
		// The Barn (01-050) and Centennial Hall (01-068) are not Gopher Way buildings.
		const started = performance.now();
		const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
		assert.ok(performance.now() - started < 3000);
		assert.equal(route.status, 'success');
		assert.equal(route.routeStrategy, 'gopher-way-with-outdoor-connector');
		const modes = legModes(route);
		assert.equal(modes[0], 'outdoor-connector');
		assert.equal(modes.at(-1), 'outdoor-connector');
		assert.ok(modes.includes('gopher-way'));
		assert.ok(route.summary.gopherWayMeters > 200);
		assert.ok(route.summary.longestOutdoorMeters <= 350);
		assert.ok(route.legs.filter((l) => l.mode === 'outdoor-connector').every((l) => l.edgeIds.length > 0));
		assertValid(route);
	});

	it('lists Gopher Way access points near a building by walking distance', () => {
		const near = findNearbyGopherWayAccessPoints(graph, { buildingId: '01-050' }, { limit: 5 });
		assert.ok(near.length > 0);
		for (let i = 1; i < near.length; i += 1) assert.ok(near[i - 1].walkingDistanceMeters <= near[i].walkingDistanceMeters);
		assert.ok(near.every((c) => c.walkingDistanceMeters <= 350));
	});

	it('does not hand St. Paul -> Minneapolis to an external route unless allowed', async () => {
		const request = { graph, origin: { buildingId: '02-322' }, destination: { buildingId: '01-165' } };
		const route = await planHybridRoute(request);
		assert.equal(route.status, 'no-route');
		assert.ok(route.reasons.length > 0);
		const fallback = await planHybridRoute({ ...request, allowFullExternalFallback: true });
		assert.equal(fallback.status, 'success');
		assert.equal(fallback.routeStrategy, 'full-external-fallback');
		assert.ok(fallback.warnings.some((w) => w.code === 'no-gopher-way'));
		assertValid(fallback);
	});

	it('plans an outdoor route for buildings next to a path that leads nowhere', async () => {
		// Northrop, Rapson Hall and Mechanical Engineering -> Centennial Hall.
		for (const buildingId of ['01-053', '01-112', '01-265']) {
			const route = await planHybridRoute({
				graph,
				origin: { buildingId },
				destination: { buildingId: '01-068' },
				preferences: { allowOutdoorFallback: false },
				allowFullExternalFallback: true
			});
			assert.equal(route.status, 'success', buildingId);
			assertValid(route);
		}
	});
});

describe('project rules', () => {
	it('opens every connection in both directions', () => {
		assert.ok(graph.edges.every((e) => e.status === 'open' && e.statusSource));
		assert.ok(graph.edges.every((e) => e.direction === 'both'));
		assert.ok(!graph.edges.some((e) => e.connectionConfidence === 'unknown'));
	});

	it('joins the short gaps between network parts', () => {
		const gaps = graph.edges.filter((e) => e.id.startsWith('edge:gap:'));
		assert.ok(gaps.some((e) => e.from.includes('02-352') && e.to.includes('02-410')));
	});

	it('links an entrance to every floor of its Gopher Way building', () => {
		const entrance = graph.nodes.find((n) => n.type === 'entrance' && n.buildingId === '01-165');
		const floors = new Set(
			graph.adjacency
				.get(entrance.id)
				.filter((s) => s.edge.mode === 'entrance-connection')
				.map((s) => graph.nodeById.get(s.to).floor)
		);
		assert.ok(floors.size > 1);
	});

	it('enters a building without a mapped entrance at its closest point to an outdoor way', async () => {
		const synthetic = graph.nodes.filter((n) => n.synthetic);
		assert.ok(synthetic.some((n) => n.buildingId === '02-352'));
		const route = await planHybridRoute({ graph, origin: { buildingId: '02-352' }, destination: { buildingId: '02-322' } });
		assert.equal(route.status, 'success');
		assertValid(route);
	});

	it('plans step-free routes by default and links elevators and stairs to every floor', async () => {
		const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' }, preferences: { requireAccessible: true } });
		assert.equal(route.status, 'success');
		assert.ok(!route.legs.some((l) => l.mode === 'stairs'));
		const ruled = graph.edges.filter((e) => e.connectionMethod?.startsWith('project rule: elevators and stairs'));
		assert.ok(ruled.some((e) => e.mode === 'elevator'));
		assert.ok(ruled.some((e) => e.mode === 'stairs' && e.accessible === false));
	});

	it('never changes floors through an entrance', async () => {
		const route = await planHybridRoute({ graph, origin: { buildingId: '01-165', floor: '04' }, destination: { buildingId: '01-165', floor: '02' } });
		assert.ok(!route.legs.some((l) => l.mode === 'entrance'));
		const old = planRoute(graph, { buildingId: '01-165', floor: '04' }, { buildingId: '01-165', floor: '02' });
		assert.ok(!old.steps.some((s) => s.mode === 'entrance-connection'));
	});
});

describe('compatibility', () => {
	it('keeps planRoute() working', () => {
		const route = planRoute(graph, { buildingId: '01-165', floor: '04' }, { buildingId: '01-165', floor: '02' });
		assert.equal(route.found, true);
	});

	it('keeps entrance links when the outdoor ways are in the nodes and edges files', () => {
		// As campus-map-builder writes them for a GeoJSON source: no outdoor network file.
		const { outdoorNetwork, ...rest } = raw;
		void outdoorNetwork;
		const feature = ({ geometry, ...properties }) => ({ type: 'Feature', geometry, properties });
		const outdoorNodes = graph.nodes
			.filter((n) => n.type === 'outdoor')
			.map(({ lat, lng, ...node }) => feature({ ...node, geometry: { type: 'Point', coordinates: [lng, lat] } }));
		const outdoorEdges = graph.edges.filter((e) => e.mode === 'outdoor').map(feature);
		const add = (file, extra) => ({ ...file, features: [...file.features, ...extra] });
		const inline = parseRouteData({ ...rest, nodes: add(raw.nodes, outdoorNodes), edges: add(raw.edges, outdoorEdges) });
		const links = (data) => data.edges.filter((e) => e.mode === 'outdoor-connection').map((e) => e.id).sort();
		assert.ok(links(graph).length > 0);
		assert.deepEqual(links(inline), links(graph));
	});

	it('works without the outdoor network and building list', async () => {
		const { outdoorNetwork, buildings, ...indoorOnly } = raw;
		void outdoorNetwork;
		void buildings;
		const indoor = buildRouteGraph(parseRouteData(indoorOnly));
		assert.ok(!indoor.edges.some((e) => e.mode === 'outdoor' || e.mode === 'outdoor-connection'));
		const route = await planHybridRoute({
			graph: indoor,
			origin: { buildingId: '01-165', floor: '04' },
			destination: { buildingId: '01-165', floor: '02' }
		});
		assert.equal(route.routeStrategy, 'gopher-way-only');
	});
});
