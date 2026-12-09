// Consistency checks for the routing data. Run directly by Node scripts through
// tests/register.mjs (which resolves the .js imports to .ts files).
import type { Position } from 'geojson';
import { DATA_FORMAT_VERSION, OLDEST_DATA_FORMAT_MAJOR, networkNameOf } from './format.js';
import type {
	RouteData,
	RouteEdge,
	RouteNode,
	ValidationIssue,
	ValidationReport
} from './types.js';

/** Box all coordinates of a data set must fall in: degrees, WGS 84. */
export interface CoordinateBounds {
	south: number;
	west: number;
	north: number;
	east: number;
}

/** Generous box around the Minneapolis and St. Paul campuses. */
export const TWIN_CITIES_BOUNDS = {
	south: 44.95,
	west: -93.27,
	north: 45.0,
	east: -93.15
} as const;

const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const TIME_FIELDS = [
	'generatedAt',
	'sourceRetrievedAt',
	'sourceUpdatedAt',
	'sourceCreatedAt',
	'convertedAt',
	'updatedAt',
	'startsAt',
	'endsAt',
	'dataLastEditDate',
	'retrievedAt'
];
const TRANSITION_NODE_TYPES = new Set(['elevator', 'stairs', 'floor-transition']);
const TRANSITION_MODES = new Set(['elevator', 'stairs', 'floor-transition']);

export interface ValidateOptions {
	/**
	 * Ids of the line features in the display data (`routes:<featureId>`,
	 * `differentLevel:<featureId>`). When given, every segment id must be one of them
	 * and every one of them must have edges.
	 */
	knownSegmentIds?: Iterable<string>;
	/** Box every coordinate must fall in. Default `TWIN_CITIES_BOUNDS`, for the bundled data. */
	bounds?: CoordinateBounds;
	/** Longest straight entrance-to-outdoor link (`schematicGeometry`), in metres. Default 40. */
	maxSchematicLinkMeters?: number;
	/** The same for assumed (`synthetic`) entrances. Default 200. */
	maxSyntheticLinkMeters?: number;
}

function semver(value: unknown): [number, number, number] | null {
	const match = typeof value === 'string' ? /^(\d+)\.(\d+)\.(\d+)$/.exec(value) : null;
	return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
}

export function validateRouteData(data: RouteData, options: ValidateOptions = {}): ValidationReport {
	const errors: ValidationIssue[] = [];
	const warnings: ValidationIssue[] = [];
	const checked: Record<string, number> = {};
	const error = (check: string, message: string, id?: string) => errors.push({ check, message, id });
	const warn = (check: string, message: string, id?: string) => warnings.push({ check, message, id });
	const count = (check: string, n = 1) => (checked[check] = (checked[check] ?? 0) + n);

	const network = networkNameOf(data);

	// 0. Format version: a major version this library reads; a newer minor version may
	// hold fields it does not know about.
	count('format-version');
	const version = semver(data.manifest?.version);
	const supported = semver(DATA_FORMAT_VERSION)!;
	if (!version) {
		error('format-version', `manifest.version is not a version number: ${String(data.manifest?.version)}`);
	} else if (version[0] < OLDEST_DATA_FORMAT_MAJOR || version[0] > supported[0]) {
		error(
			'format-version',
			`data format ${data.manifest.version}; this library reads ${OLDEST_DATA_FORMAT_MAJOR}.x to ${supported[0]}.x`
		);
	} else if (version[0] === supported[0] && version[1] > supported[1]) {
		warn('format-version', `data format ${data.manifest.version} is newer than ${DATA_FORMAT_VERSION}; newer fields are ignored`);
	}

	// 1. Node ids unique.
	const nodeById = new Map<string, RouteNode>();
	for (const node of data.nodes) {
		count('unique-node-ids');
		if (nodeById.has(node.id)) error('unique-node-ids', 'duplicate node id', node.id);
		nodeById.set(node.id, node);
	}

	// 2. Edge ids unique.
	const edgeIds = new Set<string>();
	for (const edge of data.edges) {
		count('unique-edge-ids');
		if (edgeIds.has(edge.id)) error('unique-edge-ids', 'duplicate edge id', edge.id);
		edgeIds.add(edge.id);
	}

	// 3. Edge ends exist.
	for (const edge of data.edges) {
		count('edge-node-references');
		if (!nodeById.has(edge.from)) error('edge-node-references', `from node ${edge.from} missing`, edge.id);
		if (!nodeById.has(edge.to)) error('edge-node-references', `to node ${edge.to} missing`, edge.id);
	}

	// 4. Segment ids exist (in the attributes and, when given, in the GeoJSON).
	const attributes = new Map(data.segmentAttributes.map((entry) => [entry.segmentId, entry]));
	const known = options.knownSegmentIds ? new Set(options.knownSegmentIds) : null;
	const edgesBySegment = new Map<string, RouteEdge[]>();
	for (const edge of data.edges) {
		if (!edge.segmentId) continue;
		count('segment-references');
		if (!attributes.has(edge.segmentId)) {
			error('segment-references', `segment ${edge.segmentId} has no attributes`, edge.id);
		}
		if (known && !known.has(edge.segmentId)) {
			error('segment-references', `segment ${edge.segmentId} is not in the display GeoJSON`, edge.id);
		}
		const list = edgesBySegment.get(edge.segmentId) ?? [];
		list.push(edge);
		edgesBySegment.set(edge.segmentId, list);
	}
	for (const entry of data.segmentAttributes) {
		count('segment-references');
		if (known && !known.has(entry.segmentId)) {
			error('segment-references', 'attributes for a segment that is not in the GeoJSON', entry.segmentId);
		}
		if (!edgesBySegment.has(entry.segmentId)) {
			error('segment-references', 'segment has no edges (not mapped to nodes)', entry.segmentId);
		}
		for (const id of entry.edgeIds) {
			if (!edgeIds.has(id)) error('segment-references', `edgeIds lists missing edge ${id}`, entry.segmentId);
		}
	}
	if (known) {
		for (const id of known) {
			if (!attributes.has(id)) error('segment-references', 'GeoJSON segment missing from the routing data', id);
		}
	}

	// 5 + 12. Floors: line pieces stay on their floor; floor changes need a transition.
	for (const edge of data.edges) {
		const a = nodeById.get(edge.from);
		const b = nodeById.get(edge.to);
		if (!a || !b) continue;
		count('cross-floor');
		const crossFloor = Boolean(a.floor && b.floor && a.floor !== b.floor);
		if (crossFloor !== edge.crossFloor) {
			error('cross-floor', `crossFloor is ${edge.crossFloor} but the end floors are ${a.floor} / ${b.floor}`, edge.id);
		}
		if (edge.mode === 'gopher-way' || edge.mode === 'hallway') {
			if (a.floor !== edge.floor || b.floor !== edge.floor) {
				error('cross-floor', `line piece on floor ${edge.floor} joins nodes on ${a.floor} / ${b.floor}`, edge.id);
			}
			if (a.buildingId !== edge.buildingId || b.buildingId !== edge.buildingId) {
				error('cross-floor', 'line piece joins nodes of another building', edge.id);
			}
		}
		const viaTransition = TRANSITION_NODE_TYPES.has(a.type) || TRANSITION_NODE_TYPES.has(b.type);
		if (crossFloor) {
			if (!TRANSITION_MODES.has(edge.mode)) {
				error('cross-floor', `edge of mode ${edge.mode} changes floor ${a.floor} -> ${b.floor}`, edge.id);
			}
			if (!viaTransition) error('cross-floor', 'floor change without an elevator, stairs or transition node', edge.id);
		}
		count('transition-described');
		if (TRANSITION_MODES.has(edge.mode)) {
			if (!edge.transition) error('transition-described', 'transition edge without a transition record', edge.id);
			else if (!nodeById.has(edge.transition.viaNodeId)) {
				error('transition-described', `transition via missing node ${edge.transition.viaNodeId}`, edge.id);
			} else if (edge.transition.viaNodeId !== edge.from && edge.transition.viaNodeId !== edge.to) {
				error('transition-described', 'transition node is not an end of the edge', edge.id);
			}
			if (!viaTransition) error('transition-described', 'transition edge does not touch a transition node', edge.id);
			// Placeholder transitions are walked as connected by project rule, but never
			// presented as official.
			if (edge.transition?.type === 'unknown' && edge.connectionConfidence === 'official') {
				error('transition-described', 'placeholder transition must not be official', edge.id);
			}
		}
		if (edge.differentLevel && edge.mode !== 'gopher-way') {
			error('transition-described', 'a different-level line must not be turned into an elevator or stairs', edge.id);
		}
	}

	// 6. Accessibility.
	const notAccessible = new Set<string>();
	for (const entry of data.segmentAttributes) {
		count('accessibility');
		const barred = entry.accessibilityEvidence.some((e) => e.effect === 'not-accessible');
		if (barred) notAccessible.add(entry.segmentId);
		if (barred && entry.accessible !== false) {
			error('accessibility', 'segment next to a non-ADA connection is not marked accessible: false', entry.segmentId);
		}
		if (entry.accessible === true && !entry.accessibilityEvidence.some((e) => e.effect === 'accessible')) {
			error('accessibility', 'segment marked accessible without evidence', entry.segmentId);
		}
	}
	for (const edge of data.edges) {
		count('accessibility');
		if (edge.accessible !== true) continue;
		if (edge.segmentId && notAccessible.has(edge.segmentId)) {
			error('accessibility', 'accessible edge on a segment with a non-ADA connection', edge.id);
		}
		if (edge.mode === 'stairs') error('accessibility', 'stairs edge marked accessible', edge.id);
		if (edge.mode === 'elevator') {
			const via = edge.transition ? nodeById.get(edge.transition.viaNodeId) : undefined;
			if (via?.accessible !== true) error('accessibility', 'elevator edge accessible but its elevator is not', edge.id);
		}
	}
	for (const connector of data.verticalConnectors) {
		count('accessibility');
		const p = connector.properties;
		if (p.type === 'stairs' && p.accessible !== false) {
			error('accessibility', 'stairs must be accessible: false', p.id);
		}
		if (p.accessible === true && !p.accessibleEvidence) {
			error('accessibility', 'connector marked accessible without evidence', p.id);
		}
	}

	// 7. Status: closed stays closed everywhere; nothing is open without a source (an
	// official one, or the project rule that every connection is open).
	const statusBySegment = new Map(
		data.routeStatus.filter((s) => s.targetType === 'segment').map((s) => [s.targetId, s])
	);
	for (const status of data.routeStatus) {
		count('status');
		if (status.status === 'open' && (!status.source || status.source.startsWith('none'))) {
			error('status', 'status open without a source', status.targetId);
		}
		if ((status.startsAt || status.endsAt) && status.status === 'unknown') {
			warn('status', 'time window on an unknown status', status.targetId);
		}
	}
	for (const entry of data.segmentAttributes) {
		count('status');
		const status = statusBySegment.get(entry.segmentId);
		if (!status) {
			error('status', 'segment has no status record', entry.segmentId);
			continue;
		}
		if (status.status !== entry.status) {
			error('status', `attributes say ${entry.status}, route-status says ${status.status}`, entry.segmentId);
		}
		if ((status.status === 'closed') !== entry.temporarilyClosed) {
			error('status', 'temporarilyClosed does not match the closed status', entry.segmentId);
		}
		for (const edge of edgesBySegment.get(entry.segmentId) ?? []) {
			if (edge.status !== status.status) {
				error('status', `edge status ${edge.status} differs from segment status ${status.status}`, edge.id);
			}
		}
	}
	// Open edges name where that comes from (no official open status exists, so it is
	// a project rule).
	for (const edge of data.edges) {
		if (edge.status !== 'open') continue;
		if (!edge.statusSource) error('status', 'edge marked open without a statusSource', edge.id);
	}
	const statusTargets = new Set(data.routeStatus.map((s) => s.targetId));
	for (const connector of data.verticalConnectors) {
		if (connector.properties.status === 'open' && !statusTargets.has(connector.properties.id)) {
			error('status', 'connector marked open without a status record', connector.properties.id);
		}
	}
	for (const point of data.accessPoints) {
		if (point.properties.openStatus === 'open' && !statusTargets.has(point.properties.id)) {
			error('status', 'access point marked open without a status record', point.properties.id);
		}
	}

	// 8. Provenance.
	const records: [string, { source?: string } & Record<string, unknown>][] = [
		...data.nodes.map((n) => [n.id, n] as [string, RouteNode & Record<string, unknown>]),
		...data.edges.map((e) => [e.id, e as unknown as Record<string, unknown>] as [string, Record<string, unknown>]),
		...data.accessPoints.map((a) => [a.properties.id, a.properties as unknown as Record<string, unknown>] as [string, Record<string, unknown>]),
		...data.verticalConnectors.map((c) => [c.properties.id, c.properties as unknown as Record<string, unknown>] as [string, Record<string, unknown>]),
		...data.segmentAttributes.map((s) => [s.segmentId, s as unknown as Record<string, unknown>] as [string, Record<string, unknown>]),
		...data.routeStatus.map((s) => [`status:${s.targetId}`, s as unknown as Record<string, unknown>] as [string, Record<string, unknown>])
	];
	for (const [id, record] of records) {
		count('provenance');
		if (typeof record.source !== 'string' || !record.source.trim()) error('provenance', 'record has no source', id);
		const layer = record.sourceLayer;
		if (typeof layer === 'string' && layer !== 'derived' && !layer.includes('+')) {
			if (record.sourceObjectId === undefined) error('provenance', `record from ${layer} has no sourceObjectId`, id);
		}
	}

	// 9. Time fields.
	const checkTimes = (id: string, record: Record<string, unknown>) => {
		for (const field of TIME_FIELDS) {
			const value = record[field];
			if (value === undefined) continue;
			count('time-format');
			if (typeof value !== 'string' || !ISO_8601.test(value) || Number.isNaN(Date.parse(value))) {
				error('time-format', `${field} is not an ISO 8601 date-time: ${String(value)}`, id);
			}
		}
	};
	checkTimes('manifest', data.manifest as unknown as Record<string, unknown>);
	for (const entry of data.manifest.sources) checkTimes(`manifest:${entry.layer}`, entry as unknown as Record<string, unknown>);
	for (const [id, record] of records) checkTimes(id, record);

	// 10. Coordinates inside the data's box (the Twin Cities campuses by default).
	const b = options.bounds ?? TWIN_CITIES_BOUNDS;
	const boundsHint = options.bounds ? '' : '; pass the bounds option for data outside the default area';
	const checkCoord = (id: string, lng: number, lat: number) => {
		count('coordinates');
		if (!(lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east)) {
			error('coordinates', `coordinate ${lat}, ${lng} outside the data bounds${boundsHint}`, id);
		}
	};
	for (const node of data.nodes) checkCoord(node.id, node.lng, node.lat);
	for (const point of data.accessPoints) checkCoord(point.properties.id, point.lng, point.lat);
	for (const connector of data.verticalConnectors) checkCoord(connector.properties.id, connector.lng, connector.lat);
	for (const edge of data.edges) {
		const lines: Position[][] =
			edge.geometry.type === 'LineString' ? [edge.geometry.coordinates] : edge.geometry.coordinates;
		for (const line of lines) {
			if (line.length < 2) error('coordinates', 'edge geometry has fewer than two points', edge.id);
			for (const [lng, lat] of line) checkCoord(edge.id, lng, lat);
		}
		if (!(edge.lengthMeters >= 0) || !Number.isFinite(edge.lengthMeters)) {
			error('coordinates', `invalid lengthMeters ${edge.lengthMeters}`, edge.id);
		}
	}

	// 11. No duplicate connections.
	const seen = new Map<string, string>();
	for (const edge of data.edges) {
		count('duplicate-connections');
		const ends = [edge.from, edge.to].sort().join('|');
		// Outdoor ways may join the same two vertices by different paths: compare lengths too.
		const key = `${ends}|${edge.mode}|${edge.segmentId ?? ''}|${edge.mode === 'outdoor' ? edge.lengthMeters.toFixed(1) : ''}`;
		const other = seen.get(key);
		if (other) error('duplicate-connections', `same connection as ${other}`, edge.id);
		else seen.set(key, edge.id);
		if (edge.from === edge.to) error('duplicate-connections', 'edge starts and ends at the same node', edge.id);
	}

	// Outdoor network: no floors, joined to buildings only through entrance nodes.
	for (const edge of data.edges) {
		const outdoorWay = edge.mode === 'outdoor';
		const a = nodeById.get(edge.from);
		const b = nodeById.get(edge.to);
		if (!a || !b) continue;
		const touchesOutdoor = a.type === 'outdoor' || b.type === 'outdoor';
		if (!outdoorWay && !touchesOutdoor) continue;
		count('outdoor');
		if (outdoorWay) {
			if (a.type !== 'outdoor' || b.type !== 'outdoor') error('outdoor', 'outdoor way piece ends at a non-outdoor node', edge.id);
			if (edge.floor || edge.buildingId) error('outdoor', 'outdoor way piece has a floor or building', edge.id);
			if (edge.environment !== 'outdoor') error('outdoor', 'outdoor way piece not marked environment outdoor', edge.id);
			if (edge.highway === 'steps' && edge.accessible !== false) error('outdoor', 'outdoor steps marked accessible', edge.id);
		} else if (edge.mode !== 'outdoor-connection') {
			error('outdoor', `${edge.mode} edge touches an outdoor node (only entrances may join outdoor ways)`, edge.id);
		} else if (a.type !== 'entrance' && b.type !== 'entrance') {
			error('outdoor', 'outdoor-connection does not start at an entrance', edge.id);
		}
	}
	for (const node of data.nodes) {
		if (node.type !== 'outdoor') continue;
		count('outdoor');
		if (node.floor || node.buildingId) error('outdoor', 'outdoor node has a floor or building', node.id);
	}

	// References from connectors, access points and nodes.
	for (const connector of data.verticalConnectors) {
		const p = connector.properties;
		count('connector-references');
		for (const id of [...p.nodeIds, ...p.entryNodeIds]) {
			if (!nodeById.has(id)) error('connector-references', `node ${id} missing`, p.id);
		}
		if (p.type === 'elevator' && p.nodeIds.some((id) => nodeById.get(id)?.type !== 'elevator')) {
			error('connector-references', 'elevator connector lists a node that is not an elevator', p.id);
		}
		if (p.type === 'floor-name-change' && p.requiresVerticalMovement !== false) {
			error('connector-references', 'floor-name-change must have requiresVerticalMovement: false', p.id);
		}
		if (p.networkAttached !== p.entryNodeIds.length > 0) {
			error('connector-references', 'networkAttached does not match entryNodeIds', p.id);
		}
	}
	for (const point of data.accessPoints) {
		count('access-point-references');
		const p = point.properties;
		if (p.connectedNodeId && !nodeById.has(p.connectedNodeId)) {
			error('access-point-references', `connected node ${p.connectedNodeId} missing`, p.id);
		}
		if (p.graphNodeId && nodeById.get(p.graphNodeId)?.type !== 'entrance') {
			error('access-point-references', `graph node ${p.graphNodeId} missing or not an entrance`, p.id);
		}
		if (p.connectsToGopherWay === false) {
			error('access-point-references', 'connectsToGopherWay: false is never stated by a source', p.id);
		}
	}
	for (const node of data.nodes) {
		for (const id of [...(node.attachedNodeIds ?? []), ...(node.attachedNodeId ? [node.attachedNodeId] : [])]) {
			if (!nodeById.has(id)) error('node-references', `attached node ${id} missing`, node.id);
		}
	}

	// Buildings: entrances exist and belong to the building.
	for (const building of data.buildings ?? []) {
		count('buildings');
		for (const id of building.entranceNodeIds) {
			const node = nodeById.get(id);
			if (!node || node.type !== 'entrance') error('buildings', `entrance node ${id} missing`, building.id);
			else if (node.buildingId !== building.id) error('buildings', `entrance ${id} belongs to ${node.buildingId}`, building.id);
		}
		if (!building.gopherWay && !building.entranceNodeIds.length) {
			error('buildings', `building without ${network} nodes or entrances cannot be a route endpoint`, building.id);
		}
		if (typeof building.source !== 'string' || !building.source) error('buildings', 'building has no source', building.id);
	}
	// Outdoor links drawn as straight lines must stay short (they are not walking data).
	for (const edge of data.edges) {
		if (!edge.schematicGeometry || edge.mode !== 'outdoor-connection') continue;
		count('schematic-outdoor');
		// Buildings without a mapped entrance are joined to a farther way (project rule).
		const synthetic = [edge.from, edge.to].some((id) => nodeById.get(id)?.synthetic);
		const max = synthetic ? (options.maxSyntheticLinkMeters ?? 200) : (options.maxSchematicLinkMeters ?? 40);
		if (edge.lengthMeters > max) error('schematic-outdoor', `straight outdoor link of ${edge.lengthMeters} m (max ${max} m)`, edge.id);
	}

	// Warnings: things that are allowed but need attention.
	const degree = new Map<string, number>();
	for (const edge of data.edges) {
		degree.set(edge.from, (degree.get(edge.from) ?? 0) + 1);
		degree.set(edge.to, (degree.get(edge.to) ?? 0) + 1);
	}
	for (const node of data.nodes) {
		if (!degree.has(node.id) && node.type !== 'wayfinding' && node.type !== 'elevator' && node.type !== 'floor-transition') {
			warn('isolated-nodes', 'node has no edges', node.id);
		}
		if (node.needsManualReview) warn('needs-manual-review', 'placeholder node', node.id);
	}
	const unknownEdges = data.edges.filter((e) => e.connectionConfidence === 'unknown').length;
	if (unknownEdges) warn('needs-manual-review', `${unknownEdges} edges have connectionConfidence unknown`);
	if (data.manifest.snapshotCheck && !data.manifest.snapshotCheck.matchesOfficial) {
		warn('snapshot', 'the display data snapshot differs from its source');
	}

	return { ok: errors.length === 0, errors, warnings, checked };
}
