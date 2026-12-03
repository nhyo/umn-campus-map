// A small synthetic campus for the hybrid planner tests.
//
//   x (m):   0      100     250      450     600     700
//   street:  s0 ---- s1 ---- s2 ---- s3 ---- s4 ---- s5     (outdoor ways, y = -10)
//   entr.:   eA      eC      eE      eF      eD      eB     (y = 0)
//   inside:          C1 ======================= D1          (Gopher Way, 500 m, y = 20)
//                            E1 ====== F1                   (Gopher Way, 200 m, y = 30)
//   G: G1 (floor 01) -- stairs -- G2 (floor 02), at x = 900 (Gopher Way building, no entrance)
//
// A and B are not Gopher Way buildings. Walking A -> B outside is 700 m, more than the
// default 350 m connector limit; A -> C -> (Gopher Way) -> D -> B uses two 100 m walks.
import { buildRouteGraph } from '../src/lib/routing/graph.ts';

const LAT = 44.97;
const LNG = -93.24;
const M_LAT = 111_195;
const M_LNG = 111_195 * Math.cos((44.976 * Math.PI) / 180);
export const at = (x, y) => ({ lat: LAT + y / M_LAT, lng: LNG + x / M_LNG });

const source = { source: 'test fixture', sourceLayer: 'derived', convertedAt: '2026-12-03T00:00:00Z' };

export function fixtureData(change = {}) {
	const nodes = [];
	const edges = [];
	const node = (id, type, x, y, extra = {}) => nodes.push({ id, type, ...at(x, y), ...source, ...extra });
	const edge = (id, from, to, mode, extra = {}) => {
		const a = nodes.find((n) => n.id === from);
		const b = nodes.find((n) => n.id === to);
		const length = Math.hypot((a.lng - b.lng) * M_LNG, (a.lat - b.lat) * M_LAT);
		edges.push({
			id,
			from,
			to,
			mode,
			geometry: {
				type: 'LineString',
				coordinates: [
					[a.lng, a.lat],
					[(a.lng + b.lng) / 2, (a.lat + b.lat) / 2],
					[b.lng, b.lat]
				]
			},
			lengthMeters: Math.round(length * 100) / 100,
			estimatedSeconds: Math.round((length / 1.2) * 10) / 10,
			bidirectional: 'unknown',
			direction: 'unknown',
			connectionConfidence: 'inferred',
			crossFloor: false,
			accessible: 'unknown',
			requiresCard: 'unknown',
			environment: 'indoor',
			status: 'unknown',
			temporarilyClosed: false,
			...source,
			...extra,
			...(change[id] ?? {})
		});
	};
	const outdoor = { connectionConfidence: 'inferred', accessible: true, requiresCard: false, direction: 'both', bidirectional: true, environment: 'outdoor', status: 'open', statusSource: 'project rule' };

	const street = [0, 100, 250, 450, 600, 700];
	street.forEach((x, i) => node(`osm:${i}`, 'outdoor', x, -10));
	for (let i = 1; i < street.length; i += 1) {
		edge(`edge:osm:${i}`, `osm:${i - 1}`, `osm:${i}`, 'outdoor', { ...outdoor, highway: 'footway' });
	}
	const entrances = { A: 0, C: 100, E: 250, F: 450, D: 600, B: 700 };
	for (const [building, x] of Object.entries(entrances)) {
		const gopherWay = 'CDEF'.includes(building);
		node(`entrance:${building}`, 'entrance', x, 0, { buildingId: building, name: `${building} entrance`, gopherWay, accessible: true });
		edge(`edge:entrance:${building}/outdoor`, `entrance:${building}`, `osm:${street.indexOf(x)}`, 'outdoor-connection', {
			...outdoor,
			schematicGeometry: true
		});
	}
	node('node:C:01', 'junction', 100, 20, { buildingId: 'C', floor: '01' });
	node('node:D:01', 'junction', 600, 20, { buildingId: 'D', floor: '01' });
	node('node:E:01', 'junction', 250, 30, { buildingId: 'E', floor: '01' });
	node('node:F:01', 'junction', 450, 30, { buildingId: 'F', floor: '01' });
	edge('edge:CD', 'node:C:01', 'node:D:01', 'gopher-way', { buildingId: 'C', floor: '01', segmentId: 'routes:1', connectionConfidence: 'official' });
	edge('edge:EF', 'node:E:01', 'node:F:01', 'gopher-way', { buildingId: 'E', floor: '01', segmentId: 'routes:2', connectionConfidence: 'official' });
	for (const b of 'CDEF') {
		edge(`edge:entrance:${b}/indoor`, `entrance:${b}`, `node:${b}:01`, 'entrance-connection', {
			buildingId: b,
			sameBuilding: true,
			schematicGeometry: true,
			environment: 'mixed'
		});
	}
	node('node:G:01', 'junction', 900, 20, { buildingId: 'G', floor: '01' });
	node('stairs:G', 'stairs', 905, 20, { buildingId: 'G', accessible: false });
	node('node:G:02', 'junction', 910, 20, { buildingId: 'G', floor: '02' });
	const stairs = { buildingId: 'G', accessible: false, transition: { type: 'stairs', viaNodeId: 'stairs:G' } };
	edge('edge:G1', 'node:G:01', 'stairs:G', 'stairs', stairs);
	edge('edge:G2', 'stairs:G', 'node:G:02', 'stairs', stairs);

	const buildings = ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((id) => ({
		id,
		name: `Building ${id}`,
		site: null,
		gopherWay: 'CDEFG'.includes(id),
		labelPoint: null,
		entranceNodeIds: id === 'G' ? [] : [`entrance:${id}`],
		...source
	}));
	const removed = new Set(change.remove ?? []);
	return {
		manifest: {
			version: 'test',
			generatedAt: '2026-12-03T00:00:00Z',
			sourceRetrievedAt: '2026-12-03T00:00:00Z',
			staleAfterSeconds: 10 * 365 * 86400,
			sourceName: 'fixture',
			coverage: [],
			files: {},
			thresholdsMeters: {},
			estimates: {},
			snapshotCheck: { bundledSnapshot: '', matchesOfficial: true, differences: [] },
			sources: [],
			counts: {},
			needsManualReview: []
		},
		nodes,
		edges: edges.filter((e) => !removed.has(e.id)),
		accessPoints: [],
		verticalConnectors: [],
		segmentAttributes: [],
		routeStatus: [],
		buildings
	};
}

export const fixtureGraph = (change) => buildRouteGraph(fixtureData(change));

/** An outdoor provider that walks a three-point line and records every call. */
export function mockProvider(id = 'mock', options = {}) {
	const calls = [];
	return {
		calls,
		provider: {
			id,
			async plan(request) {
				calls.push(request);
				if (options.fail) throw new Error('service unavailable');
				const { origin: a, destination: b } = request;
				const straight = Math.hypot((a.lng - b.lng) * M_LNG, (a.lat - b.lat) * M_LAT);
				return {
					mode: 'outdoor-walk',
					geometry: {
						type: 'LineString',
						coordinates: options.straight
							? [[a.lng, a.lat], [b.lng, b.lat]]
							: [[a.lng, a.lat], [(a.lng + b.lng) / 2, (a.lat + b.lat) / 2 + 0.00001], [b.lng, b.lat]]
					},
					distanceMeters: straight * 1.1,
					estimatedSeconds: (straight * 1.1) / 1.3,
					from: { ...a },
					to: { ...b },
					edgeIds: [],
					providerId: id,
					source: 'external',
					status: 'unknown',
					segments: [],
					instructions: [],
					warnings: [{ code: 'external-provider', severity: 'info', message: 'test', providerId: id }]
				};
			}
		}
	};
}
