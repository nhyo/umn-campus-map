import type { Feature, FeatureCollection, GeoJsonObject, Geometry, Position } from 'geojson';
import {
	UNSPECIFIED_FLOOR,
	type CampusBuilding,
	type CampusFloor,
	type CampusMapIndex,
	type GopherWaySegment,
	type GopherWaySegmentLayer
} from './types.js';

type Bounds = [[number, number], [number, number]];

/** `01-165-04` -> site `01`, building `165`, floor `04`. */
const STANDARD_CODE = /^(\d{2})-([0-9A-Z]{3,4})-([0-9A-Z]{2})$/;

export interface ParsedLocation {
	buildingId: string | null;
	code: string | null;
	floor: string;
}

/**
 * Reads the building and floor of a feature from `SITE_BUILDING_FLOOR`.
 * Features without a standard code are grouped by their `BLDG_NAME_LABEL`, so a
 * building and its routes are only linked when the data names them identically.
 */
export function parseLocation(raw: unknown, label: unknown): ParsedLocation {
	const value = typeof raw === 'string' ? raw.trim() : '';
	const name = typeof label === 'string' ? label.trim() : '';
	const match = STANDARD_CODE.exec(value);

	if (match) {
		const code = `${match[1]}-${match[2]}`;
		return { buildingId: code, code, floor: match[3] };
	}

	let floor = UNSPECIFIED_FLOOR;
	let prefix = value;
	const dash = value.lastIndexOf('-');
	if (dash >= 0) {
		floor = value.slice(dash + 1).trim() || UNSPECIFIED_FLOOR;
		prefix = value.slice(0, dash).trim();
	}

	if (name) return { buildingId: `name:${name}`, code: null, floor };
	if (prefix) return { buildingId: `raw:${prefix}`, code: null, floor };
	return { buildingId: null, code: null, floor };
}

/** `04` -> `Floor 4`; other codes are shown as given, for example `Level 0B`. */
export function floorLabel(code: string): string {
	if (code === UNSPECIFIED_FLOOR) return 'Floor not specified';
	if (/^\d+$/.test(code)) return `Floor ${Number(code)}`;
	return `Level ${code}`;
}

function compareFloors(a: string, b: string): number {
	const numA = /^\d+$/.test(a);
	const numB = /^\d+$/.test(b);
	if (numA && numB) return Number(a) - Number(b);
	if (numA !== numB) return numA ? 1 : -1;
	if (a === UNSPECIFIED_FLOOR) return 1;
	if (b === UNSPECIFIED_FLOOR) return -1;
	return a.localeCompare(b);
}

function positions(geometry: Geometry | null): Position[][] {
	if (!geometry) return [];
	switch (geometry.type) {
		case 'Point':
			return [[geometry.coordinates]];
		case 'MultiPoint':
		case 'LineString':
			return [geometry.coordinates];
		case 'MultiLineString':
		case 'Polygon':
			return geometry.coordinates;
		case 'MultiPolygon':
			return geometry.coordinates.flat();
		case 'GeometryCollection':
			return geometry.geometries.flatMap(positions);
	}
}

function extendBounds(bounds: Bounds | null, geometry: Geometry | null): Bounds | null {
	let next = bounds;
	for (const line of positions(geometry)) {
		for (const [lng, lat] of line) {
			if (!next) {
				next = [
					[lat, lng],
					[lat, lng]
				];
				continue;
			}
			next[0][0] = Math.min(next[0][0], lat);
			next[0][1] = Math.min(next[0][1], lng);
			next[1][0] = Math.max(next[1][0], lat);
			next[1][1] = Math.max(next[1][1], lng);
		}
	}
	return next;
}

const EARTH_RADIUS_M = 6_371_008.8;

function haversine([lng1, lat1]: Position, [lng2, lat2]: Position): number {
	const toRad = Math.PI / 180;
	const dLat = (lat2 - lat1) * toRad;
	const dLng = (lng2 - lng1) * toRad;
	const h =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
	return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

function lineLength(geometry: Geometry | null): number {
	if (!geometry || (geometry.type !== 'LineString' && geometry.type !== 'MultiLineString')) {
		return 0;
	}
	let total = 0;
	for (const line of positions(geometry)) {
		for (let i = 1; i < line.length; i += 1) total += haversine(line[i - 1], line[i]);
	}
	return total;
}

export function featuresOf(data: GeoJsonObject): Feature[] {
	if (data.type === 'FeatureCollection') return (data as FeatureCollection).features;
	if (data.type === 'Feature') return [data as Feature];
	return [];
}

interface FloorDraft {
	outline: Feature[];
	hallways: Feature[];
	segmentIds: string[];
	/** `floorName` / `floorOrder` of the first feature that gives them (format 2.x). */
	name: string | null;
	order: number | null;
}

interface BuildingDraft {
	id: string;
	code: string | null;
	name: string | null;
	floors: Map<string, FloorDraft>;
	bounds: Bounds | null;
}

/** Features of one floor of one building, used to draw highlights. */
export interface FloorFeatures {
	outline: Feature[];
	hallways: Feature[];
}

export interface BuiltIndex {
	index: CampusMapIndex;
	floorFeatures: Map<string, Map<string, FloorFeatures>>;
	segmentFeatures: Map<string, Feature>;
	/** Maps each source feature to the building, floor and segment it belongs to. */
	featureLookup: WeakMap<Feature, { buildingId: string; floor: string; segmentId?: string }>;
}

export interface RawGopherWayData {
	buildings: GeoJsonObject;
	hallways: GeoJsonObject;
	routes: GeoJsonObject;
	differentLevel: GeoJsonObject;
}

function prop(feature: Feature, key: string): unknown {
	return feature.properties ? feature.properties[key] : undefined;
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * Building, floor and name of a display feature. Format 2.x gives them as neutral
 * properties (`buildingId`, `floor`, `buildingName`); otherwise they are read from the
 * UMN ArcGIS fields `SITE_BUILDING_FLOOR` and `BLDG_NAME_LABEL` (format 1.x).
 */
export function readLocation(feature: Feature): ParsedLocation & { name: string | null } {
	const legacy = parseLocation(prop(feature, 'SITE_BUILDING_FLOOR'), prop(feature, 'BLDG_NAME_LABEL'));
	const buildingId = text(prop(feature, 'buildingId'));
	const name = text(prop(feature, 'buildingName')) ?? text(prop(feature, 'BLDG_NAME_LABEL'));
	if (!buildingId) return { ...legacy, name };
	return {
		buildingId,
		// The id is the building's code, except the `name:` / `raw:` ids made up above.
		code: /^(name|raw):/.test(buildingId) ? null : buildingId,
		floor: text(prop(feature, 'floor')) ?? UNSPECIFIED_FLOOR,
		name
	};
}

/** Line id within its file: `featureId` (format 2.x) or `OBJECTID`. */
function featureIdOf(feature: Feature): number | string | null {
	for (const key of ['featureId', 'OBJECTID']) {
		const value = prop(feature, key);
		if (typeof value === 'number' && Number.isFinite(value)) return value;
		if (typeof value === 'string' && value.trim()) return value.trim();
	}
	return null;
}

export function buildIndex(
	data: RawGopherWayData,
	isInCoverage: (bounds: Bounds) => boolean
): BuiltIndex {
	const drafts = new Map<string, BuildingDraft>();
	const segments: GopherWaySegment[] = [];
	const segmentFeatures = new Map<string, Feature>();
	const featureLookup: BuiltIndex['featureLookup'] = new WeakMap();

	function draftFor(id: string, code: string | null): BuildingDraft {
		let draft = drafts.get(id);
		if (!draft) {
			draft = { id, code, name: null, floors: new Map(), bounds: null };
			drafts.set(id, draft);
		}
		return draft;
	}

	function floorFor(draft: BuildingDraft, floor: string, feature: Feature): FloorDraft {
		let entry = draft.floors.get(floor);
		if (!entry) {
			entry = { outline: [], hallways: [], segmentIds: [], name: null, order: null };
			draft.floors.set(floor, entry);
		}
		entry.name ??= text(prop(feature, 'floorName'));
		const order = prop(feature, 'floorOrder');
		if (entry.order === null && typeof order === 'number' && Number.isFinite(order)) entry.order = order;
		return entry;
	}

	function place(feature: Feature) {
		const location = readLocation(feature);
		if (!location.buildingId) return null;
		const draft = draftFor(location.buildingId, location.code);
		if (!draft.name && location.name) draft.name = location.name;
		draft.bounds = extendBounds(draft.bounds, feature.geometry);
		return { draft, floor: floorFor(draft, location.floor, feature), floorCode: location.floor };
	}

	for (const feature of featuresOf(data.buildings)) {
		const placed = place(feature);
		if (!placed) continue;
		placed.floor.outline.push(feature);
		featureLookup.set(feature, { buildingId: placed.draft.id, floor: placed.floorCode });
	}

	for (const feature of featuresOf(data.hallways)) {
		const placed = place(feature);
		if (!placed) continue;
		placed.floor.hallways.push(feature);
		featureLookup.set(feature, { buildingId: placed.draft.id, floor: placed.floorCode });
	}

	const lineLayers: [GopherWaySegmentLayer, GeoJsonObject][] = [
		['routes', data.routes],
		['differentLevel', data.differentLevel]
	];

	for (const [layer, collection] of lineLayers) {
		featuresOf(collection).forEach((feature, position) => {
			const placed = place(feature);
			if (!placed) return;
			const featureId = featureIdOf(feature);
			const objectId = typeof featureId === 'number' ? featureId : null;
			const id = `${layer}:${featureId ?? `#${position}`}`;
			const raw = prop(feature, 'SITE_BUILDING_FLOOR');
			const segmentBounds = extendBounds(null, feature.geometry) ?? placed.draft.bounds;
			if (!segmentBounds) return;

			placed.floor.segmentIds.push(id);
			segmentFeatures.set(id, feature);
			featureLookup.set(feature, {
				buildingId: placed.draft.id,
				floor: placed.floorCode,
				segmentId: id
			});
			segments.push({
				id,
				layer,
				objectId,
				buildingId: placed.draft.id,
				buildingName: '',
				floor: placed.floorCode,
				siteBuildingFloor: typeof raw === 'string' ? raw : null,
				lengthMeters: lineLength(feature.geometry),
				bounds: segmentBounds
			});
		});
	}

	const floorFeatures: BuiltIndex['floorFeatures'] = new Map();
	const buildings: CampusBuilding[] = [];

	for (const draft of drafts.values()) {
		if (!draft.bounds) continue;
		const name = draft.name ?? (draft.code ? `Building ${draft.code}` : draft.id);
		const floorMap = new Map<string, FloorFeatures>();
		const floors: CampusFloor[] = [...draft.floors.entries()]
			.sort(([a, floorA], [b, floorB]) =>
				floorA.order !== null && floorB.order !== null && floorA.order !== floorB.order
					? floorA.order - floorB.order
					: compareFloors(a, b)
			)
			.map(([code, floor]) => {
				floorMap.set(code, { outline: floor.outline, hallways: floor.hallways });
				return {
					code,
					label: floor.name ?? floorLabel(code),
					hasOutline: floor.outline.length > 0,
					hallwayCount: floor.hallways.length,
					segmentIds: floor.segmentIds
				};
			});

		floorFeatures.set(draft.id, floorMap);
		buildings.push({
			id: draft.id,
			name,
			code: draft.code,
			floors,
			bounds: draft.bounds,
			inCoverage: isInCoverage(draft.bounds)
		});
	}

	buildings.sort((a, b) => a.name.localeCompare(b.name));
	const names = new Map(buildings.map((building) => [building.id, building.name]));
	for (const segment of segments) segment.buildingName = names.get(segment.buildingId) ?? '';

	return {
		index: {
			buildings,
			segments,
			featureCounts: {
				buildings: featuresOf(data.buildings).length,
				hallways: featuresOf(data.hallways).length,
				routes: featuresOf(data.routes).length,
				differentLevel: featuresOf(data.differentLevel).length
			}
		},
		floorFeatures,
		segmentFeatures,
		featureLookup
	};
}

/** Picks the floor to show first: the first one with an outline, else the first one. */
export function defaultFloor(building: CampusBuilding): string | null {
	return (building.floors.find((floor) => floor.hasOutline) ?? building.floors[0])?.code ?? null;
}

