// Route steps, warnings, failure reasons and errors as data (directions, params,
// reasonDetails), their English text, and CampusMap labels made from them.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';
import { fixtureGraph, mockProvider } from './fixtures.mjs';
import {
	EndpointError,
	buildRouteGraph,
	formatRouteDirection,
	formatRouteError,
	formatRouteFailureReason,
	formatRouteWarning,
	getRouteDirections,
	getRouteInstructions,
	parseRouteData,
	planGopherWayRoute,
	planHybridRoute,
	resolveRouteEndpoint
} from '../src/lib/routing.ts';
import { providerLeg } from '../src/lib/routing/legs.ts';
import {
	CAMPUS_MAP_LABELS_ZH_CN,
	DEFAULT_LABELS,
	directionText,
	failedRouteLines,
	resolveLabels,
	routeErrorText
} from '../src/lib/presentation.ts';

const DATA = new URL('../src/lib/data/routing/', import.meta.url);
const read = async (file) => JSON.parse(await readFile(new URL(file, DATA), 'utf8'));

let graph;
before(async () => {
	const manifest = await read('manifest.json');
	const raw = { manifest };
	for (const [key, file] of Object.entries(manifest.files)) raw[key] = await read(file);
	graph = buildRouteGraph(parseRouteData(raw));
});

const keller = { origin: { buildingId: '01-165', floor: '04' }, destination: { buildingId: '01-165', floor: '02' } };

/**
 * Every text of a route equals the English text made from its data. `fromProvider`
 * picks warnings a provider wrote itself: they are passed on as they are.
 */
function assertTextFromData(route, fromProvider = () => false) {
	for (const leg of route.legs) {
		assert.equal(leg.directions.length, leg.instructions.length);
		assert.deepEqual(leg.directions.map(formatRouteDirection), leg.instructions);
		assert.deepEqual(leg.directions.map((d) => directionText(DEFAULT_LABELS, d)), leg.instructions);
	}
	for (const warning of route.warnings) {
		if (!fromProvider(warning)) assert.equal(formatRouteWarning(warning), warning.message, warning.code);
	}
	if (route.reasonDetails) assert.deepEqual(route.reasonDetails.map(formatRouteFailureReason), route.reasons);
	if (route.error) {
		assert.equal(formatRouteError(route.error.code, route.error.params), route.error.message);
		assert.equal(routeErrorText(DEFAULT_LABELS, route.error), route.error.message);
	}
	if (route.status !== 'success') {
		const english = route.reasonDetails ? route.reasons : [route.error.message];
		assert.deepEqual(failedRouteLines(DEFAULT_LABELS, route), english);
	}
}

describe('directions', () => {
	it('describes the Keller Hall elevator as data', async () => {
		const route = await planHybridRoute({ graph, ...keller });
		assertTextFromData(route);
		assert.deepEqual(route.legs[0].directions, [
			{ kind: 'take-elevator', buildingId: '01-165', buildingName: 'Keller Hall', fromFloor: '04', toFloor: '02' }
		]);
		assert.deepEqual(getRouteDirections(route), route.legs[0].directions);
	});

	it('gives directions for every leg of real routes, with the same English text', async () => {
		const pairs = [
			['01-050', '01-068'],
			['02-322', '01-165'],
			['01-165', '01-057'],
			['01-022', '01-123']
		];
		const kinds = new Set();
		for (const [a, b] of pairs) {
			for (const extra of [{}, { requireAccessible: true }, { allowOutdoorConnector: false }]) {
				const route = await planHybridRoute({ graph, origin: { buildingId: a }, destination: { buildingId: b }, ...extra });
				assertTextFromData(route);
				for (const leg of route.legs) for (const d of leg.directions) kinds.add(d.kind);
			}
		}
		for (const kind of ['follow-network', 'enter-building', 'exit-building', 'walk-outdoors']) assert.ok(kinds.has(kind), kind);
	});

	it('keeps a provider text as provider-text', () => {
		const leg = providerLeg({
			providerId: 'remote',
			source: 'external',
			geometry: { type: 'LineString', coordinates: [[-93.23, 44.97], [-93.231, 44.971], [-93.232, 44.972]] },
			from: { lat: 44.97, lng: -93.23 },
			to: { lat: 44.972, lng: -93.232 },
			instructions: ['Head north on Church St']
		});
		assert.deepEqual(leg.directions, [{ kind: 'provider-text', text: 'Head north on Church St', providerId: 'remote' }]);
	});

	it('puts not-using-network first for a full external route, like getRouteInstructions', async () => {
		const { provider } = mockProvider('remote');
		const route = await planHybridRoute({
			graph: fixtureGraph(),
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			preferences: { maxOutdoorDistanceMeters: 50 },
			allowFullExternalFallback: true,
			providers: { outdoorRouting: provider }
		});
		assert.equal(route.routeStrategy, 'full-external-fallback');
		// The mock provider writes its own external-provider warning.
		assertTextFromData(route, (w) => w.code === 'external-provider' && w.message === 'test');
		const steps = getRouteDirections(route, 'Skyway');
		assert.deepEqual(steps[0], { kind: 'not-using-network', networkName: 'Skyway' });
		assert.deepEqual(steps.map(formatRouteDirection), getRouteInstructions(route, 'Skyway'));
		assert.ok(steps.some((d) => d.kind === 'walk-outdoors' && d.external && d.providerId === 'remote'));
	});

	it('reads the instructions of a leg without directions as provider-text', async () => {
		const route = await planHybridRoute({ graph, ...keller });
		const { directions, ...leg } = route.legs[0];
		void directions;
		const steps = getRouteDirections({ ...route, legs: [leg] });
		assert.deepEqual(steps, [{ kind: 'provider-text', text: leg.instructions[0], providerId: leg.providerId }]);
		assert.deepEqual(getRouteDirections({ ...route, status: 'no-route' }), []);
	});
});

describe('warnings, reasons and errors as data', () => {
	it('gives params to snap-distance, provider-error and stale-status warnings', async () => {
		const { provider } = mockProvider('broken', { fail: true });
		const route = await planHybridRoute({
			graph,
			origin: { lat: 44.9746, lng: -93.2325 },
			destination: { lat: 44.9762, lng: -93.2345 },
			allowFullExternalFallback: true,
			providers: {
				outdoorRouting: provider,
				routeStatus: { id: 'live', getStatuses: async () => { throw new Error('timeout'); } }
			}
		});
		assertTextFromData(route);
		const byCode = (code) => route.warnings.find((w) => w.code === code);
		assert.deepEqual(byCode('snap-distance').params, { endpoint: 'origin', distanceMeters: 20.9 });
		assert.equal(byCode('stale-status').params.reason, 'live-unavailable');
		assert.equal(byCode('stale-status').params.detail, 'timeout');
	});

	it('gives reasonDetails for a route that is not found', async () => {
		const route = await planHybridRoute({
			graph: fixtureGraph(),
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			allowOutdoorConnector: false
		});
		assert.equal(route.status, 'no-route');
		assertTextFromData(route);
		assert.deepEqual(route.reasonDetails.slice(0, 2), [{ kind: 'connectors-not-allowed' }, { kind: 'full-fallback-not-allowed' }]);
		assert.deepEqual(route.error.params, { variant: 'general' });
	});

	it('gives params to endpoint errors, with the endpoint they are about', async () => {
		const route = await planHybridRoute({ graph, origin: { buildingId: '01-165', floor: '77' }, destination: { buildingId: '01-068' } });
		assertTextFromData(route);
		assert.equal(route.error.code, 'floor-not-in-network');
		assert.equal(route.error.params.endpoint, 'origin');
		assert.equal(route.error.params.buildingName, 'Keller Hall');
		assert.equal(route.error.params.floor, '77');
		assert.ok(route.error.params.floors.includes('04'));

		const waypoint = await planHybridRoute({
			graph,
			origin: { buildingId: '01-165' },
			waypoints: [{ buildingId: 'nope' }],
			destination: { buildingId: '01-068' }
		});
		assertTextFromData(waypoint);
		assert.deepEqual(waypoint.error.params, { buildingId: 'nope', endpoint: 'waypoint', waypointIndex: 1 });
		assert.match(waypoint.error.message, /^waypoint 1: No building nope/);

		assert.throws(() => resolveRouteEndpoint(graph, { lat: 44.9, lng: -93 }), (error) => {
			assert.ok(error instanceof EndpointError);
			assert.deepEqual(error.params, { maxSnapMeters: 75, lat: 44.9, lng: -93 });
			return true;
		});
	});

	it('gives the network name to a Gopher Way-only failure', () => {
		const route = planGopherWayRoute(fixtureGraph(), { buildingId: 'C' }, { buildingId: 'G' });
		assert.equal(route.status, 'no-route');
		assertTextFromData(route);
		assert.equal(route.error.params.variant, 'network-only');
	});
});

describe('CampusMap labels for steps, reasons and errors', () => {
	it('writes the steps in Chinese with CAMPUS_MAP_LABELS_ZH_CN', async () => {
		const route = await planHybridRoute({ graph, ...keller });
		assert.equal(directionText(CAMPUS_MAP_LABELS_ZH_CN, route.legs[0].directions[0]), '在Keller Hall乘电梯，从 04 层 到 02 层。');
		const walk = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
		for (const leg of walk.legs) {
			for (const d of leg.directions) assert.doesNotMatch(directionText(CAMPUS_MAP_LABELS_ZH_CN, d), /\b(Follow|Walk|Enter|Leave|Take)\b/);
		}
	});

	it('writes reasons and errors in Chinese', async () => {
		const failed = await planHybridRoute({
			graph: fixtureGraph(),
			origin: { buildingId: 'A' },
			destination: { buildingId: 'B' },
			allowOutdoorConnector: false
		});
		const lines = failedRouteLines(CAMPUS_MAP_LABELS_ZH_CN, failed);
		assert.equal(lines[0], '不允许室外连接段（allowOutdoorFallback: false）。');
		const invalid = await planHybridRoute({ graph, origin: { buildingId: '99-999' }, destination: { buildingId: '01-165' } });
		assert.deepEqual(failedRouteLines(CAMPUS_MAP_LABELS_ZH_CN, invalid), ['起点：路线数据中没有建筑 99-999。']);
	});

	it('falls back to the English text for routes without data', () => {
		const old = { status: 'no-route', reasons: ['Old reason.'], error: { code: 'no-route', message: 'Old.' } };
		assert.deepEqual(failedRouteLines(CAMPUS_MAP_LABELS_ZH_CN, old), ['Old reason.']);
		assert.equal(routeErrorText(CAMPUS_MAP_LABELS_ZH_CN, { code: 'custom', message: 'Custom.', params: {} }), 'Custom.');
	});

	it('takes partial overrides of steps, reasons, errors and endpoint names', async () => {
		const labels = resolveLabels({
			directions: { 'take-elevator': (d) => `Lift ${d.fromFloor}→${d.toFloor}` },
			endpointNames: { origin: 'Start' }
		});
		const route = await planHybridRoute({ graph, ...keller });
		assert.equal(directionText(labels, route.legs[0].directions[0]), 'Lift 04→02');
		assert.equal(labels.directions['follow-network'], DEFAULT_LABELS.directions['follow-network']);
		const invalid = await planHybridRoute({ graph, origin: { buildingId: '99-999' }, destination: { buildingId: '01-165' } });
		assert.equal(routeErrorText(labels, invalid.error), 'Start: No building 99-999 in the routing data.');
	});
});
