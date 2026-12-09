/**
 * Browser-accessible URLs for the four Gopher Way GeoJSON layers.
 * The data itself is not bundled with this package: the host app serves it.
 */
export interface GopherWaySources {
	/** Polygons of buildings connected to the Gopher Way. */
	buildings: string;
	/** Polygons of indoor hallways and tunnels. */
	hallways: string;
	/** Gopher Way route lines on the same level. */
	routes: string;
	/** Route segments that change floors (drawn dashed). */
	differentLevel: string;
}

/**
 * - `unconfigured`: no `gopherWaySources` were given; only the base map is shown.
 * - `loading` / `ready` / `error`: state of the four GeoJSON requests.
 */
export type GopherWayStatus = 'unconfigured' | 'loading' | 'ready' | 'error';

/** The two line layers a Gopher Way segment can come from. */
export type GopherWaySegmentLayer = 'routes' | 'differentLevel';

/** Floor code used when a feature has no floor in its `SITE_BUILDING_FLOOR` value. */
export const UNSPECIFIED_FLOOR = 'unspecified';

/** One line feature from `routes` or `differentLevel`. */
export interface GopherWaySegment {
	/** Stable id: `<layer>:<featureId or OBJECTID>`, for example `routes:60`. */
	id: string;
	layer: GopherWaySegmentLayer;
	/** `featureId` (format 2.x) or `OBJECTID` of the feature, when it is a number. */
	objectId: number | null;
	buildingId: string;
	buildingName: string;
	/** Floor code (`floor`, or from `SITE_BUILDING_FLOOR`), or `UNSPECIFIED_FLOOR`. */
	floor: string;
	/** The raw `SITE_BUILDING_FLOOR` value, as given in the data. */
	siteBuildingFloor: string | null;
	/** Geodesic length of the drawn line, in metres (computed from the geometry). */
	lengthMeters: number;
	/** `[[south, west], [north, east]]`. */
	bounds: [[number, number], [number, number]];
}

/** What the data holds for one floor of one building. */
export interface CampusFloor {
	/** Floor code from the data, for example `04`, `0B` or `UNSPECIFIED_FLOOR`. */
	code: string;
	/** Human-readable label: `floorName` from the data, or for example `Floor 4` / `Level 0B`. */
	label: string;
	/** A building outline polygon exists for this floor. */
	hasOutline: boolean;
	/** Number of hallway polygons on this floor. */
	hallwayCount: number;
	/** Ids of segments on this floor. */
	segmentIds: string[];
}

/** A building that appears in at least one Gopher Way layer. */
export interface CampusBuilding {
	/**
	 * `<site>-<building>` from `SITE_BUILDING_FLOOR` (for example `01-165`), or
	 * `name:<BLDG_NAME_LABEL>` for features without a standard code.
	 */
	id: string;
	name: string;
	/** The `<site>-<building>` code when the data has one. */
	code: string | null;
	floors: CampusFloor[];
	/** `[[south, west], [north, east]]` of all of the building's features. */
	bounds: [[number, number], [number, number]];
	/** The building lies inside the map's campus bounds. */
	inCoverage: boolean;
}

/** Index built from the loaded GeoJSON, passed to `onIndexReady`. */
export interface CampusMapIndex {
	/** All buildings, sorted by name. */
	buildings: CampusBuilding[];
	segments: GopherWaySegment[];
	/** Feature counts per source layer. */
	featureCounts: Record<keyof GopherWaySources, number>;
}

/** A `[latitude, longitude]` pair. */
export type LatLngTuple = [number, number];

/** A map area as its `[southWest, northEast]` corners. */
export type MapBounds = [LatLngTuple, LatLngTuple];

/** Padding in pixels kept clear when the map moves to a selection. */
export interface MapPadding {
	top?: number;
	right?: number;
	bottom?: number;
	left?: number;
}

/** Postal address of a building. */
export interface CampusBuildingAddress {
	street: string;
	city: string | null;
	state: string | null;
	zip: string | null;
}

/**
 * Basic building information from the University of Minnesota building layer
 * (the data behind campusmaps.umn.edu), keyed by the same `<site>-<building>` code
 * as `CampusBuilding.code`.
 */
export interface CampusBuildingInfo {
	/** `<site>-<building>`, for example `01-165`. */
	id: string;
	/** Short display name, for example `Keller Hall`. */
	name: string | null;
	/** Legal name, for example `Kenneth H Keller Hall`. */
	officialName: string | null;
	/** University building abbreviation, for example `KHKH`. */
	abbreviation: string | null;
	address: CampusBuildingAddress | null;
	/** For example `Minneapolis Campus (01)`. */
	campus: string | null;
	/** For example `Academic / Administration`. */
	buildingType: string | null;
	/** Year of original construction. */
	yearBuilt: number | null;
	/** Accessibility category as published, for example `Accessible`. */
	accessibility: string | null;
	/** Official building page (hours, access and accessibility details). */
	detailPageUrl: string | null;
	/** Official building photo. */
	photoUrl: string | null;
}
