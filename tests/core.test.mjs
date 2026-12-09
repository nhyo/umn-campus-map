// umn-campus-map/routing/core: the routing API without the bundled data.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';
import * as core from '../src/lib/routing-core.ts';
import * as full from '../src/lib/routing.ts';

const DATA = new URL('../src/lib/data/routing/', import.meta.url);
const read = async (file) => JSON.parse(await readFile(new URL(file, DATA), 'utf8'));

/** A fetch that serves src/lib/data/routing/ for the URLs in `sources` below. */
const sources = {
	manifest: 'data:manifest.json',
	nodes: 'data:nodes.geojson',
	edges: 'data:edges.geojson',
	accessPoints: 'data:access-points.geojson',
	verticalConnectors: 'data:vertical-connectors.geojson',
	segmentAttributes: 'data:segment-attributes.json',
	routeStatus: 'data:route-status.json',
	outdoorNetwork: 'data:outdoor-network.json',
	buildings: 'data:buildings.json'
};
const localFetch = async (url) => {
	const body = await read(String(url).slice('data:'.length));
	return { ok: true, status: 200, json: async () => body };
};

/** A route without the fields that differ on every call (`id`, `createdAt`). */
const stable = ({ id, createdAt, ...route }) => (void id, void createdAt, route);

const keller = { origin: { buildingId: '01-165', floor: '04' }, destination: { buildingId: '01-165', floor: '02' } };

let graph;
before(async () => {
	graph = await core.loadRouteGraph({ sources, fetch: localFetch });
});

describe('routing/core exports', () => {
	it('exports everything routing does except bundledRouteDataSources', () => {
		const expected = Object.keys(full).filter((name) => name !== 'bundledRouteDataSources').sort();
		assert.deepEqual(Object.keys(core).sort(), expected);
		assert.equal(core.bundledRouteDataSources, undefined);
	});

	it('shares everything that does not involve the bundled data', () => {
		const own = new Set(['loadRouteData', 'loadRouteGraph', 'planHybridRoute', 'createFallbackRoutePlanner']);
		for (const name of Object.keys(core)) {
			if (own.has(name)) assert.notEqual(core[name], full[name], name);
			else assert.equal(core[name], full[name], name);
		}
	});
});

describe('routing/core planners', () => {
	it('plans the same Keller Hall 04 → 02 route as umn-campus-map/routing', async () => {
		const mine = await core.planHybridRoute({ graph, ...keller });
		const theirs = await full.planHybridRoute({ graph, ...keller });
		assert.equal(mine.status, 'success');
		assert.equal(mine.routeStrategy, 'gopher-way-only');
		assert.deepEqual(stable(mine), stable(theirs));
	});

	it('plans the same route as routing does with the bundled graph it loads itself', async () => {
		const bundled = await full.loadRouteGraph({ fetch: (url) => localFetch(`data:${String(url).split('/').pop()}`) });
		const fromBundled = await full.planHybridRoute({ graph: bundled, ...keller });
		const mine = await core.planHybridRoute({ graph, ...keller });
		assert.deepEqual(stable(mine), stable(fromBundled));
	});

	it('throws without a graph', async () => {
		await assert.rejects(() => core.planHybridRoute({ ...keller }), {
			name: 'TypeError',
			message: /needs input\.graph.*umn-campus-map\/routing/
		});
	});

	it('createFallbackRoutePlanner takes a graph or a loader, and nothing else', async () => {
		assert.throws(() => core.createFallbackRoutePlanner({}), { name: 'TypeError', message: /needs options\.graph or options\.loadGraph/ });
		assert.throws(() => core.createFallbackRoutePlanner(), { name: 'TypeError' });

		const withGraph = core.createFallbackRoutePlanner({ graph });
		assert.equal(await withGraph.graph(), graph);
		assert.equal((await withGraph.plan(keller)).status, 'success');

		let loads = 0;
		const lazy = core.createFallbackRoutePlanner({ loadGraph: async () => (loads++, graph) });
		assert.equal(loads, 0);
		assert.equal((await lazy.plan(keller)).status, 'success');
		await lazy.plan(keller);
		assert.equal(loads, 1);
	});

	it('loadRouteData and loadRouteGraph need sources', async () => {
		await assert.rejects(() => core.loadRouteData({}), { name: 'TypeError', message: /needs options\.sources/ });
		await assert.rejects(() => core.loadRouteGraph(), { name: 'TypeError', message: /needs options\.sources/ });
	});
});

describe('validateRouteData bounds hint', () => {
	it('suggests the bounds option only when the default area is used', async () => {
		const data = await core.loadRouteData({ sources, fetch: localFetch });
		const far = { ...data, nodes: [{ ...data.nodes[0], lat: 0, lng: 0 }, ...data.nodes.slice(1)] };
		const byDefault = core.validateRouteData(far).errors.filter((e) => e.check === 'coordinates');
		assert.ok(byDefault.length > 0);
		assert.match(byDefault[0].message, /outside the data bounds; pass the bounds option for data outside the default area$/);
		const given = core.validateRouteData(far, { bounds: core.TWIN_CITIES_BOUNDS }).errors.filter((e) => e.check === 'coordinates');
		assert.match(given[0].message, /outside the data bounds$/);
	});
});
