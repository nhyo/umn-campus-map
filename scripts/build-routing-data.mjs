// Builds the routing data layer (src/lib/data/routing/) from:
//   - the bundled Gopher Way snapshot (src/lib/data/gopher-way/routes.geojson and
//     different-level.geojson), whose `routes:<OBJECTID>` / `differentLevel:<OBJECTID>`
//     ids are kept as segment ids;
//   - the official ArcGIS snapshots in data/sources/arcgis/ (scripts/fetch-routing-sources.mjs).
//
// Rules (see DATA_SOURCES.md, "Routing data"):
//   - A segment's own line is an official path between its two ends ('official').
//   - Two segments are joined only where their endpoints are the *same digitized
//     vertex* (or an endpoint sits exactly on another line's vertex). This is recorded
//     as 'inferred': the services publish no topology table. Lines that merely cross
//     are never joined.
//   - Nodes are per building and floor. Where the floor code changes at a shared
//     vertex, the change goes through an explicit node: an official floor-name-change
//     point or an official elevator point nearby ('inferred' association), or else a
//     placeholder transition node marked 'unknown' / needs-manual-review.
//   - Nothing is assumed accessible, open, card-free or two-way: those values stay
//     'unknown' unless an official layer says otherwise.
//
// The files are written in data format 2.x (neutral names, see src/lib/routing/format.ts);
// everything below works with the library's in-memory names.
//
// Usage: npm run data:routing:build

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { DATA_FORMAT_VERSION, DEFAULT_NETWORK_NAME, convertRouteDataFiles } from '../src/lib/routing/format.ts';

const ROOT = new URL('../', import.meta.url);
const GW_DIR = new URL('src/lib/data/gopher-way/', ROOT);
const SRC_DIR = new URL('data/sources/arcgis/', ROOT);
const OUT_DIR = new URL('src/lib/data/routing/', ROOT);

const SCHEMA_VERSION = DATA_FORMAT_VERSION;
const CONVERTED_AT = new Date().toISOString();

/** Matching thresholds, in metres. Every association made with them is 'inferred'. */
const THRESHOLDS = {
	elevatorAttachMeters: 3,
	floorNameChangeMeters: 5,
	nonAdaMeters: 2,
	accessibleElevatorMatchMeters: 6,
	elevatorClusterMeters: 4,
	entranceNodeMeters: 5,
	entranceBuildingMeters: 3,
	accessibleConnectionMeters: 4,
	stairClusterMeters: 2,
	stairRouteMeters: 10,
	/** Share of a segment inside an official closure area from which it counts as closed. */
	closureFullFraction: 0.5,
	/** Disconnected parts closer than this are joined (project rule). */
	gapCandidateMeters: 5,
	/** How far an entrance may be from the outdoor way vertex it is joined to. */
	entranceOutdoorMeters: 40,
	/** How far a building without an entrance may be from the outdoor way it is joined to. */
	syntheticEntranceOutdoorMeters: 200,
	/** How far an elevator or stairs may be from the floor node it is joined to (project rule). */
	verticalFloorLinkMeters: 100,
	wayfindingAttachMeters: 3,
	infoLabelMeters: 10
};

/** Project defaults for time estimates. None of these come from an official source. */
const ESTIMATES = {
	walkingMetersPerSecond: 1.2,
	stairsMetersPerSecond: 0.6,
	/** Stairs between two floors, on top of walking to them (project estimate). */
	stairsFixedSeconds: 30,
	elevatorFixedSeconds: 45,
	floorTransitionSeconds: 5,
	/** Same-building link between floors: time to find and use stairs or an elevator. */
	sameBuildingFloorChangeSeconds: 60,
	/**
	 * Entrance to a floor other than its own level: a floor change inside the building,
	 * kept above an elevator ride (45 s in and 45 s out) so a door is never a shortcut.
	 */
	entranceFloorChangeSeconds: 120,
	buildingConnectionSeconds: 0
};

// Project rules (maintainer's decision, not official data):
// - no live status is used: every connection is open and can be walked both ways;
// - an entrance leads into every floor of its building and works in and out, with no
//   card or door checks;
// - floors of one building are connected, and floor-code changes without an official
//   transition feature are walked as connected;
// - line ends of two parts of the network within `gapCandidateMeters` are joined;
// - a building without a mapped entrance is entered where its footprint is closest to
//   an outdoor way, and the route continues from the nearest point of the next path.
const OPEN_RULE = 'project rule: every connection is open in both directions (no live status is used)';
const ENTRANCE_RULE = 'project rule: an entrance leads to every floor of its building, in and out, with no card or door checks';
const TRANSITION_RULE = 'project rule: floor-code changes are walked as connected';
const GAP_RULE = 'project rule: line ends closer than the gap threshold are joined';
const VERTICAL_RULE = 'project rule: elevators and stairs serve every floor of their building';
const SYNTHETIC_ENTRANCE_RULE =
	'project rule: building without a mapped entrance, entered where its footprint is closest to an outdoor way';

const COVERAGE = [
	'Minneapolis campus, East Bank (site 01)',
	'Minneapolis campus, West Bank (site 01)',
	'St. Paul campus (site 02)'
];

// ---------------------------------------------------------------------------
// Input

const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));
const index = await readJson(new URL('index.json', SRC_DIR));
const layerMeta = new Map(index.layers.map((layer) => [layer.name, layer]));
const source = async (name) => (await readJson(new URL(`${name}.geojson`, SRC_DIR))).features;

const local = {
	routes: (await readJson(new URL('routes.geojson', GW_DIR))).features,
	differentLevel: (await readJson(new URL('different-level.geojson', GW_DIR))).features
};
const official = {
	routes: await source('GW_ROUTE'),
	differentLevel: await source('GW_PORTION_DIFFERENT_LEVEL')
};
const elevators = await source('GW_ELEVATORS');
const floorNameChanges = await source('GW_FLOOR_NAME_CHANGE');
const nonAda = await source('GW_NON_ADA_ACCESSIBLE');
const qrCodes = await source('GW_QR_CODE_LOCS');
const infoLabels = await source('GW_INFO_LABELS');
const stairLines = await source('GW_FP_LINES_STAIRS');
const levelConnections = await source('GOPHER_WAY_LEVEL_CONNECTIONS');
const entrances = await source('Accessible_Exterior_Entrances');
const accessibleElevators = await source('Accessiblity_Map_Elevators');
const accessibleConnections = await source('Accessibility_Map_Connections');
const buildingFootprints = await source('EGISADMIN_BUILDING_POLYGON_HOSTED');
const closures = await source('GW_WEBMAP_CLOSURES');
// The same closure is drawn in several sketch layers; not every layer has the label text.
const closureText = new Map(
	closures.filter((c) => c.properties.text).map((c) => [c.properties.label, c.properties.text])
);

const LAYER_FOR = { routes: 'GW_ROUTE', differentLevel: 'GW_PORTION_DIFFERENT_LEVEL' };
const sourceName = (layer) => `UMN ArcGIS ${layer}`;
const sourceUrl = (layer) => layerMeta.get(layer)?.url;
const layerUpdatedAt = (layer) => layerMeta.get(layer)?.dataLastEditDate ?? undefined;
const iso = (ms) => (typeof ms === 'number' ? new Date(ms).toISOString() : undefined);

function provenance(layer, objectId, updatedMs) {
	return {
		source: sourceName(layer),
		sourceLayer: layer,
		sourceObjectId: objectId,
		sourceUrl: sourceUrl(layer),
		sourceUpdatedAt: iso(updatedMs) ?? layerUpdatedAt(layer),
		convertedAt: CONVERTED_AT
	};
}

// ---------------------------------------------------------------------------
// Geometry (campus scale: a local equirectangular projection is accurate to well
// under 1 % for distances; lengths use the same haversine as gopher-way-index.ts)

const M_PER_DEG_LAT = 111_195;
const M_PER_DEG_LNG = 111_195 * Math.cos((44.977 * Math.PI) / 180);
const EARTH_RADIUS_M = 6_371_008.8;

function haversine([lng1, lat1], [lng2, lat2]) {
	const toRad = Math.PI / 180;
	const dLat = (lat2 - lat1) * toRad;
	const dLng = (lng2 - lng1) * toRad;
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
	return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

const lineLength = (coords) => {
	let total = 0;
	for (let i = 1; i < coords.length; i += 1) total += haversine(coords[i - 1], coords[i]);
	return total;
};

const dist = (a, b) =>
	Math.hypot((a[0] - b[0]) * M_PER_DEG_LNG, (a[1] - b[1]) * M_PER_DEG_LAT);

/** Distance from p to segment ab, and the closest point. */
function pointToSegment(p, a, b) {
	const ax = (a[0] - p[0]) * M_PER_DEG_LNG;
	const ay = (a[1] - p[1]) * M_PER_DEG_LAT;
	const dx = (b[0] - a[0]) * M_PER_DEG_LNG;
	const dy = (b[1] - a[1]) * M_PER_DEG_LAT;
	const len2 = dx * dx + dy * dy;
	const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
	return {
		distance: Math.hypot(ax + t * dx, ay + t * dy),
		t,
		point: [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
	};
}

function pointToLine(p, coords) {
	let best = { distance: Infinity, index: -1, t: 0, point: null };
	for (let i = 1; i < coords.length; i += 1) {
		const hit = pointToSegment(p, coords[i - 1], coords[i]);
		if (hit.distance < best.distance) best = { ...hit, index: i - 1 };
	}
	return best;
}

const linesOf = (geometry) => {
	if (!geometry) return [];
	if (geometry.type === 'LineString') return [geometry.coordinates];
	if (geometry.type === 'MultiLineString') return geometry.coordinates;
	return [];
};

const ringsOf = (geometry) => {
	if (!geometry) return [];
	if (geometry.type === 'Polygon') return [geometry.coordinates];
	if (geometry.type === 'MultiPolygon') return geometry.coordinates;
	return [];
};

function insideRing([x, y], ring) {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];
		if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

function insidePolygon(point, geometry) {
	return ringsOf(geometry).some(
		(polygon) =>
			insideRing(point, polygon[0]) && !polygon.slice(1).some((hole) => insideRing(point, hole))
	);
}

function distanceToPolygon(point, geometry) {
	if (insidePolygon(point, geometry)) return 0;
	let best = Infinity;
	for (const polygon of ringsOf(geometry)) {
		for (const ring of polygon) best = Math.min(best, pointToLine(point, ring).distance);
	}
	return best;
}

/** Points every `step` metres along a line, ends included. */
function samples(coords, step = 1) {
	const out = [coords[0]];
	for (let i = 1; i < coords.length; i += 1) {
		const n = Math.max(1, Math.ceil(dist(coords[i - 1], coords[i]) / step));
		for (let k = 1; k <= n; k += 1) {
			const t = k / n;
			out.push([
				coords[i - 1][0] + t * (coords[i][0] - coords[i - 1][0]),
				coords[i - 1][1] + t * (coords[i][1] - coords[i - 1][1])
			]);
		}
	}
	return out;
}

const round = (value, digits) => Number(value.toFixed(digits));
const coordKey = ([lng, lat]) => `${lng.toFixed(9)},${lat.toFixed(9)}`;
const latLngId = ([lng, lat]) => `${lat.toFixed(6)},${lng.toFixed(6)}`;

// ---------------------------------------------------------------------------
// Buildings and floors (same rules as parseLocation in gopher-way-index.ts)

const STANDARD_CODE = /^(\d{2})-([0-9A-Z]{3,4})-([0-9A-Z]{2})$/;

function parseLocation(raw, label) {
	const value = typeof raw === 'string' ? raw.trim() : '';
	const name = typeof label === 'string' ? label.trim() : '';
	const match = STANDARD_CODE.exec(value);
	if (match) return { buildingId: `${match[1]}-${match[2]}`, floor: match[3] };
	let floor = 'unspecified';
	let prefix = value;
	const dash = value.lastIndexOf('-');
	if (dash >= 0) {
		floor = value.slice(dash + 1).trim() || 'unspecified';
		prefix = value.slice(0, dash).trim();
	}
	if (name) return { buildingId: `name:${name}`, floor };
	if (prefix) return { buildingId: `raw:${prefix}`, floor };
	return { buildingId: null, floor };
}

const buildingInfoText = await readFile(new URL('src/lib/data/building-info.ts', ROOT), 'utf8');
const buildingTypes = new Map();
for (const match of buildingInfoText.matchAll(/"id": "([^"]+)"[\s\S]*?"buildingType": (null|"[^"]*")/g)) {
	buildingTypes.set(match[1], match[2] === 'null' ? null : JSON.parse(match[2]));
}

/** Official footprints (sites 01 and 02) containing or within `max` metres of a point. */
function footprintsNear(point, max) {
	const hits = [];
	for (const footprint of buildingFootprints) {
		const d = distanceToPolygon(point, footprint.geometry);
		if (d <= max) {
			hits.push({
				buildingId: footprint.properties.SITE_BUILDING,
				name: footprint.properties.BLDG_NAME_LABEL ?? undefined,
				distanceMeters: round(d, 2)
			});
		}
	}
	return hits.sort((a, b) => a.distanceMeters - b.distanceMeters);
}

// ---------------------------------------------------------------------------
// Segments: check the bundled snapshot against the official layers

const segments = [];
const snapshotCheck = { matches: true, differences: [] };

for (const layer of ['routes', 'differentLevel']) {
	const officialById = new Map(official[layer].map((f) => [f.properties.OBJECTID, f]));
	for (const feature of local[layer]) {
		const objectId = feature.properties.OBJECTID;
		const id = `${layer}:${objectId}`;
		const officialFeature = officialById.get(objectId);
		if (!officialFeature) {
			snapshotCheck.matches = false;
			snapshotCheck.differences.push(`${id}: not in the official layer`);
		} else {
			const a = JSON.stringify(linesOf(feature.geometry));
			const b = JSON.stringify(linesOf(officialFeature.geometry));
			const sbfA = feature.properties.SITE_BUILDING_FLOOR;
			const sbfB = officialFeature.properties.SITE_BUILDING_FLOOR;
			if (a !== b || sbfA !== sbfB) {
				snapshotCheck.matches = false;
				snapshotCheck.differences.push(`${id}: geometry or SITE_BUILDING_FLOOR differs`);
			}
		}
		const location = parseLocation(
			feature.properties.SITE_BUILDING_FLOOR,
			feature.properties.BLDG_NAME_LABEL
		);
		segments.push({
			id,
			layer,
			objectId,
			sourceLayer: LAYER_FOR[layer],
			buildingId: location.buildingId,
			floor: location.floor,
			siteBuildingFloor: feature.properties.SITE_BUILDING_FLOOR ?? null,
			buildingName: feature.properties.BLDG_NAME_LABEL ?? null,
			lines: linesOf(feature.geometry),
			createdMs: officialFeature?.properties.CREATED_DATE,
			updatedMs: officialFeature?.properties.LAST_EDITED_DATE
		});
	}
	for (const objectId of officialById.keys()) {
		if (!local[layer].some((f) => f.properties.OBJECTID === objectId)) {
			snapshotCheck.matches = false;
			snapshotCheck.differences.push(`${layer}:${objectId}: only in the official layer`);
		}
	}
}

const segmentById = new Map(segments.map((segment) => [segment.id, segment]));

// ---------------------------------------------------------------------------
// Split points: where a line must be cut so that another feature can attach.

/** Per segment part: Map<vertexIndex | fractional position, {coord, reason}>. */
const splits = new Map();
const partKey = (segmentId, part) => `${segmentId}#${part}`;

function addSplit(segmentId, part, position, coord, reason) {
	const key = partKey(segmentId, part);
	if (!splits.has(key)) splits.set(key, []);
	const list = splits.get(key);
	if (!list.some((entry) => coordKey(entry.coord) === coordKey(coord))) {
		list.push({ position, coord, reason });
	}
}

// (a) An endpoint of one line lies exactly on an interior vertex of another line.
const endpointKeys = new Map();
for (const segment of segments) {
	segment.lines.forEach((line) => {
		for (const coord of [line[0], line.at(-1)]) {
			const key = coordKey(coord);
			if (!endpointKeys.has(key)) endpointKeys.set(key, new Set());
			endpointKeys.get(key).add(segment.id);
		}
	});
}
for (const segment of segments) {
	segment.lines.forEach((line, part) => {
		for (let i = 1; i < line.length - 1; i += 1) {
			const others = endpointKeys.get(coordKey(line[i]));
			if (others && [...others].some((id) => id !== segment.id)) {
				addSplit(segment.id, part, i, line[i], 'shared-vertex');
			}
		}
	});
}

// (b) An official elevator point lies within the threshold of a line but not of its
//     ends: the line is cut at the closest point so the elevator can attach there.
const elevatorAttachments = new Map(); // elevator OBJECTID -> [{segmentId, part, coord}]
for (const elevator of elevators) {
	const p = elevator.geometry.coordinates;
	const attachments = [];
	for (const segment of segments) {
		segment.lines.forEach((line, part) => {
			const hit = pointToLine(p, line);
			if (hit.distance > THRESHOLDS.elevatorAttachMeters) return;
			const ends = [line[0], line.at(-1)].filter(
				(end) => dist(p, end) <= THRESHOLDS.elevatorAttachMeters
			);
			if (ends.length) {
				for (const end of ends) attachments.push({ segmentId: segment.id, part, coord: end });
				return;
			}
			// Snap to an existing vertex when the closest point is one.
			let coord = hit.point;
			let position = hit.index + hit.t;
			if (hit.t === 0) {
				coord = line[hit.index];
				position = hit.index;
			} else if (hit.t === 1) {
				coord = line[hit.index + 1];
				position = hit.index + 1;
			}
			coord = [round(coord[0], 10), round(coord[1], 10)];
			addSplit(segment.id, part, position, coord, 'elevator-projection');
			attachments.push({ segmentId: segment.id, part, coord });
		});
	}
	elevatorAttachments.set(elevator.properties.OBJECTID, attachments);
}

// ---------------------------------------------------------------------------
// Nodes and segment edges

const nodes = new Map(); // id -> node
const nodeByKey = new Map(); // `${coordKey}|${buildingId}|${floor}` -> id
const usedNodeIds = new Set();

function uniqueId(base) {
	let id = base;
	for (let n = 2; usedNodeIds.has(id); n += 1) id = `${base}~${n}`;
	usedNodeIds.add(id);
	return id;
}

function nodeFor(coord, buildingId, floor, origin) {
	const key = `${coordKey(coord)}|${buildingId}|${floor}`;
	let id = nodeByKey.get(key);
	if (!id) {
		id = uniqueId(`node:${buildingId}:${floor}:${latLngId(coord)}`);
		nodeByKey.set(key, id);
		nodes.set(id, {
			id,
			type: 'junction', // set from the degree once all edges exist
			buildingId,
			floor,
			lat: coord[1],
			lng: coord[0],
			source: 'derived from UMN ArcGIS GW_ROUTE / GW_PORTION_DIFFERENT_LEVEL line ends',
			sourceLayer: origin.sourceLayer,
			sourceObjectId: origin.objectId,
			derivedFrom: [],
			convertedAt: CONVERTED_AT
		});
	}
	const node = nodes.get(id);
	if (!node.derivedFrom.includes(origin.segmentId)) node.derivedFrom.push(origin.segmentId);
	return id;
}

const edges = [];
const edgeIds = new Set();
const segmentEdges = new Map(); // segmentId -> [edge]

function addEdge(edge) {
	if (edgeIds.has(edge.id)) throw new Error(`duplicate edge id ${edge.id}`);
	edgeIds.add(edge.id);
	edges.push(edge);
	return edge;
}

for (const segment of segments) {
	segmentEdges.set(segment.id, []);
	segment.lines.forEach((line, part) => {
		const cuts = (splits.get(partKey(segment.id, part)) ?? []).sort(
			(a, b) => a.position - b.position
		);
		// Build pieces: line[0] .. cut1 .. cut2 .. line[end]
		const pieces = [];
		let current = [line[0]];
		let vertex = 1;
		for (const cut of cuts) {
			const whole = Number.isInteger(cut.position);
			const upto = whole ? cut.position : Math.floor(cut.position) + 1;
			for (; vertex < upto; vertex += 1) current.push(line[vertex]);
			current.push(cut.coord);
			if (whole) vertex = cut.position + 1;
			pieces.push(current);
			current = [cut.coord];
		}
		for (; vertex < line.length; vertex += 1) current.push(line[vertex]);
		pieces.push(current);

		pieces.forEach((coords, piece) => {
			const origin = { segmentId: segment.id, sourceLayer: segment.sourceLayer, objectId: segment.objectId };
			const from = nodeFor(coords[0], segment.buildingId, segment.floor, origin);
			const to = nodeFor(coords.at(-1), segment.buildingId, segment.floor, origin);
			const edge = addEdge({
				id: `edge:${segment.id}/${part}-${piece}`,
				from,
				to,
				segmentId: segment.id,
				buildingId: segment.buildingId,
				floor: segment.floor,
				geometry: { type: 'LineString', coordinates: coords },
				lengthMeters: round(lineLength(coords), 2),
				mode: 'gopher-way',
				differentLevel: segment.layer === 'differentLevel',
				connectionConfidence: 'official',
				connectionMethod: 'official-line-geometry',
				crossFloor: false,
				...provenance(segment.sourceLayer, segment.objectId, segment.updatedMs)
			});
			segmentEdges.get(segment.id).push(edge);
		});
	});
}

const graphNodesAt = new Map(); // coordKey -> [node ids] (route nodes only)
for (const node of nodes.values()) {
	const key = coordKey([node.lng, node.lat]);
	if (!graphNodesAt.has(key)) graphNodesAt.set(key, []);
	graphNodesAt.get(key).push(node.id);
}
const routeNodeIds = [...nodes.keys()];

// ---------------------------------------------------------------------------
// Official point features that become nodes

function pointNode(id, type, feature, layer, extra = {}) {
	const [lng, lat] = feature.geometry.coordinates;
	usedNodeIds.add(id);
	const node = {
		id,
		type,
		lat,
		lng,
		...extra,
		...provenance(layer, feature.properties.OBJECTID, feature.properties.EditDate)
	};
	nodes.set(id, node);
	return node;
}

// Elevators (GW_ELEVATORS): one node per official point, on the floor it is drawn on.
const accessibleElevatorUse = new Map();
function nearestAccessibleElevator(point) {
	let best = null;
	for (const feature of accessibleElevators) {
		const d = dist(point, feature.geometry.coordinates);
		if (d <= THRESHOLDS.accessibleElevatorMatchMeters && (!best || d < best.distanceMeters)) {
			best = { feature, distanceMeters: round(d, 2) };
		}
	}
	return best;
}

for (const elevator of elevators) {
	const location = parseLocation(elevator.properties.SITE_BUILDING_FLOOR, null);
	const match = nearestAccessibleElevator(elevator.geometry.coordinates);
	if (match) accessibleElevatorUse.set(match.feature.properties.OBJECTID, true);
	pointNode(`elevator:${elevator.properties.OBJECTID}`, 'elevator', elevator, 'GW_ELEVATORS', {
		buildingId: location.buildingId ?? undefined,
		floor: location.floor,
		name: 'Elevator',
		accessible: match ? true : 'unknown',
		accessibleEvidence: match
			? {
					source: sourceName('Accessiblity_Map_Elevators'),
					sourceObjectId: match.feature.properties.OBJECTID,
					type: match.feature.properties.Type_,
					distanceMeters: match.distanceMeters,
					confidence: 'inferred'
				}
			: undefined,
		requiresCard: 'unknown',
		status: 'open'
	});
}

// Floor name changes: official meaning (web map legend): "Taking elevator not
// required, route continues on same level".
for (const point of floorNameChanges) {
	pointNode(
		`floorNameChange:${point.properties.OBJECTID}`,
		'floor-transition',
		point,
		'GW_FLOOR_NAME_CHANGE',
		{
			name: `Floor name change (${point.properties.Map_Name ?? 'unnamed area'})`,
			transitionKind: 'floor-name-change',
			requiresVerticalMovement: false,
			officialMeaning: 'Taking elevator not required, route continues on same level',
			mapArea: point.properties.Map_Name ?? undefined
		}
	);
}

// QR wayfinding signs.
for (const point of qrCodes) {
	const p = point.geometry.coordinates;
	const nearest = routeNodeIds
		.map((id) => ({ id, d: dist(p, [nodes.get(id).lng, nodes.get(id).lat]) }))
		.sort((a, b) => a.d - b.d)[0];
	pointNode(`wayfinding:${point.properties.OBJECTID}`, 'wayfinding', point, 'GW_QR_CODE_LOCS', {
		name: point.properties.SHORT_DESCRIPTION ?? undefined,
		description: point.properties.LONG_DESCRIPTION ?? undefined,
		attachedNodeId:
			nearest && nearest.d <= THRESHOLDS.wayfindingAttachMeters ? nearest.id : undefined,
		attachConfidence:
			nearest && nearest.d <= THRESHOLDS.wayfindingAttachMeters ? 'inferred' : undefined
	});
}

// ---------------------------------------------------------------------------
// Connector edges

function connectorEdge(id, from, to, props) {
	const a = nodes.get(from);
	const b = nodes.get(to);
	const coords = [
		[a.lng, a.lat],
		[b.lng, b.lat]
	];
	return addEdge({
		id,
		from,
		to,
		geometry: { type: 'LineString', coordinates: coords },
		lengthMeters: round(lineLength(coords), 2),
		crossFloor: Boolean(a.floor && b.floor && a.floor !== b.floor),
		convertedAt: CONVERTED_AT,
		...props
	});
}

// Elevator attachments.
const elevatorNodesOf = new Map(); // route node id -> Set(elevator node id)
for (const elevator of elevators) {
	const elevatorId = `elevator:${elevator.properties.OBJECTID}`;
	const attached = new Set();
	for (const attachment of elevatorAttachments.get(elevator.properties.OBJECTID)) {
		const segment = segmentById.get(attachment.segmentId);
		const key = `${coordKey(attachment.coord)}|${segment.buildingId}|${segment.floor}`;
		const nodeId = nodeByKey.get(key);
		if (!nodeId || attached.has(nodeId)) continue;
		attached.add(nodeId);
		if (!elevatorNodesOf.has(nodeId)) elevatorNodesOf.set(nodeId, new Set());
		elevatorNodesOf.get(nodeId).add(elevatorId);
		const distance = dist(attachment.coord, elevator.geometry.coordinates);
		connectorEdge(`edge:elevator:${elevator.properties.OBJECTID}/${nodeId}`, nodeId, elevatorId, {
			buildingId: nodes.get(elevatorId).buildingId,
			mode: 'elevator',
			connectionConfidence: 'inferred',
			connectionMethod: `route point within ${THRESHOLDS.elevatorAttachMeters} m of an official elevator point (${round(distance, 2)} m)`,
			transition: { type: 'elevator', viaNodeId: elevatorId },
			...provenance('GW_ELEVATORS', elevator.properties.OBJECTID)
		});
	}
	nodes.get(elevatorId).attachedNodeIds = [...attached];
}

// Shared vertices between different buildings / floors.
const fncUse = new Map(); // floorNameChange node id -> [pairs]
const reviewItems = [];
let transitionCount = 0;

function nearestPoint(features, point, max) {
	let best = null;
	for (const feature of features) {
		const d = dist(point, feature.geometry.coordinates);
		if (d <= max && (!best || d < best.d)) best = { feature, d };
	}
	return best;
}

for (const [key, ids] of graphNodesAt) {
	if (ids.length < 2) continue;
	const coord = key.split(',').map(Number);
	for (let i = 0; i < ids.length; i += 1) {
		for (let j = i + 1; j < ids.length; j += 1) {
			const a = nodes.get(ids[i]);
			const b = nodes.get(ids[j]);
			const pair = [a.id, b.id].sort();
			if (a.floor === b.floor) {
				// Same floor code, different buildings: the line ends meet at one vertex.
				const interior = nearestPoint(
					entrances.filter((e) => e.properties.Interior_BldgToBldg_Connection === 'Yes'),
					coord,
					THRESHOLDS.entranceNodeMeters
				);
				connectorEdge(`edge:link:${pair[0]}|${pair[1]}`, pair[0], pair[1], {
					mode: 'building-connection',
					connectionConfidence: 'inferred',
					connectionMethod: 'line ends share one digitized vertex (same floor code, different buildings)',
					evidence: interior
						? [
								{
									source: sourceName('Accessible_Exterior_Entrances'),
									sourceObjectId: interior.feature.properties.OBJECTID,
									note: 'official interior building-to-building accessible connection point nearby',
									distanceMeters: round(interior.d, 2)
								}
							]
						: undefined,
					source: 'derived: shared line end in UMN ArcGIS GW_ROUTE / GW_PORTION_DIFFERENT_LEVEL',
					sourceLayer: [a.sourceLayer, b.sourceLayer].filter((v, k, all) => all.indexOf(v) === k).join('+'),
					sourceObjectId: `${a.derivedFrom[0]}|${b.derivedFrom[0]}`
				});
				continue;
			}

			// Floor codes differ: only through an explicit transition.
			const fnc = nearestPoint(floorNameChanges, coord, THRESHOLDS.floorNameChangeMeters);
			if (fnc) {
				const via = `floorNameChange:${fnc.feature.properties.OBJECTID}`;
				for (const end of pair) {
					const id = `edge:transition:${via}/${end}`;
					if (edgeIds.has(id)) continue;
					connectorEdge(id, end, via, {
						mode: 'floor-transition',
						connectionConfidence: 'inferred',
						connectionMethod: `floor code changes at a shared vertex; official floor-name-change point ${round(fnc.d, 2)} m away`,
						transition: { type: 'floor-name-change', viaNodeId: via, requiresVerticalMovement: false },
						...provenance('GW_FLOOR_NAME_CHANGE', fnc.feature.properties.OBJECTID)
					});
				}
				if (!fncUse.has(via)) fncUse.set(via, []);
				fncUse.get(via).push(pair);
				continue;
			}
			const viaA = elevatorNodesOf.get(a.id) ?? new Set();
			const viaB = elevatorNodesOf.get(b.id) ?? new Set();
			if ([...viaA].some((id) => viaB.has(id))) continue; // already joined by an elevator
			// Same building: joined by the same-building rule below.
			if (a.buildingId === b.buildingId) continue;

			const via = `transition:${latLngId(coord)}`;
			if (!nodes.has(via)) {
				usedNodeIds.add(via);
				nodes.set(via, {
					id: via,
					type: 'floor-transition',
					lat: coord[1],
					lng: coord[0],
					buildingId: a.buildingId === b.buildingId ? a.buildingId : undefined,
					transitionKind: 'unknown',
					needsManualReview: true,
					source: 'placeholder: floor code changes at a shared line end with no official transition feature nearby',
					sourceLayer: 'derived',
					convertedAt: CONVERTED_AT
				});
				transitionCount += 1;
			}
			for (const end of pair) {
				const id = `edge:transition:${via}/${end}`;
				if (edgeIds.has(id)) continue;
				connectorEdge(id, end, via, {
					mode: 'floor-transition',
					connectionConfidence: 'inferred',
					connectionMethod: `${TRANSITION_RULE}: floor code changes at a shared vertex; no floor-name-change point, elevator or stairs found nearby`,
					transition: { type: 'unknown', viaNodeId: via },
					needsManualReview: true,
					source: 'placeholder: walked as connected by project rule; how people change floors here is not in the data',
					sourceLayer: 'derived',
					sourceObjectId: `${a.derivedFrom[0]}|${b.derivedFrom[0]}`
				});
			}
			reviewItems.push({
				kind: 'floor-transition',
				nodeId: via,
				between: pair,
				floors: [a.floor, b.floor],
				buildings: [a.buildingId, b.buildingId],
				reason: 'floor code changes at a shared line end; walked as connected by project rule, but how people move between the two floors is not in the data'
			});
		}
	}
}

// Same building, any floor: parts of the network inside one building are treated as
// connected (project rule, not an official statement). For each building, the
// disconnected parts are joined at their closest pair of route nodes, preferring
// pairs on the same floor; placeholder (`unknown`) links do not count as joined.
// Same floor -> one schematic `hallway` edge; different floors -> two edges through
// a `same-building` transition node.

const sbParent = new Map([...nodes.keys()].map((id) => [id, id]));
const sbFind = (id) => {
	while (sbParent.get(id) !== id) {
		sbParent.set(id, sbParent.get(sbParent.get(id)));
		id = sbParent.get(id);
	}
	return id;
};
for (const edge of edges) {
	if (edge.connectionConfidence !== 'unknown') sbParent.set(sbFind(edge.from), sbFind(edge.to));
}
const nodesByBuilding = new Map();
for (const id of routeNodeIds) {
	const node = nodes.get(id);
	if (!node.buildingId) continue;
	if (!nodesByBuilding.has(node.buildingId)) nodesByBuilding.set(node.buildingId, []);
	nodesByBuilding.get(node.buildingId).push(node);
}
const floorPenaltyMeters = ESTIMATES.sameBuildingFloorChangeSeconds * ESTIMATES.walkingMetersPerSecond;
let sameBuildingLinks = 0;
let sameBuildingTransitions = 0;
for (const [buildingId, list] of nodesByBuilding) {
	const pairs = [];
	for (let i = 0; i < list.length; i += 1) {
		for (let j = i + 1; j < list.length; j += 1) {
			const a = list[i];
			const b = list[j];
			if (sbFind(a.id) === sbFind(b.id)) continue;
			const d = dist([a.lng, a.lat], [b.lng, b.lat]);
			pairs.push({ a, b, d, cost: d + (a.floor === b.floor ? 0 : floorPenaltyMeters) });
		}
	}
	pairs.sort((x, y) => x.cost - y.cost || x.a.id.localeCompare(y.a.id));
	for (const { a, b, d } of pairs) {
		if (sbFind(a.id) === sbFind(b.id)) continue;
		sbParent.set(sbFind(a.id), sbFind(b.id));
		sameBuildingLinks += 1;
		const [from, to] = [a.id, b.id].sort();
		const method = `same building (${buildingId}): parts of the network in one building are treated as connected; closest pair of nodes, ${round(d, 1)} m apart`;
		const common = {
			buildingId,
			connectionConfidence: 'inferred',
			connectionMethod: method,
			schematicGeometry: true,
			sameBuilding: true,
			source: 'derived: same-building rule (project assumption, not in the official data)',
			sourceLayer: 'derived',
			sourceObjectId: `${a.derivedFrom[0]}|${b.derivedFrom[0]}`
		};
		if (a.floor === b.floor) {
			connectorEdge(`edge:same-building:${from}|${to}`, from, to, {
				...common,
				floor: a.floor,
				mode: 'hallway'
			});
			continue;
		}
		const via = uniqueId(`sameBuilding:${buildingId}:${a.floor}-${b.floor}:${latLngId([(a.lng + b.lng) / 2, (a.lat + b.lat) / 2])}`);
		nodes.set(via, {
			id: via,
			type: 'floor-transition',
			lat: (a.lat + b.lat) / 2,
			lng: (a.lng + b.lng) / 2,
			buildingId,
			transitionKind: 'same-building',
			name: `Floor change inside the building (${a.floor} / ${b.floor})`,
			note: 'how to change floors here (stairs or elevator) is not in the data',
			source: common.source,
			sourceLayer: 'derived',
			sourceObjectId: common.sourceObjectId,
			convertedAt: CONVERTED_AT
		});
		sameBuildingTransitions += 1;
		for (const end of [from, to]) {
			connectorEdge(`edge:same-building:${via}/${end}`, end, via, {
				...common,
				mode: 'floor-transition',
				transition: { type: 'same-building', viaNodeId: via }
			});
		}
	}
}

// Info labels -> notes on nearby transition / elevator nodes.
for (const label of infoLabels) {
	const p = label.geometry.coordinates;
	for (const node of nodes.values()) {
		if (node.type !== 'elevator' && node.type !== 'floor-transition') continue;
		if (dist(p, [node.lng, node.lat]) <= THRESHOLDS.infoLabelMeters) {
			node.officialNotes = [
				...(node.officialNotes ?? []),
				{ text: label.properties.LABEL, source: sourceName('GW_INFO_LABELS'), sourceObjectId: label.properties.OBJECTID }
			];
		}
	}
}

// Node types from the final degree.
const degree = new Map();
for (const edge of edges) {
	degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
	degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
}
for (const id of routeNodeIds) {
	nodes.get(id).type = (degree.get(id) ?? 0) <= 1 ? 'endpoint' : 'junction';
}

// ---------------------------------------------------------------------------
// Segment attributes and status

function closureFor(segment) {
	let best = null;
	for (const closure of closures) {
		let inside = 0;
		let total = 0;
		for (const line of segment.lines) {
			for (const point of samples(line, 1)) {
				total += 1;
				if (insidePolygon(point, closure.geometry)) inside += 1;
			}
		}
		if (inside > 0) {
			const fraction = round(inside / total, 3);
			if (!best || fraction > best.fraction) best = { closure, fraction };
		}
	}
	return best;
}

function structureFor(segment) {
	const counts = new Map();
	let total = 0;
	const ids = new Set();
	for (const line of segment.lines) {
		for (const point of samples(line, 2)) {
			total += 1;
			for (const connection of accessibleConnections) {
				for (const cl of linesOf(connection.geometry)) {
					if (pointToLine(point, cl).distance <= THRESHOLDS.accessibleConnectionMeters) {
						const type = connection.properties.Connection_Type;
						counts.set(type, (counts.get(type) ?? 0) + 1);
						ids.add(connection.properties.OBJECTID);
						break;
					}
				}
			}
		}
	}
	const [type, count] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
	return {
		type,
		fraction: total ? round(count / total, 3) : 0,
		objectIds: [...ids].sort((a, b) => a - b)
	};
}

const STRUCTURE = {
	'Accessible Pedestrian Tunnel': 'tunnel',
	'Accessible Pedestrian Skyway': 'skyway',
	'Accessible Pedestrian Ramp': 'ramp'
};

const segmentAttributes = [];
const routeStatus = [];
const webMapClosures = layerMeta.get('GW_WEBMAP_CLOSURES');

for (const segment of segments) {
	const near = nonAda.filter((point) =>
		segment.lines.some(
			(line) => pointToLine(point.geometry.coordinates, line).distance <= THRESHOLDS.nonAdaMeters
		)
	);
	const structure = structureFor(segment);
	const buildingType = buildingTypes.get(segment.buildingId) ?? null;
	const closure = closureFor(segment);
	const lengthMeters = round(
		segment.lines.reduce((sum, line) => sum + lineLength(line), 0),
		2
	);
	const environment = buildingType === 'Parking Structure' ? 'unknown' : 'indoor';
	const accessibilityEvidence = near.map((point) => ({
		source: sourceName('GW_NON_ADA_ACCESSIBLE'),
		sourceObjectId: point.properties.OBJECTID,
		effect: 'not-accessible',
		note: `official "Non-ADA Accessible Connection" point within ${THRESHOLDS.nonAdaMeters} m of the line`,
		confidence: 'inferred'
	}));
	if (structure.type && structure.fraction >= 0.5) {
		accessibilityEvidence.push({
			source: sourceName('Accessibility_Map_Connections'),
			sourceObjectId: structure.objectIds,
			effect: 'informational',
			note: `${round(structure.fraction * 100, 1)} % of the line runs within ${THRESHOLDS.accessibleConnectionMeters} m of an official "${structure.type}" line; this does not make the whole segment accessible`,
			confidence: 'inferred'
		});
	}

	// No live status (project rule): every segment is open. A closure drawn on the
	// official web map is kept as a note only.
	const status = 'open';
	const closureLabel = closure?.closure.properties.label;
	const closureNote = closure
		? `${closureText.get(closureLabel) ?? 'Marked as temporarily closed'} (${closureLabel} closure area on the official web map, ${round(closure.fraction * 100, 1)} % of the segment); ignored by project rule`
		: undefined;

	segmentAttributes.push({
		segmentId: segment.id,
		mode: 'gopher-way',
		differentLevel: segment.layer === 'differentLevel',
		accessible: near.length ? false : 'unknown',
		accessibilityEvidence,
		requiresCard: 'unknown',
		accessRestriction: 'unknown',
		direction: 'both',
		environment,
		environmentBasis:
			environment === 'indoor'
				? 'line is drawn on a building floor plan (SITE_BUILDING_FLOOR); the Gopher Way is an indoor tunnel/skyway/building network'
				: 'building is a parking structure; whether this part is enclosed is not in the data',
		environmentConfidence: 'inferred',
		structure: structure.type && structure.fraction >= 0.5 ? STRUCTURE[structure.type] : 'unknown',
		lengthMeters,
		estimatedSpeedMetersPerSecond: ESTIMATES.walkingMetersPerSecond,
		estimatedSeconds: round(lengthMeters / ESTIMATES.walkingMetersPerSecond, 1),
		estimated: true,
		floor: segment.floor,
		buildingId: segment.buildingId,
		buildingName: segment.buildingName ?? undefined,
		siteBuildingFloor: segment.siteBuildingFloor ?? undefined,
		temporarilyClosed: false,
		partiallyClosed: false,
		status,
		statusSource: OPEN_RULE,
		officialClosureNote: closureNote,
		edgeIds: segmentEdges.get(segment.id).map((edge) => edge.id),
		updatedAt: iso(segment.updatedMs) ?? layerUpdatedAt(segment.sourceLayer),
		sourceCreatedAt: iso(segment.createdMs),
		...provenance(segment.sourceLayer, segment.objectId, segment.updatedMs)
	});

	routeStatus.push({
		targetType: 'segment',
		targetId: segment.id,
		segmentId: segment.id,
		status: 'open',
		reason: OPEN_RULE,
		note: closureNote,
		source: OPEN_RULE,
		updatedAt: CONVERTED_AT
	});
}

const attributesBySegment = new Map(segmentAttributes.map((entry) => [entry.segmentId, entry]));

// Attributes on every edge, so a planner can read one record per edge.
for (const edge of edges) {
	const attrs = edge.segmentId ? attributesBySegment.get(edge.segmentId) : null;
	if (attrs) {
		edge.accessible = attrs.accessible;
		edge.requiresCard = attrs.requiresCard;
		edge.direction = 'both';
		edge.bidirectional = true;
		edge.environment = attrs.environment;
		edge.estimatedSeconds = round(edge.lengthMeters / ESTIMATES.walkingMetersPerSecond, 1);
		edge.status = 'open';
		edge.statusSource = OPEN_RULE;
		edge.temporarilyClosed = false;
		continue;
	}
	edge.direction = 'both';
	edge.bidirectional = true;
	edge.requiresCard = 'unknown';
	edge.environment = 'indoor';
	edge.temporarilyClosed = false;
	edge.status = 'open';
	edge.statusSource = OPEN_RULE;
	if (edge.mode === 'elevator') {
		const elevatorNode = nodes.get(edge.to);
		edge.accessible = elevatorNode.accessible ?? 'unknown';
		edge.estimatedSeconds = ESTIMATES.elevatorFixedSeconds;
	} else if (edge.sameBuilding) {
		// Walking the straight-line gap, plus half the floor-change time on each of the
		// two edges through a same-building transition node.
		edge.accessible = 'unknown';
		edge.estimatedSeconds = round(
			edge.lengthMeters / ESTIMATES.walkingMetersPerSecond +
				(edge.mode === 'floor-transition' ? ESTIMATES.sameBuildingFloorChangeSeconds / 2 : 0),
			1
		);
	} else if (edge.mode === 'floor-transition') {
		edge.accessible = 'unknown';
		edge.estimatedSeconds = ESTIMATES.floorTransitionSeconds;
	} else {
		edge.accessible = 'unknown';
		edge.estimatedSeconds = ESTIMATES.buildingConnectionSeconds;
	}
	edge.environmentConfidence = 'inferred';
}

// ---------------------------------------------------------------------------
// Vertical connectors

const verticalConnectors = [];

// Elevators on the Gopher Way: cluster points of one building drawn on different
// floors at (almost) the same place; each cluster is one connector.
const elevatorClusters = [];
for (const elevator of elevators) {
	const node = nodes.get(`elevator:${elevator.properties.OBJECTID}`);
	const cluster = elevatorClusters.find(
		(c) =>
			c.buildingId === node.buildingId &&
			c.nodes.some((n) => dist([n.lng, n.lat], [node.lng, node.lat]) <= THRESHOLDS.elevatorClusterMeters)
	);
	if (cluster) cluster.nodes.push(node);
	else elevatorClusters.push({ buildingId: node.buildingId, nodes: [node] });
}

for (const cluster of elevatorClusters) {
	const objectIds = cluster.nodes.map((n) => n.sourceObjectId).sort((a, b) => a - b);
	const drawnFloors = [...new Set(cluster.nodes.map((n) => n.floor))];
	const attached = cluster.nodes.flatMap((n) => n.attachedNodeIds ?? []);
	const servedFloors = [...new Set(attached.map((id) => nodes.get(id).floor))];
	const floors = [...new Set([...drawnFloors, ...servedFloors])].sort();
	const accessibleMatch = cluster.nodes.find((n) => n.accessible === true);
	verticalConnectors.push({
		id: `elevator:GW_ELEVATORS:${objectIds[0]}`,
		type: 'elevator',
		buildingId: cluster.buildingId ?? null,
		floors,
		floorsConfidence: servedFloors.some((f) => !drawnFloors.includes(f)) ? 'inferred' : 'official',
		floorsBasis: `floors the official elevator point(s) are drawn on (${drawnFloors.join(', ')})${
			servedFloors.some((f) => !drawnFloors.includes(f))
				? ` plus floors of route lines within ${THRESHOLDS.elevatorAttachMeters} m`
				: ''
		}; other floors the elevator serves are not in the data`,
		fromFloor: floors.length === 2 ? floors[0] : undefined,
		toFloor: floors.length === 2 ? floors[1] : undefined,
		nodeIds: cluster.nodes.map((n) => n.id),
		entryNodeIds: [...new Set(attached)],
		networkAttached: attached.length > 0,
		accessible: accessibleMatch ? true : 'unknown',
		accessibleEvidence: accessibleMatch?.accessibleEvidence,
		requiresCard: 'unknown',
		estimatedSeconds: ESTIMATES.elevatorFixedSeconds,
		estimated: true,
		status: 'open',
		locationConfidence: 'official',
		sourceObjectIds: objectIds,
		officialNotes: cluster.nodes.flatMap((n) => n.officialNotes ?? []),
		...provenance('GW_ELEVATORS', objectIds[0])
	});
}

// Other official accessible elevators / chair lifts (accessibility map), not drawn
// on the Gopher Way map: listed with their location only.
for (const feature of accessibleElevators) {
	if (accessibleElevatorUse.has(feature.properties.OBJECTID)) continue;
	const p = feature.geometry.coordinates;
	const footprint = footprintsNear(p, THRESHOLDS.entranceBuildingMeters)[0];
	verticalConnectors.push({
		id: `elevator:Accessiblity_Map_Elevators:${feature.properties.OBJECTID}`,
		type: 'elevator',
		device: feature.properties.Type_ ?? undefined,
		buildingId: footprint?.buildingId ?? null,
		buildingConfidence: footprint ? 'inferred' : undefined,
		floors: [],
		floorsBasis: 'the accessibility map does not record floors',
		nodeIds: [],
		entryNodeIds: [],
		networkAttached: false,
		lat: p[1],
		lng: p[0],
		accessible: true,
		accessibleEvidence: {
			source: sourceName('Accessiblity_Map_Elevators'),
			sourceObjectId: feature.properties.OBJECTID,
			type: feature.properties.Type_,
			confidence: 'official'
		},
		requiresCard: 'unknown',
		estimatedSeconds: ESTIMATES.elevatorFixedSeconds,
		estimated: true,
		status: 'open',
		locationConfidence: 'official',
		site: feature.properties.Site ?? undefined,
		...provenance('Accessiblity_Map_Elevators', feature.properties.OBJECTID, feature.properties.EditDate)
	});
}

// Floor name changes: no vertical movement (official meaning).
for (const point of floorNameChanges) {
	const id = `floorNameChange:${point.properties.OBJECTID}`;
	const pairs = fncUse.get(id) ?? [];
	const ends = [...new Set(pairs.flat())].map((nodeId) => nodes.get(nodeId));
	const floors = [...new Set(ends.map((n) => n.floor))].sort();
	const buildings = [...new Set(ends.map((n) => n.buildingId))];
	verticalConnectors.push({
		id: `floor-name-change:GW_FLOOR_NAME_CHANGE:${point.properties.OBJECTID}`,
		type: 'floor-name-change',
		buildingId: buildings.length === 1 ? buildings[0] : null,
		buildingIds: buildings,
		floors,
		fromFloor: floors.length === 2 ? floors[0] : undefined,
		toFloor: floors.length === 2 ? floors[1] : undefined,
		floorsBasis: pairs.length
			? `floor codes of the route lines meeting within ${THRESHOLDS.floorNameChangeMeters} m`
			: 'no floor-code change in the route data within the threshold',
		nodeIds: [id],
		entryNodeIds: ends.map((n) => n.id),
		networkAttached: pairs.length > 0,
		requiresVerticalMovement: false,
		officialMeaning: 'Taking elevator not required, route continues on same level',
		accessible: 'unknown',
		requiresCard: 'unknown',
		estimatedSeconds: ESTIMATES.floorTransitionSeconds,
		estimated: true,
		status: 'open',
		locationConfidence: 'official',
		mapArea: point.properties.Map_Name ?? undefined,
		officialNotes: nodes.get(id).officialNotes,
		...provenance('GW_FLOOR_NAME_CHANGE', point.properties.OBJECTID)
	});
}

// Stairs: the official layer is floor-plan linework (CAD layer A-FLOR-STRS) on one
// floor. It shows where stairs are drawn, not which floors they join.
const stairClusters = [];
const bbox = (geometry) => {
	const pts = linesOf(geometry).flat();
	return [
		Math.min(...pts.map((p) => p[0])),
		Math.min(...pts.map((p) => p[1])),
		Math.max(...pts.map((p) => p[0])),
		Math.max(...pts.map((p) => p[1]))
	];
};
const gapMeters = (a, b) =>
	Math.hypot(
		Math.max(0, Math.max(a[0], b[0]) - Math.min(a[2], b[2])) * M_PER_DEG_LNG,
		Math.max(0, Math.max(a[1], b[1]) - Math.min(a[3], b[3])) * M_PER_DEG_LAT
	);
for (const feature of stairLines) {
	const box = bbox(feature.geometry);
	const sbf = feature.properties.SITE_BUILDING_FLOOR;
	const joined = stairClusters.filter(
		(c) => c.sbf === sbf && gapMeters(c.box, box) <= THRESHOLDS.stairClusterMeters
	);
	const merged = {
		sbf,
		box: joined.reduce(
			(acc, c) => [
				Math.min(acc[0], c.box[0]),
				Math.min(acc[1], c.box[1]),
				Math.max(acc[2], c.box[2]),
				Math.max(acc[3], c.box[3])
			],
			box
		),
		objectIds: [feature.properties.OBJECTID, ...joined.flatMap((c) => c.objectIds)]
	};
	for (const c of joined) stairClusters.splice(stairClusters.indexOf(c), 1);
	stairClusters.push(merged);
}
let stairsDropped = 0;
for (const cluster of stairClusters) {
	const location = parseLocation(cluster.sbf, null);
	const center = [(cluster.box[0] + cluster.box[2]) / 2, (cluster.box[1] + cluster.box[3]) / 2];
	const nearRoute = segments.some(
		(segment) =>
			segment.buildingId === location.buildingId &&
			segment.lines.some((line) => pointToLine(center, line).distance <= THRESHOLDS.stairRouteMeters)
	);
	if (!nearRoute) {
		stairsDropped += 1;
		continue;
	}
	const objectIds = cluster.objectIds.sort((a, b) => a - b);
	verticalConnectors.push({
		id: `stairs:GW_FP_LINES_STAIRS:${objectIds[0]}`,
		type: 'stairs',
		buildingId: location.buildingId,
		floors: [location.floor],
		floorsBasis: 'stair linework is drawn on this floor; the floors it joins are not in the data',
		nodeIds: [],
		entryNodeIds: [],
		networkAttached: false,
		lat: round(center[1], 9),
		lng: round(center[0], 9),
		accessible: false,
		accessibleBasis: 'stairs',
		requiresCard: 'unknown',
		estimatedSpeedMetersPerSecond: ESTIMATES.stairsMetersPerSecond,
		estimated: true,
		status: 'open',
		locationConfidence: 'approximate',
		needsManualReview: true,
		sourceObjectIds: objectIds,
		...provenance('GW_FP_LINES_STAIRS', objectIds[0])
	});
}

// ---------------------------------------------------------------------------
// Project rule: elevators and stairs serve every floor of their building. Each one in a
// building with route nodes is joined to the nearest route node of every floor within
// `verticalFloorLinkMeters` (straight schematic links). The floors an elevator or stair
// really serves are not in the data.

const verticalStats = { elevators: 0, stairs: 0, links: 0 };
for (const connector of verticalConnectors) {
	if (connector.type !== 'elevator' && connector.type !== 'stairs') continue;
	const buildingNodes = nodesByBuilding.get(connector.buildingId);
	if (!buildingNodes) continue;
	// The connector's node: an existing elevator node, or a new one at its location.
	let hub = connector.nodeIds.map((id) => nodes.get(id)).find(Boolean);
	if (!hub) {
		const id = connector.id;
		usedNodeIds.add(id);
		hub = {
			id,
			type: connector.type,
			lat: connector.lat,
			lng: connector.lng,
			buildingId: connector.buildingId,
			floor: connector.type === 'stairs' ? connector.floors[0] : undefined,
			name: connector.type === 'stairs' ? 'Stairs' : connector.device ?? 'Elevator',
			accessible: connector.accessible,
			requiresCard: 'unknown',
			status: 'open',
			statusSource: OPEN_RULE,
			source: connector.source,
			sourceLayer: connector.sourceLayer,
			sourceObjectId: connector.sourceObjectId,
			sourceUrl: connector.sourceUrl,
			sourceUpdatedAt: connector.sourceUpdatedAt,
			convertedAt: CONVERTED_AT
		};
		nodes.set(id, hub);
		connector.nodeIds.push(id);
	}
	const point = [hub.lng, hub.lat];
	// Floors the connector already reaches (through any of its nodes).
	const own = new Set(connector.nodeIds);
	const linked = new Set(
		edges.filter((e) => own.has(e.from) || own.has(e.to)).map((e) => nodes.get(own.has(e.from) ? e.to : e.from)?.floor)
	);
	const best = new Map();
	for (const node of buildingNodes) {
		const d = dist(point, [node.lng, node.lat]);
		if (d > THRESHOLDS.verticalFloorLinkMeters) continue;
		if (!best.has(node.floor) || d < best.get(node.floor).d) best.set(node.floor, { node, d });
	}
	let added = 0;
	for (const [floor, { node, d }] of [...best].sort()) {
		if (linked.has(floor)) continue;
		const id = `edge:${connector.type}:${hub.id}/${node.id}`;
		if (edgeIds.has(id)) continue;
		const stairs = connector.type === 'stairs';
		connectorEdge(id, node.id, hub.id, {
			buildingId: connector.buildingId,
			mode: connector.type,
			connectionConfidence: 'inferred',
			connectionMethod: `${VERTICAL_RULE}: joined to the nearest route node of floor ${floor} (${round(d, 1)} m)`,
			transition: { type: connector.type, viaNodeId: hub.id },
			schematicGeometry: true,
			sameBuilding: true,
			accessible: stairs ? false : hub.accessible ?? 'unknown',
			requiresCard: 'unknown',
			direction: 'both',
			bidirectional: true,
			environment: 'indoor',
			environmentConfidence: 'inferred',
			// Half of the ride / climb on each of the two edges through the hub.
			estimatedSeconds: round(
				d / ESTIMATES.walkingMetersPerSecond + (stairs ? ESTIMATES.stairsFixedSeconds : ESTIMATES.elevatorFixedSeconds) / 2,
				1
			),
			estimated: true,
			status: 'open',
			statusSource: OPEN_RULE,
			temporarilyClosed: false,
			source: VERTICAL_RULE,
			sourceLayer: 'derived',
			sourceObjectId: `${connector.id}|${node.id}`
		});
		connector.entryNodeIds.push(node.id);
		added += 1;
	}
	if (!added) continue;
	verticalStats.links += added;
	verticalStats[connector.type === 'stairs' ? 'stairs' : 'elevators'] += 1;
	connector.networkAttached = true;
	connector.floors = [...new Set([...connector.floors, ...best.keys()])].sort();
	connector.floorsConfidence = 'inferred';
	connector.floorsBasis = `${connector.floorsBasis}; ${VERTICAL_RULE}`;
	if (connector.type === 'stairs') connector.needsManualReview = undefined;
}

// ---------------------------------------------------------------------------
// Access points

const accessPoints = [];
const graphNodeList = routeNodeIds.map((id) => nodes.get(id));

function nearestGraphNode(point, max) {
	let best = null;
	for (const node of graphNodeList) {
		const d = dist(point, [node.lng, node.lat]);
		if (d <= max && (!best || d < best.d)) best = { node, d };
	}
	return best;
}

const yesNo = (value) => (value === 'Yes' ? true : value === 'No' ? false : 'unknown');

for (const feature of entrances) {
	const p = feature.geometry.coordinates;
	const footprints = footprintsNear(p, THRESHOLDS.entranceBuildingMeters);
	const interior = feature.properties.Interior_BldgToBldg_Connection === 'Yes';
	const nearest = nearestGraphNode(p, THRESHOLDS.entranceNodeMeters);
	accessPoints.push({
		type: 'Feature',
		geometry: { type: 'Point', coordinates: p },
		properties: {
			id: `entrance:Accessible_Exterior_Entrances:${feature.properties.OBJECTID}`,
			buildingId: footprints[0]?.buildingId ?? null,
			buildingIds: footprints.map((f) => f.buildingId),
			buildingConfidence: footprints.length ? 'inferred' : 'unknown',
			floor: 'unknown',
			type: interior ? 'route-connection' : 'building-entrance',
			name: interior
				? 'Accessible interior building-to-building connection'
				: 'Accessible exterior entrance',
			accessible: true,
			poweredDoor: yesNo(feature.properties.Powered),
			interiorBuildingConnection: yesNo(feature.properties.Interior_BldgToBldg_Connection),
			requiresCard: 'unknown',
			openStatus: 'open',
			connectsToGopherWay: nearest ? true : 'unknown',
			connectedNodeId: nearest?.node.id,
			connectionConfidence: nearest ? 'inferred' : 'unknown',
			connectionDistanceMeters: nearest ? round(nearest.d, 2) : undefined,
			locationConfidence: 'official',
			site: feature.properties.Site ?? undefined,
			...provenance('Accessible_Exterior_Entrances', feature.properties.OBJECTID, feature.properties.EditDate)
		}
	});
}

for (const feature of levelConnections) {
	const p = feature.geometry.coordinates;
	const footprints = footprintsNear(p, THRESHOLDS.entranceBuildingMeters);
	const nearest = nearestGraphNode(p, THRESHOLDS.entranceNodeMeters);
	accessPoints.push({
		type: 'Feature',
		geometry: { type: 'Point', coordinates: p },
		properties: {
			id: `levelConnection:GOPHER_WAY_LEVEL_CONNECTIONS:${feature.properties.OBJECTID}`,
			buildingId: footprints[0]?.buildingId ?? null,
			buildingIds: footprints.map((f) => f.buildingId),
			buildingConfidence: footprints.length ? 'inferred' : 'unknown',
			floor: 'unknown',
			gopherWayLevel: feature.properties.GW_LEVEL ?? undefined,
			type: 'route-connection',
			name: `Gopher Way level connection (${feature.properties.GW_LEVEL ?? '?'})`,
			accessible: 'unknown',
			requiresCard: 'unknown',
			openStatus: 'open',
			connectsToGopherWay: 'unknown',
			connectedNodeId: nearest?.node.id,
			connectionConfidence: nearest ? 'inferred' : 'unknown',
			connectionDistanceMeters: nearest ? round(nearest.d, 2) : undefined,
			locationConfidence: 'approximate',
			needsManualReview: true,
			note: 'from the schematic Gopher Way level layer, which the current official map does not show; GW_LEVEL is a level label, not a SITE_BUILDING_FLOOR floor code',
			...provenance('GOPHER_WAY_LEVEL_CONNECTIONS', feature.properties.OBJECTID)
		}
	});
}

// Status of connectors and access points: no live status is used, all open.
for (const connector of verticalConnectors) {
	routeStatus.push({
		targetType: 'vertical-connector',
		targetId: connector.id,
		status: 'open',
		reason: OPEN_RULE,
		source: OPEN_RULE,
		updatedAt: CONVERTED_AT
	});
}
for (const point of accessPoints) {
	routeStatus.push({
		targetType: 'access-point',
		targetId: point.properties.id,
		status: 'open',
		reason: OPEN_RULE,
		source: OPEN_RULE,
		updatedAt: CONVERTED_AT
	});
}

// ---------------------------------------------------------------------------
// Outdoor network (OpenStreetMap) and building entrances
//
// Project rule (maintainer's decision): outdoor ways have no restrictions — anyone
// may walk them, in both directions, at any time. Only physical facts from OSM are
// kept: steps are not wheelchair-accessible. Motorways and trunk roads are not in
// the snapshot (scripts/fetch-osm-ways.mjs).
//
// Indoor and outdoor networks meet only at building entrances: an official
// accessible exterior entrance or an OSM `entrance=*` node, on or within 3 m of the
// footprint of a building that has Gopher Way nodes. Each entrance is joined to the
// nearest Gopher Way node of its building (same-building rule) and to the nearest
// outdoor way vertex.

const OUTDOOR_RULE = 'project rule: outdoor ways have no restrictions (anyone may walk them)';
const osm = await readJson(new URL('data/sources/osm/ways.json', ROOT));
const osmNodeCoord = (id) => osm.nodes[id];
/** osm.bbox is [south, west, north, east], the same box as the map. */
const insideOsmBox = ([lng, lat]) =>
	lat >= osm.bbox[0] && lat <= osm.bbox[2] && lng >= osm.bbox[1] && lng <= osm.bbox[3];
const outdoorNodeIds = new Set();
const outdoorEdges = [];

// Which OSM nodes become graph vertices: way ends, nodes shared by several ways, and
// vertices chosen for entrances (added below, before the ways are cut).
const useCount = new Map();
for (const way of osm.ways) {
	for (const id of way.nodes) useCount.set(id, (useCount.get(id) ?? 0) + 1);
}
const vertexIds = new Set();
for (const way of osm.ways) {
	vertexIds.add(way.nodes[0]);
	vertexIds.add(way.nodes.at(-1));
	for (const id of way.nodes) if (useCount.get(id) > 1) vertexIds.add(id);
}

// Grid index of every way vertex, for snapping entrances.
const CELL = 0.0005;
const grid = new Map();
const cellKey = (lng, lat) => `${Math.floor(lng / CELL)},${Math.floor(lat / CELL)}`;
for (const id of useCount.keys()) {
	const c = osmNodeCoord(id);
	if (!c || !insideOsmBox(c)) continue;
	const key = cellKey(c[0], c[1]);
	if (!grid.has(key)) grid.set(key, []);
	grid.get(key).push(id);
}
function nearestWayVertex(point, max) {
	const [cx, cy] = [Math.floor(point[0] / CELL), Math.floor(point[1] / CELL)];
	const reach = Math.ceil(max / (CELL * M_PER_DEG_LNG)) + 1;
	let best = null;
	for (let dx = -reach; dx <= reach; dx += 1) {
		for (let dy = -reach; dy <= reach; dy += 1) {
			for (const id of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
				const d = dist(point, osmNodeCoord(id));
				if (d <= max && (!best || d < best.d)) best = { id, d };
			}
		}
	}
	return best;
}

// Entrances of buildings that have Gopher Way nodes.
const EXCLUDED_ENTRANCE = new Set(['emergency', 'exit', 'staircase', 'no']);
const entranceCandidates = [];
for (const feature of entrances) {
	if (feature.properties.Interior_BldgToBldg_Connection === 'Yes') continue;
	entranceCandidates.push({
		id: `entrance:official:${feature.properties.OBJECTID}`,
		point: feature.geometry.coordinates,
		accessible: true,
		accessPointId: `entrance:Accessible_Exterior_Entrances:${feature.properties.OBJECTID}`,
		name: 'Accessible exterior entrance',
		poweredDoor: yesNo(feature.properties.Powered),
		provenance: provenance('Accessible_Exterior_Entrances', feature.properties.OBJECTID, feature.properties.EditDate)
	});
}
for (const entrance of osm.entrances) {
	if (EXCLUDED_ENTRANCE.has(entrance.entrance)) continue;
	const point = osmNodeCoord(entrance.id);
	if (!point) continue;
	// Skip OSM entrances that duplicate an official one.
	if (entranceCandidates.some((e) => e.id.startsWith('entrance:official:') && dist(e.point, point) <= 2)) continue;
	entranceCandidates.push({
		id: `entrance:osm:${entrance.id}`,
		point,
		accessible: entrance.wheelchair === 'yes' ? true : entrance.wheelchair === 'no' ? false : 'unknown',
		name: entrance.name ?? `Entrance (${entrance.entrance})`,
		osmEntrance: entrance.entrance,
		provenance: {
			source: 'OpenStreetMap',
			sourceLayer: 'osm:entrance',
			sourceObjectId: entrance.id,
			sourceUrl: `https://www.openstreetmap.org/node/${entrance.id}`,
			sourceUpdatedAt: osm.osmBase ?? undefined,
			convertedAt: CONVERTED_AT
		}
	});
}

const entranceStats = { candidates: entranceCandidates.length, linked: 0, outdoorOnly: 0, noOutdoorWay: 0, synthetic: 0 };

/** Nearest route node on each floor of a building (an entrance leads to every floor). */
function floorLinks(buildingId, point) {
	const best = new Map();
	for (const node of nodesByBuilding.get(buildingId) ?? []) {
		const d = dist(point, [node.lng, node.lat]);
		const key = node.floor ?? '';
		if (!best.has(key) || d < best.get(key).d) best.set(key, { node, d });
	}
	return [...best.values()].sort((a, b) => a.d - b.d);
}
const buildingsWithEntrance = new Set();
/** Every building (official footprint) that got at least one entrance node: id -> name. */
const entranceBuildings = new Map();
const entranceLinks = [];
for (const candidate of entranceCandidates) {
	// A building with Gopher Way nodes first; otherwise any campus building. Entrances
	// of other buildings join only the outdoor network: they let a route start or end
	// at a real entrance instead of a building's centre.
	const near = footprintsNear(candidate.point, THRESHOLDS.entranceBuildingMeters);
	const footprint = near.find((f) => nodesByBuilding.has(f.buildingId)) ?? near[0];
	if (!footprint) continue;
	const outdoor = nearestWayVertex(candidate.point, THRESHOLDS.entranceOutdoorMeters);
	if (!outdoor) {
		entranceStats.noOutdoorWay += 1;
		continue;
	}
	const indoor = floorLinks(footprint.buildingId, candidate.point);
	vertexIds.add(outdoor.id);
	entranceBuildings.set(footprint.buildingId, footprint.name ?? null);
	entranceLinks.push({ candidate, buildingId: footprint.buildingId, buildingName: footprint.name, outdoor, indoor });
}

// Buildings without a mapped entrance (project rule): the route goes to the building
// itself, entering where its footprint (or, without a footprint, its route network) is
// closest to an outdoor way, and continues from there along the nearest path.
const footprintsByBuilding = new Map();
for (const feature of buildingFootprints) {
	const id = feature.properties.SITE_BUILDING;
	if (!id) continue;
	if (!footprintsByBuilding.has(id)) footprintsByBuilding.set(id, { features: [] });
	footprintsByBuilding.get(id).features.push(feature);
}
for (const buildingId of [...new Set([...footprintsByBuilding.keys(), ...nodesByBuilding.keys()])].sort()) {
	if (entranceBuildings.has(buildingId)) continue;
	const footprint = footprintsByBuilding.get(buildingId);
	const routeNodes = nodesByBuilding.get(buildingId) ?? [];
	const points = footprint
		? footprint.features.flatMap((f) => ringsOf(f.geometry).flatMap((polygon) => samples(polygon[0], 2)))
		: routeNodes.map((node) => [node.lng, node.lat]);
	let best = null;
	for (const point of points) {
		const outdoor = nearestWayVertex(point, THRESHOLDS.syntheticEntranceOutdoorMeters);
		if (outdoor && (!best || outdoor.d < best.outdoor.d)) best = { point, outdoor };
	}
	if (!best) {
		entranceStats.noOutdoorWay += 1;
		continue;
	}
	const feature = footprint?.features[0];
	const name =
		feature?.properties.BLDG_NAME_LABEL ??
		routeNodes.find((node) => node.buildingName)?.buildingName ??
		buildingId.replace(/^name:/, '');
	const candidate = {
		id: `entrance:building:${buildingId}`,
		point: best.point,
		accessible: 'unknown',
		name: 'Building (no mapped entrance)',
		synthetic: true,
		provenance: {
			source: SYNTHETIC_ENTRANCE_RULE,
			sourceLayer: feature ? 'EGISADMIN_BUILDING_POLYGON_HOSTED' : 'derived',
			sourceObjectId: feature?.properties.OBJECTID ?? buildingId,
			sourceUrl: feature ? sourceUrl('EGISADMIN_BUILDING_POLYGON_HOSTED') : undefined,
			convertedAt: CONVERTED_AT
		}
	};
	entranceStats.synthetic += 1;
	vertexIds.add(best.outdoor.id);
	entranceBuildings.set(buildingId, name);
	entranceLinks.push({
		candidate,
		buildingId,
		buildingName: name,
		outdoor: best.outdoor,
		indoor: floorLinks(buildingId, best.point)
	});
}

// Cut the ways at the graph vertices.
const outdoorKeys = new Set();
const osmNodeId = (id) => `osm:${id}`;
function outdoorNode(id) {
	const nodeId = osmNodeId(id);
	if (!outdoorNodeIds.has(nodeId)) {
		const [lng, lat] = osmNodeCoord(id);
		outdoorNodeIds.add(nodeId);
		usedNodeIds.add(nodeId);
		nodes.set(nodeId, { id: nodeId, type: 'outdoor', lat, lng, sourceObjectId: id });
	}
	return nodeId;
}
for (const way of osm.ways) {
	// Overpass returns whole ways; keep only the runs of nodes inside the map box.
	const runs = [];
	let run = [];
	for (const id of way.nodes) {
		const c = osmNodeCoord(id);
		if (c && insideOsmBox(c)) run.push(id);
		else {
			if (run.length >= 2) runs.push(run);
			run = [];
		}
	}
	if (run.length >= 2) runs.push(run);
	const pieces = [];
	for (const ids of runs) {
		let current = [ids[0]];
		for (let i = 1; i < ids.length; i += 1) {
			current.push(ids[i]);
			if (vertexIds.has(ids[i]) && i < ids.length - 1) {
				pieces.push(current);
				current = [ids[i]];
			}
		}
		pieces.push(current);
	}
	// A closed piece (ring) is cut in the middle so no edge starts and ends at one node.
	const split = pieces.flatMap((piece) => {
		if (piece[0] !== piece.at(-1)) return [piece];
		if (piece.length < 4) return [];
		const mid = Math.floor(piece.length / 2);
		vertexIds.add(piece[mid]);
		return [piece.slice(0, mid + 1), piece.slice(mid)];
	});
	split.forEach((piece, k) => {
		if (piece[0] === piece.at(-1)) return;
		const coords = piece.map(osmNodeCoord);
		const lengthMeters = round(lineLength(coords), 2);
		const from = outdoorNode(piece[0]);
		const to = outdoorNode(piece.at(-1));
		const key = `${[from, to].sort().join('|')}|${lengthMeters.toFixed(1)}`;
		if (outdoorKeys.has(key)) return; // the same connection drawn twice in OSM
		outdoorKeys.add(key);
		const steps = way.tags.highway === 'steps';
		outdoorEdges.push({
			id: `edge:osm:${way.id}/${k}`,
			from,
			to,
			geometry: { type: 'LineString', coordinates: coords.map(([x, y]) => [round(x, 7), round(y, 7)]) },
			lengthMeters,
			highway: way.tags.highway,
			accessible: steps ? false : true,
			estimatedSeconds: round(
				lengthMeters / (steps ? ESTIMATES.stairsMetersPerSecond : ESTIMATES.walkingMetersPerSecond),
				1
			),
			sourceObjectId: way.id
		});
	});
}

// Entrance nodes and their two links.
for (const { candidate, buildingId, buildingName, outdoor, indoor } of entranceLinks) {
	const outdoorId = outdoorNode(outdoor.id);
	if (!nodes.has(candidate.id)) {
		usedNodeIds.add(candidate.id);
		nodes.set(candidate.id, {
			id: candidate.id,
			type: 'entrance',
			lat: candidate.point[1],
			lng: candidate.point[0],
			buildingId,
			buildingName,
			gopherWay: indoor.length > 0,
			name: candidate.name,
			synthetic: candidate.synthetic,
			accessible: candidate.accessible,
			poweredDoor: candidate.poweredDoor,
			osmEntrance: candidate.osmEntrance,
			accessPointId: candidate.accessPointId,
			requiresCard: false,
			status: 'open',
			statusSource: ENTRANCE_RULE,
			...candidate.provenance
		});
	}
	if (indoor.length) {
		buildingsWithEntrance.add(buildingId);
		if (!candidate.synthetic) entranceStats.linked += 1;
	} else if (!candidate.synthetic) {
		entranceStats.outdoorOnly += 1;
	}
	connectorEdge(`edge:entrance:${candidate.id}/outdoor`, candidate.id, outdoorId, {
		mode: 'outdoor-connection',
		connectionConfidence: 'inferred',
		connectionMethod: candidate.synthetic
			? `${SYNTHETIC_ENTRANCE_RULE} (${round(outdoor.d, 1)} m to the nearest outdoor way vertex)`
			: `entrance joined to the nearest outdoor way vertex (${round(outdoor.d, 1)} m)`,
		schematicGeometry: true,
		accessible: true,
		requiresCard: false,
		direction: 'both',
		bidirectional: true,
		environment: 'outdoor',
		estimatedSeconds: round(outdoor.d / ESTIMATES.walkingMetersPerSecond, 1),
		status: 'open',
		statusSource: OUTDOOR_RULE,
		temporarilyClosed: false,
		source: 'derived: entrance to OpenStreetMap way',
		sourceLayer: 'derived',
		sourceObjectId: `${candidate.provenance.sourceObjectId}|${outdoor.id}`
	});
	// The floor of an entrance is not in the data: its nearest floor is taken as the
	// entrance level, and reaching the other floors adds an estimated floor change inside
	// the building (so a door is never a shortcut between floors).
	indoor.forEach(({ node, d }, index) => {
		const floorChange = index === 0 ? 0 : ESTIMATES.entranceFloorChangeSeconds;
		connectorEdge(`edge:entrance:${candidate.id}/indoor:${node.floor ?? 'none'}`, candidate.id, node.id, {
			buildingId,
			mode: 'entrance-connection',
			connectionConfidence: 'inferred',
			connectionMethod: `${ENTRANCE_RULE}: joined to the nearest route node of floor ${node.floor ?? '?'} of ${buildingId} (${round(d, 1)} m)`,
			schematicGeometry: true,
			sameBuilding: true,
			accessible: candidate.accessible === false ? false : 'unknown',
			requiresCard: false,
			direction: 'both',
			bidirectional: true,
			environment: 'mixed',
			environmentConfidence: 'inferred',
			estimatedSeconds: round(d / ESTIMATES.walkingMetersPerSecond + floorChange, 1),
			entranceLevel: index === 0,
			status: 'open',
			statusSource: ENTRANCE_RULE,
			temporarilyClosed: false,
			source: candidate.synthetic ? SYNTHETIC_ENTRANCE_RULE : 'derived: entrance to Gopher Way (project rule)',
			sourceLayer: 'derived',
			sourceObjectId: `${candidate.provenance.sourceObjectId}|${node.id}`
		});
	});
}
for (const point of accessPoints) {
	const node = nodes.get(point.properties.id.replace('entrance:Accessible_Exterior_Entrances:', 'entrance:official:'));
	if (node?.type === 'entrance') point.properties.graphNodeId = node.id;
}
const buildingsWithoutEntrance = [...nodesByBuilding.keys()].filter((id) => !buildingsWithEntrance.has(id)).sort();
if (buildingsWithoutEntrance.length) {
	reviewItems.push({
		kind: 'building-without-entrance',
		buildings: buildingsWithoutEntrance,
		reason: 'no entrance, and no outdoor way within the synthetic-entrance distance, so their indoor network has no link to outdoor ways'
	});
}

// ---------------------------------------------------------------------------
// Gaps between disconnected parts of the graph: route nodes of different components
// that lie close together are joined (project rule).

const parent = new Map([...nodes.keys()].map((id) => [id, id]));
const find = (id) => {
	while (parent.get(id) !== id) {
		parent.set(id, parent.get(parent.get(id)));
		id = parent.get(id);
	}
	return id;
};
// Gaps are looked for in the indoor network only: two Gopher Way parts that a long
// walk outside happens to join still get their direct link.
const isIndoorEdge = (edge) => edge.mode !== 'outdoor-connection' && edge.mode !== 'outdoor';
for (const edge of edges) if (isIndoorEdge(edge)) parent.set(find(edge.from), find(edge.to));
const gapCandidates = new Map();
for (let i = 0; i < graphNodeList.length; i += 1) {
	for (let j = i + 1; j < graphNodeList.length; j += 1) {
		const a = graphNodeList[i];
		const b = graphNodeList[j];
		const ca = find(a.id);
		const cb = find(b.id);
		if (ca === cb) continue;
		const d = dist([a.lng, a.lat], [b.lng, b.lat]);
		if (d > THRESHOLDS.gapCandidateMeters) continue;
		const key = [ca, cb].sort().join('|');
		const current = gapCandidates.get(key);
		if (!current || d < current.distanceMeters) {
			gapCandidates.set(key, {
				kind: 'connection-candidate',
				between: [a.id, b.id],
				floors: [a.floor, b.floor],
				buildings: [a.buildingId, b.buildingId],
				distanceMeters: round(d, 2),
				reason: 'line ends of two disconnected parts of the network lie close together but do not share a vertex; joined by project rule'
			});
		}
	}
}
let joinedGaps = 0;
for (const gap of [...gapCandidates.values()].sort((x, y) => x.distanceMeters - y.distanceMeters)) {
	const [a, b] = gap.between.map((id) => nodes.get(id));
	if (find(a.id) === find(b.id)) continue;
	const sameBuilding = a.buildingId === b.buildingId;
	const gapEdge = (id, from, to, props) =>
		connectorEdge(id, from, to, {
			connectionConfidence: 'inferred',
			connectionMethod: `${GAP_RULE} (${gap.distanceMeters} m apart)`,
			schematicGeometry: true,
			accessible: 'unknown',
			requiresCard: 'unknown',
			direction: 'both',
			bidirectional: true,
			environment: 'indoor',
			estimatedSeconds: round(gap.distanceMeters / 2 / ESTIMATES.walkingMetersPerSecond, 1),
			status: 'open',
			statusSource: OPEN_RULE,
			temporarilyClosed: false,
			source: GAP_RULE,
			sourceLayer: 'derived',
			sourceObjectId: `${a.id}|${b.id}`,
			...props
		});
	if (a.floor === b.floor) {
		gapEdge(`edge:gap:${a.id}/${b.id}`, a.id, b.id, {
			buildingId: sameBuilding ? a.buildingId : undefined,
			mode: sameBuilding ? 'hallway' : 'building-connection',
			floor: a.floor,
			sameBuilding: sameBuilding || undefined,
			estimatedSeconds: round(gap.distanceMeters / ESTIMATES.walkingMetersPerSecond, 1)
		});
	} else {
		// Different floor codes: through a transition node, like other floor changes.
		const coord = [(a.lng + b.lng) / 2, (a.lat + b.lat) / 2];
		const via = `transition:gap:${latLngId(coord)}`;
		usedNodeIds.add(via);
		nodes.set(via, {
			id: via,
			type: 'floor-transition',
			lat: coord[1],
			lng: coord[0],
			buildingId: sameBuilding ? a.buildingId : undefined,
			transitionKind: 'unknown',
			source: `${GAP_RULE}; floor codes differ (${a.floor} / ${b.floor})`,
			sourceLayer: 'derived',
			convertedAt: CONVERTED_AT
		});
		for (const end of [a, b]) {
			gapEdge(`edge:gap:${via}/${end.id}`, end.id, via, {
				buildingId: end.buildingId,
				mode: 'floor-transition',
				transition: { type: 'unknown', viaNodeId: via }
			});
		}
	}
	parent.set(find(a.id), find(b.id));
	joinedGaps += 1;
}
const indoorComponentCount = new Set(graphNodeList.map((node) => find(node.id))).size;
for (const edge of [...edges.filter((e) => !isIndoorEdge(e)), ...outdoorEdges]) parent.set(find(edge.from), find(edge.to));
const componentCount = new Set(graphNodeList.map((node) => find(node.id))).size;

// ---------------------------------------------------------------------------
// Output

const stripUndefined = (value) => JSON.parse(JSON.stringify(value));

const nodeFeatures = [...nodes.values()]
	.filter((node) => node.type !== 'outdoor')
	.map((node) => ({
		type: 'Feature',
		geometry: { type: 'Point', coordinates: [node.lng, node.lat] },
		properties: node
	}));

// The outdoor network is stored compactly in outdoor-network.json (see
// parseOutdoorNetwork() in src/lib/routing/parse.ts): one row per edge,
// [wayId, piece, fromOsmNodeId, toOsmNodeId, highwayIndex, lengthCentimetres,
// encoded polyline (precision 6)]. Nodes are the first / last points of the edges;
// shared values sit once in `edgeDefaults` / `nodeDefaults`.
function encodePolyline(coords, precision = 6) {
	const factor = 10 ** precision;
	let out = '';
	let prevLat = 0;
	let prevLng = 0;
	const encode = (value) => {
		let v = value < 0 ? ~(value << 1) : value << 1;
		while (v >= 0x20) {
			out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
			v >>= 5;
		}
		out += String.fromCharCode(v + 63);
	};
	for (const [lng, lat] of coords) {
		const la = Math.round(lat * factor);
		const ln = Math.round(lng * factor);
		encode(la - prevLat);
		encode(ln - prevLng);
		prevLat = la;
		prevLng = ln;
	}
	return out;
}
const osmProvenance = {
	source: 'OpenStreetMap (© OpenStreetMap contributors, ODbL)',
	sourceUpdatedAt: osm.osmBase ?? undefined,
	convertedAt: CONVERTED_AT
};
const highways = [...new Set(outdoorEdges.map((e) => e.highway))].sort();
const outdoorNetwork = {
	format: 'umn-campus-map/outdoor-network@1',
	columns: ['wayId', 'piece', 'fromOsmNodeId', 'toOsmNodeId', 'highwayIndex', 'lengthCentimetres', 'polyline6'],
	highways,
	speeds: {
		walkingMetersPerSecond: ESTIMATES.walkingMetersPerSecond,
		stairsMetersPerSecond: ESTIMATES.stairsMetersPerSecond
	},
	nodeDefaults: { type: 'outdoor', sourceLayer: 'osm:node', ...osmProvenance },
	edgeDefaults: {
		mode: 'outdoor',
		connectionConfidence: 'inferred',
		connectionMethod: 'OpenStreetMap way; joined to other ways only at shared OSM nodes',
		crossFloor: false,
		requiresCard: false,
		direction: 'both',
		bidirectional: true,
		environment: 'outdoor',
		status: 'open',
		statusSource: OUTDOOR_RULE,
		temporarilyClosed: false,
		sourceLayer: 'osm:highway',
		...osmProvenance
	},
	edges: outdoorEdges.map((edge) => {
		const [wayId, piece] = edge.id.slice('edge:osm:'.length).split('/').map(Number);
		return [
			wayId,
			piece,
			Number(edge.from.slice(4)),
			Number(edge.to.slice(4)),
			highways.indexOf(edge.highway),
			Math.round(edge.lengthMeters * 100),
			encodePolyline(edge.geometry.coordinates)
		];
	})
};

// Buildings a route can start or end at: Gopher Way buildings and every campus
// building with an entrance node. `labelPoint` is for display and search ranking only,
// never a route endpoint.
const segmentNameByBuilding = new Map(segments.filter((x) => x.buildingName).map((x) => [x.buildingId, x.buildingName]));
const footprintByBuilding = new Map(buildingFootprints.map((f) => [f.properties.SITE_BUILDING, f]));
const routingBuildings = [...new Set([...nodesByBuilding.keys(), ...entranceBuildings.keys()])]
	.sort()
	.map((id) => {
		const footprint = footprintByBuilding.get(id);
		const ring = footprint
			? (footprint.geometry.type === 'Polygon' ? footprint.geometry.coordinates : footprint.geometry.coordinates.flat())[0]
			: (nodesByBuilding.get(id) ?? []).map((n) => [n.lng, n.lat]);
		const xs = ring.map((c) => c[0]);
		const ys = ring.map((c) => c[1]);
		const gwName = segmentNameByBuilding.get(id);
		const entranceNodeIds = [...nodes.values()].filter((n) => n.type === 'entrance' && n.buildingId === id).map((n) => n.id);
		return {
			id,
			name: entranceBuildings.get(id) ?? footprint?.properties.BLDG_NAME_LABEL ?? gwName ?? id.replace(/^name:/, ''),
			site: /^\d\d-/.test(id) ? id.slice(0, 2) : null,
			gopherWay: nodesByBuilding.has(id),
			labelPoint: xs.length ? [round((Math.min(...xs) + Math.max(...xs)) / 2, 6), round((Math.min(...ys) + Math.max(...ys)) / 2, 6)] : null,
			entranceNodeIds,
			source: footprint ? 'UMN ArcGIS EGISADMIN_BUILDING_POLYGON_HOSTED' : 'UMN ArcGIS GW_ROUTE',
			sourceLayer: footprint ? 'EGISADMIN_BUILDING_POLYGON_HOSTED' : 'GW_ROUTE',
			sourceObjectId: footprint?.properties.OBJECTID ?? id,
			convertedAt: CONVERTED_AT
		};
	});

const edgeFeatures = edges.map(({ geometry, ...properties }) => ({
	type: 'Feature',
	geometry,
	properties
}));

const connectorFeatures = verticalConnectors.map((connector) => {
	let coords = connector.lat !== undefined ? [connector.lng, connector.lat] : null;
	if (!coords && connector.nodeIds.length) {
		const n = connector.nodeIds.map((id) => nodes.get(id));
		coords = [
			n.reduce((s, x) => s + x.lng, 0) / n.length,
			n.reduce((s, x) => s + x.lat, 0) / n.length
		];
	}
	return {
		type: 'Feature',
		geometry: { type: 'Point', coordinates: coords },
		properties: { ...connector, lat: undefined, lng: undefined }
	};
});

const count = (list, pick) =>
	list.reduce((acc, item) => {
		const key = String(pick(item));
		acc[key] = (acc[key] ?? 0) + 1;
		return acc;
	}, {});

const usedLayers = [
	'GW_ROUTE',
	'GW_PORTION_DIFFERENT_LEVEL',
	'GW_ELEVATORS',
	'GW_FLOOR_NAME_CHANGE',
	'GW_NON_ADA_ACCESSIBLE',
	'GW_QR_CODE_LOCS',
	'GW_INFO_LABELS',
	'GW_FP_LINES_STAIRS',
	'GOPHER_WAY_LEVEL_CONNECTIONS',
	'Accessible_Exterior_Entrances',
	'Accessiblity_Map_Elevators',
	'Accessibility_Map_Connections',
	'EGISADMIN_BUILDING_POLYGON_HOSTED',
	'GW_WEBMAP_CLOSURES'
];
const sourceDates = usedLayers
	.map((name) => layerMeta.get(name)?.dataLastEditDate ?? layerMeta.get(name)?.webMapModified)
	.filter(Boolean)
	.sort();

const manifest = {
	version: SCHEMA_VERSION,
	network: { name: DEFAULT_NETWORK_NAME },
	generatedAt: CONVERTED_AT,
	sourceRetrievedAt: index.retrievedAt,
	sourceUpdatedAt: sourceDates.at(-1),
	sourceName: 'University of Minnesota ArcGIS Online (Gopher Way and accessibility map layers)',
	coverage: COVERAGE,
	staleAfterSeconds: 7 * 24 * 3600,
	staleNote:
		'No live status is used: every connection is open by project rule. Closures drawn on the official web map are kept only as notes (officialClosureNote).',
	projectRules: [
		OPEN_RULE,
		ENTRANCE_RULE,
		TRANSITION_RULE,
		GAP_RULE,
		VERTICAL_RULE,
		SYNTHETIC_ENTRANCE_RULE,
		OUTDOOR_RULE,
		'project rule: accessibility that is unknown counts as accessible by default (planner option allowUnknownAccessibility)'
	],
	files: {
		nodes: 'nodes.geojson',
		edges: 'edges.geojson',
		accessPoints: 'access-points.geojson',
		verticalConnectors: 'vertical-connectors.geojson',
		segmentAttributes: 'segment-attributes.json',
		routeStatus: 'route-status.json',
		outdoorNetwork: 'outdoor-network.json',
		buildings: 'buildings.json'
	},
	outdoorSource: {
		source: osm.source,
		license: osm.license,
		endpoint: osm.endpoint,
		bbox: osm.bbox,
		excludedHighway: osm.excludedHighway,
		osmBase: osm.osmBase,
		retrievedAt: osm.retrievedAt,
		rule: OUTDOOR_RULE
	},
	thresholdsMeters: THRESHOLDS,
	estimates: { ...ESTIMATES, note: 'project defaults, not official figures' },
	snapshotCheck: {
		bundledSnapshot: 'src/lib/data/gopher-way/routes.geojson, different-level.geojson',
		matchesOfficial: snapshotCheck.matches,
		differences: snapshotCheck.differences
	},
	sources: usedLayers.map((name) => {
		const meta = layerMeta.get(name) ?? {};
		return stripUndefined({
			layer: name,
			title: meta.title,
			url: meta.url,
			where: meta.where,
			featureCount: meta.featureCount,
			dataLastEditDate: meta.dataLastEditDate ?? meta.webMapModified,
			retrievedAt: index.retrievedAt
		});
	}),
	counts: {
		nodes: nodes.size - outdoorNodeIds.size,
		nodesByType: count([...nodes.values()].filter((n) => n.type !== 'outdoor'), (n) => n.type),
		edges: edges.length,
		edgesByMode: count(edges, (e) => e.mode),
		edgesByConfidence: count(edges, (e) => e.connectionConfidence),
		segments: segments.length,
		segmentsByAccessible: count(segmentAttributes, (s) => s.accessible),
		segmentsByStatus: count(segmentAttributes, (s) => s.status),
		accessPoints: accessPoints.length,
		accessPointsByType: count(accessPoints, (a) => a.properties.type),
		accessPointsConnected: accessPoints.filter((a) => a.properties.connectedNodeId).length,
		verticalConnectors: verticalConnectors.length,
		verticalConnectorsByType: count(verticalConnectors, (c) => c.type),
		verticalConnectorsAttached: verticalConnectors.filter((c) => c.networkAttached).length,
		placeholderTransitions: transitionCount,
		networkComponents: componentCount,
		connectionCandidates: gapCandidates.size,
		joinedGaps,
		verticalConnectorsLinkedByRule: verticalStats.elevators + verticalStats.stairs,
		verticalLinksByRule: verticalStats.links,
		indoorNetworkComponents: indoorComponentCount,
		sameBuildingLinks,
		sameBuildingTransitions,
		stairClustersAwayFromRoutes: stairsDropped,
		outdoorNodes: outdoorNodeIds.size,
		outdoorEdges: outdoorEdges.length,
		outdoorEdgesByHighway: count(outdoorEdges, (e) => e.highway),
		entranceCandidates: entranceStats.candidates,
		entrancesLinked: entranceStats.linked,
		entrancesWithoutOutdoorWay: entranceStats.noOutdoorWay,
		entrancesOutdoorOnly: entranceStats.outdoorOnly,
		entrancesSynthetic: entranceStats.synthetic,
		routingBuildings: routingBuildings.length,
		gopherWayBuildings: nodesByBuilding.size,
		gopherWayBuildingsWithEntrance: buildingsWithEntrance.size
	},
	needsManualReview: reviewItems
};

await mkdir(OUT_DIR, { recursive: true });
const write = (name, value) =>
	writeFile(new URL(name, OUT_DIR), JSON.stringify(stripUndefined(value)) + '\n');
const files = convertRouteDataFiles(
	{
		manifest,
		nodes: { type: 'FeatureCollection', features: nodeFeatures },
		edges: { type: 'FeatureCollection', features: edgeFeatures },
		accessPoints: { type: 'FeatureCollection', features: accessPoints },
		verticalConnectors: { type: 'FeatureCollection', features: connectorFeatures },
		segmentAttributes,
		routeStatus,
		outdoorNetwork,
		buildings: routingBuildings
	},
	'write'
);
await write('nodes.geojson', files.nodes);
await write('edges.geojson', files.edges);
await write('access-points.geojson', files.accessPoints);
await write('vertical-connectors.geojson', files.verticalConnectors);
await write('segment-attributes.json', files.segmentAttributes);
await write('route-status.json', files.routeStatus);
await write('outdoor-network.json', files.outdoorNetwork);
await write('buildings.json', files.buildings);
await writeFile(new URL('manifest.json', OUT_DIR), JSON.stringify(stripUndefined(files.manifest), null, '\t') + '\n');

console.log(JSON.stringify(files.manifest.counts, null, 2));
if (!snapshotCheck.matches) console.warn('bundled snapshot differs from the official layers:', snapshotCheck.differences);
