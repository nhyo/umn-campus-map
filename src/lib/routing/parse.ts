// Converts the raw routing files into plain objects. Run directly by Node scripts
// through tests/register.mjs (which resolves the .js imports to .ts files).
import type { Feature, FeatureCollection, Point, Position } from 'geojson';
import { convertRouteDataFiles, majorVersion } from './format.js';
import type {
	AccessPoint,
	AccessPointProperties,
	OutdoorNetworkFile,
	RawRouteData,
	RouteData,
	RouteDataManifest,
	RouteEdge,
	RouteNode,
	RouteStatus,
	RoutingBuilding,
	SegmentAttributes,
	VerticalConnector,
	VerticalConnectorProperties
} from './types.js';

function features(value: unknown, name: string): Feature[] {
	const collection = value as FeatureCollection;
	if (!collection || collection.type !== 'FeatureCollection' || !Array.isArray(collection.features)) {
		throw new Error(`routing data: ${name} is not a GeoJSON FeatureCollection`);
	}
	return collection.features;
}

function list<T>(value: unknown, name: string): T[] {
	if (!Array.isArray(value)) throw new Error(`routing data: ${name} is not an array`);
	return value as T[];
}

function point(feature: Feature): { lat: number; lng: number } {
	const geometry = feature.geometry as Point | null;
	if (!geometry || geometry.type !== 'Point') return { lat: Number.NaN, lng: Number.NaN };
	return { lng: geometry.coordinates[0], lat: geometry.coordinates[1] };
}

/** Decodes an encoded polyline into GeoJSON positions ([lng, lat]). */
export function decodePolyline(encoded: string, precision = 6): Position[] {
	const factor = 10 ** precision;
	const out: Position[] = [];
	let index = 0;
	let lat = 0;
	let lng = 0;
	const next = () => {
		let result = 0;
		let shift = 0;
		let byte: number;
		do {
			byte = encoded.charCodeAt(index++) - 63;
			result |= (byte & 0x1f) << shift;
			shift += 5;
		} while (byte >= 0x20);
		return result & 1 ? ~(result >> 1) : result >> 1;
	};
	while (index < encoded.length) {
		lat += next();
		lng += next();
		out.push([lng / factor, lat / factor]);
	}
	return out;
}

/** Turns outdoor-network.json into ordinary route nodes and edges. */
export function parseOutdoorNetwork(value: unknown): { nodes: RouteNode[]; edges: RouteEdge[] } {
	const file = value as OutdoorNetworkFile;
	if (!file || file.format !== 'umn-campus-map/outdoor-network@1' || !Array.isArray(file.edges)) {
		throw new Error('routing data: outdoorNetwork is not an outdoor-network@1 file');
	}
	const nodes = new Map<string, RouteNode>();
	const node = (osmId: number, [lng, lat]: Position) => {
		const id = `osm:${osmId}`;
		if (!nodes.has(id)) nodes.set(id, { ...file.nodeDefaults, id, lat, lng, sourceObjectId: osmId });
		return id;
	};
	const edges = file.edges.map(([wayId, piece, from, to, highwayIndex, centimetres, polyline]) => {
		const coordinates = decodePolyline(polyline);
		const highway = file.highways[highwayIndex];
		const steps = highway === 'steps';
		const lengthMeters = centimetres / 100;
		const speed = steps ? file.speeds.stairsMetersPerSecond : file.speeds.walkingMetersPerSecond;
		return {
			...file.edgeDefaults,
			id: `edge:osm:${wayId}/${piece}`,
			from: node(from, coordinates[0]),
			to: node(to, coordinates[coordinates.length - 1]),
			geometry: { type: 'LineString', coordinates },
			lengthMeters,
			highway,
			// Physical fact from OSM; everything else about outdoor ways is unrestricted.
			accessible: !steps,
			estimatedSeconds: Math.round((lengthMeters / speed) * 10) / 10,
			sourceObjectId: wayId,
			sourceUrl: `https://www.openstreetmap.org/way/${wayId}`
		} as RouteEdge;
	});
	return { nodes: [...nodes.values()], edges };
}

export function parseRouteData(input: RawRouteData): RouteData {
	// Format 2.x files use neutral names; the library keeps its own names in memory.
	const major = majorVersion((input.manifest as { version?: unknown } | null)?.version);
	const raw = major !== null && major >= 2 ? convertRouteDataFiles(input, 'read') : input;
	const nodes = features(raw.nodes, 'nodes').map((feature) => {
		const { lat, lng } = point(feature);
		return { ...(feature.properties as RouteNode), lat, lng };
	});

	const edges = features(raw.edges, 'edges').map(
		(feature) => ({ ...(feature.properties as Omit<RouteEdge, 'geometry'>), geometry: feature.geometry }) as RouteEdge
	);

	const accessPoints: AccessPoint[] = features(raw.accessPoints, 'accessPoints').map((feature) => ({
		...point(feature),
		properties: feature.properties as AccessPointProperties
	}));

	const verticalConnectors: VerticalConnector[] = features(
		raw.verticalConnectors,
		'verticalConnectors'
	).map((feature) => ({
		...point(feature),
		properties: feature.properties as VerticalConnectorProperties
	}));

	if (raw.outdoorNetwork !== undefined) {
		const outdoor = parseOutdoorNetwork(raw.outdoorNetwork);
		nodes.push(...outdoor.nodes);
		edges.push(...outdoor.edges);
	}
	// Without the outdoor network file, entrance links to its ways would point nowhere. Outdoor
	// ways can also be in the nodes and edges files themselves: links to those stay.
	const nodeIds = new Set(nodes.map((node) => node.id));
	const kept =
		raw.outdoorNetwork === undefined
			? edges.filter((edge) => edge.mode !== 'outdoor-connection' || (nodeIds.has(edge.from) && nodeIds.has(edge.to)))
			: edges;

	return {
		manifest: raw.manifest as RouteDataManifest,
		nodes,
		edges: kept,
		accessPoints,
		verticalConnectors,
		segmentAttributes: list<SegmentAttributes>(raw.segmentAttributes, 'segmentAttributes'),
		routeStatus: list<RouteStatus>(raw.routeStatus, 'routeStatus'),
		buildings: raw.buildings === undefined ? undefined : list<RoutingBuilding>(raw.buildings, 'buildings')
	};
}
