// Names of the data format on disk (2.x) and in memory.
//
// Format 2.x uses neutral names ("network") so any indoor network can be described;
// the library keeps its own names in memory ("gopher-way", `gopherWay`), so its API does
// not change. `parseRouteData` converts 2.x files with `convertRouteDataFiles(raw, 'read')`;
// scripts that write data use `'write'`. 1.x files already use the in-memory names.
// Only type imports here, so Node can run this file directly.
import type { RawRouteData } from './types.js';

/** Version of the data format this library reads and writes (docs: data-spec). */
export const DATA_FORMAT_VERSION = '2.0.0';
/** Oldest major version still read; its files use the in-memory names. */
export const OLDEST_DATA_FORMAT_MAJOR = 1;
/** Name of the indoor network when the data names none (format 1.x, the UMN data). */
export const DEFAULT_NETWORK_NAME = 'Gopher Way';

type Direction = 'read' | 'write';
type Rec = Record<string, unknown>;

/** File name -> in-memory name. */
const MODE_VALUES: Record<string, string> = { network: 'gopher-way' };
const ACCESS_POINT_TYPES: Record<string, string> = {
	'network-entrance': 'gopher-way-entrance',
	'network-exit': 'gopher-way-exit'
};
const NODE_KEYS: Record<string, string> = { onNetwork: 'gopherWay' };
const ACCESS_POINT_KEYS: Record<string, string> = {
	connectsToNetwork: 'connectsToGopherWay',
	networkLevel: 'gopherWayLevel'
};
/** Keys of `manifest.counts` (informational only). */
const COUNT_KEYS: Record<string, string> = {
	networkBuildings: 'gopherWayBuildings',
	networkBuildingsWithEntrance: 'gopherWayBuildingsWithEntrance'
};

const flip = (table: Record<string, string>) =>
	Object.fromEntries(Object.entries(table).map(([a, b]) => [b, a]));
const tables = {
	read: { mode: MODE_VALUES, type: ACCESS_POINT_TYPES, node: NODE_KEYS, access: ACCESS_POINT_KEYS, counts: COUNT_KEYS },
	write: {
		mode: flip(MODE_VALUES),
		type: flip(ACCESS_POINT_TYPES),
		node: flip(NODE_KEYS),
		access: flip(ACCESS_POINT_KEYS),
		counts: flip(COUNT_KEYS)
	}
};

/** Major version of a `major.minor.patch` string, or null. */
export function majorVersion(value: unknown): number | null {
	const match = typeof value === 'string' ? /^(\d+)\.\d+\.\d+$/.exec(value) : null;
	return match ? Number(match[1]) : null;
}

/** Renames keys (keeping their order) and mapped values of one record. */
function convert(record: unknown, keys: Record<string, string>, values: Record<string, Record<string, string>> = {}) {
	if (!record || typeof record !== 'object' || Array.isArray(record)) return record;
	const out: Rec = {};
	for (const [key, value] of Object.entries(record as Rec)) {
		const name = keys[key] ?? key;
		const map = values[name];
		out[name] = map && typeof value === 'string' && value in map ? map[value] : value;
	}
	return out;
}

function mapFeatures(collection: unknown, properties: (p: unknown) => unknown) {
	if (!collection || typeof collection !== 'object' || !Array.isArray((collection as Rec).features)) {
		return collection;
	}
	const features = (collection as { features: Rec[] }).features.map((feature) =>
		feature && typeof feature === 'object' ? { ...feature, properties: properties(feature.properties) } : feature
	);
	return { ...(collection as Rec), features };
}

const mapList = (list: unknown, item: (value: unknown) => unknown) =>
	Array.isArray(list) ? list.map(item) : list;

/**
 * Converts every routing file between the 2.x names on disk (`'write'`) and the
 * in-memory names (`'read'`). Records are copied, never changed in place.
 */
export function convertRouteDataFiles<T extends RawRouteData>(raw: T, direction: Direction): T {
	const t = tables[direction];
	const node = (p: unknown) => convert(p, t.node);
	const edge = (p: unknown) => convert(p, {}, { mode: t.mode });
	const accessPoint = (p: unknown) => convert(p, t.access, { type: t.type });
	const outdoor = raw.outdoorNetwork as Rec | undefined;
	const manifest = raw.manifest as Rec | undefined;
	const counts = manifest?.counts as Rec | undefined;
	return {
		...raw,
		...(counts && typeof counts === 'object'
			? {
					manifest: {
						...manifest,
						counts: {
							...(convert(counts, t.counts) as Rec),
							...(counts.edgesByMode ? { edgesByMode: convert(counts.edgesByMode, t.mode) } : {})
						}
					}
				}
			: {}),
		nodes: mapFeatures(raw.nodes, node),
		edges: mapFeatures(raw.edges, edge),
		accessPoints: mapFeatures(raw.accessPoints, accessPoint),
		segmentAttributes: mapList(raw.segmentAttributes, edge),
		buildings: mapList(raw.buildings, node),
		...(outdoor && typeof outdoor === 'object'
			? {
					outdoorNetwork: {
						...outdoor,
						nodeDefaults: node(outdoor.nodeDefaults),
						edgeDefaults: edge(outdoor.edgeDefaults)
					}
				}
			: {})
	};
}

/** Name of the indoor network of a data set: `manifest.network.name`, or the default. */
export function networkNameOf(data: { manifest?: unknown } | undefined | null): string {
	const network = (data?.manifest as { network?: { name?: unknown } } | undefined)?.network;
	return typeof network?.name === 'string' && network.name.trim() ? network.name.trim() : DEFAULT_NETWORK_NAME;
}
