// Types of the hybrid planner (Gopher Way first, short outdoor connectors, external
// fallback last), its providers and position matching. Type-only module: the map
// component imports from here without pulling in any routing code or data.
import type { LineString, MultiLineString } from 'geojson';
import type { RouteStatus, RouteStatusValue } from './types.js';

/**
 * Where a route starts or ends. Resolved in this order: `nodeId`, `accessPointId`,
 * `buildingId` (+ `floor`), `lat` / `lng`. A building resolves to its Gopher Way nodes
 * (on `floor` when given) or, for a building without them, to its entrances: never to
 * its centre. A `BuildingSearchResult` can be passed as it is.
 */
export interface HybridRouteEndpoint {
	nodeId?: string;
	accessPointId?: string;
	buildingId?: string;
	floor?: string;
	lat?: number;
	lng?: number;
	/** Shown in instructions and results. */
	label?: string;
}

/** An endpoint after resolution against the graph. */
export interface ResolvedRouteEndpoint {
	input: HybridRouteEndpoint | string;
	kind: 'node' | 'access-point' | 'building' | 'point';
	label: string;
	buildingId?: string;
	floor?: string;
	/** Nodes the route may start / end at inside the network (Gopher Way or entrance nodes). */
	nodeIds: string[];
	/** Outdoor node for a point endpoint (reached only along outdoor ways). */
	outdoorNodeId?: string;
	/** Representative position (first node, or the point itself). */
	lat: number;
	lng: number;
	/** Straight distance from a point endpoint to its node (not walked data). */
	snapDistanceMeters?: number;
	/** The endpoint lies on the Gopher Way network itself. */
	onGopherWay: boolean;
}

export interface HybridRoutePreferences {
	/** Try a Gopher Way-only route first and use it when one exists. Default `true`. */
	preferGopherWay: boolean;
	/** Allow short outdoor walks between Gopher Way access points. Default `true`. */
	allowOutdoorFallback: boolean;
	/** Allow handing the whole route to an outdoor provider as a last resort. Default `false`. */
	allowFullExternalFallback: boolean;
	/** Longest single outdoor walk in a hybrid route, metres. Default 350. */
	maxOutdoorDistanceMeters?: number;
	/** Step-free route: no stairs or edges known to be inaccessible. Default `false`. */
	requireAccessible: boolean;
	/**
	 * With `requireAccessible`, count edges whose accessibility is unknown as accessible.
	 * Default `true` (project rule); set `false` to use only edges known to be accessible.
	 */
	allowUnknownAccessibility?: boolean;
	avoidStairs: boolean;
	avoidElevators: boolean;
	/** Make outdoor walking cost more than indoor walking (×1.5). Default `true`. */
	preferIndoor: boolean;
	/** Add 120 s for each floor change. Default `false`. */
	avoidFloorChanges: boolean;
	/** Never use closed or partly closed segments. Default `true`; `false` uses them with a large penalty. */
	avoidClosedSegments: boolean;
	/** Allow placeholder (`unknown`) connections. Default `false`. */
	allowUnknownConnections?: boolean;
	preferShortestDistance: boolean;
	preferShortestTime: boolean;
}

export const DEFAULT_HYBRID_ROUTE_PREFERENCES: Readonly<HybridRoutePreferences> = Object.freeze({
	preferGopherWay: true,
	allowOutdoorFallback: true,
	allowFullExternalFallback: false,
	maxOutdoorDistanceMeters: 350,
	requireAccessible: false,
	allowUnknownAccessibility: true,
	avoidStairs: false,
	avoidElevators: false,
	preferIndoor: true,
	avoidFloorChanges: false,
	avoidClosedSegments: true,
	allowUnknownConnections: false,
	preferShortestDistance: false,
	preferShortestTime: true
});

export interface HybridRouteRequest {
	origin: HybridRouteEndpoint | string;
	destination: HybridRouteEndpoint | string;
	/** Visited in order; each part is planned on its own and the parts are combined. */
	waypoints?: (HybridRouteEndpoint | string)[];
	preferences?: Partial<HybridRoutePreferences>;
	/** Access points tried per side when an outdoor provider bridges a gap. Default 5. */
	maxCandidateAccessPoints?: number;
	/** Origin / destination access point pairs tried with an outdoor provider. Default 9. */
	maxCandidatePairs?: number;
	/** Shortcut for `preferences.allowOutdoorFallback`. */
	allowOutdoorConnector?: boolean;
	/** Shortcut for `preferences.allowFullExternalFallback`. */
	allowFullExternalFallback?: boolean;
}

export type RouteStrategy =
	| 'gopher-way-only'
	| 'gopher-way-with-outdoor-connector'
	| 'outdoor-only'
	| 'full-external-fallback';

/**
 * What a leg is, for display:
 * - `gopher-way`: official Gopher Way route lines (and zero-length building links);
 * - `indoor-hallway`: same-building links (straight, the exact way is not in the data);
 * - `entrance`: between a building entrance and the Gopher Way (straight, inferred);
 * - `outdoor-connector`: short outdoor walk joining Gopher Way access points;
 * - `outdoor-walk`: outdoor walk in an outdoor-only or full external route;
 * - `stairs`, `elevator`, `floor-transition`: floor changes.
 * Legs from an external provider have `source: 'external'` and its `providerId`.
 */
export type PlannedLegMode =
	| 'gopher-way'
	| 'indoor-hallway'
	| 'entrance'
	| 'outdoor-connector'
	| 'outdoor-walk'
	| 'stairs'
	| 'elevator'
	| 'floor-transition';

export interface RouteWarning {
	code:
		| 'estimated-times'
		| 'status-unknown'
		| 'restricted'
		| 'closed'
		| 'inferred-connections'
		| 'unknown-connections'
		| 'unknown-accessibility'
		| 'same-building-assumption'
		| 'outdoor-rule'
		| 'schematic-geometry'
		| 'external-provider'
		| 'no-gopher-way'
		| 'snap-distance'
		| 'card-access-unknown'
		| 'direction-unknown'
		| 'outdoor-stairs'
		| 'provider-error'
		| 'stale-status'
		| 'assumed-open'
		| 'synthetic-entrance';
	severity: 'info' | 'warning' | 'error';
	/** English text; `formatRouteWarning` makes it from `code`, `params` and `providerId`. */
	message: string;
	edgeIds?: string[];
	providerId?: string;
	/** The values in the text, for writing it in another language. Only some codes have them. */
	params?: RouteWarningParams;
}

/** Values of a warning's text. Codes not listed here have a fixed text. */
export interface RouteWarningParams {
	/** `snap-distance`: which end is off the network; left out for the gap of a provider's walk. */
	endpoint?: 'origin' | 'destination';
	/** `snap-distance`: metres not routed. */
	distanceMeters?: number;
	/** `no-gopher-way`. */
	networkName?: string;
	/** `stale-status`: date of the status data in use. */
	updatedAt?: string;
	/** `stale-status`: live status could not be read, or the status data is old. */
	reason?: 'live-unavailable' | 'snapshot-old';
	/** `provider-error`, `stale-status` (`live-unavailable`): the error text, as thrown (not translated). */
	detail?: string;
}

interface DirectionPlace {
	buildingId?: string;
	/** The building's name in the routing data (or `buildingName` option). */
	buildingName?: string;
}

/**
 * One step of a route as data, for writing it in any language. `formatRouteDirection`
 * gives the English text that `PlannedRouteLeg.instructions` holds. Floors are the raw
 * floor names; a missing floor is `undefined`.
 */
export type RouteDirection =
	/** Follow the indoor network (`gopher-way` leg). */
	| ({ kind: 'follow-network'; networkName: string; floor?: string; distanceMeters: number } & DirectionPlace)
	/** Walk inside a building; the exact way is not in the data (`indoor-hallway` leg). */
	| ({ kind: 'walk-indoors'; floor?: string; distanceMeters: number } & DirectionPlace)
	| ({ kind: 'take-elevator'; fromFloor?: string; toFloor?: string } & DirectionPlace)
	| ({ kind: 'take-stairs'; fromFloor?: string; toFloor?: string } & DirectionPlace)
	/** Same level, the floor name changes. */
	| { kind: 'floor-name-change'; fromFloor?: string; toFloor?: string }
	/** Change floors inside one building; stairs or elevator is not in the data. */
	| ({ kind: 'change-floor-in-building'; fromFloor?: string; toFloor?: string } & DirectionPlace)
	/** The floor changes here; the connection is not verified. */
	| { kind: 'change-floor-unverified'; fromFloor?: string; toFloor?: string }
	| ({ kind: 'enter-building'; networkName: string; entranceNodeId?: string; entranceName?: string; floor?: string } & DirectionPlace)
	| ({ kind: 'exit-building'; networkName: string; entranceNodeId?: string; entranceName?: string } & DirectionPlace)
	/** Walk outside (`outdoor-connector` when `connector`, else `outdoor-walk`). */
	| {
			kind: 'walk-outdoors';
			distanceMeters: number;
			connector: boolean;
			/** Label of where the walk ends (from `leg.to.label`). */
			toLabel?: string;
			toBuildingId?: string;
			providerId: string;
			/** Planned by an external provider. */
			external: boolean;
	  }
	/** Text an outdoor provider gave; shown as it is. */
	| { kind: 'provider-text'; text: string; providerId: string }
	/** Only from `getRouteDirections`: the route does not use the indoor network. */
	| { kind: 'not-using-network'; networkName: string };

/** Why no route was found, as data (`PlannedRoute.reasonDetails`). */
export type RouteFailureReason =
	| { kind: 'no-entrance-in-reach'; endpoint: 'origin' | 'destination'; networkName: string; maxOutdoorMeters: number }
	| { kind: 'connectors-not-allowed' }
	| { kind: 'full-fallback-not-allowed' }
	| {
			kind: 'route-if-relaxed';
			relaxation:
				| 'allow-unknown-accessibility'
				| 'drop-accessibility'
				| 'allow-closed'
				| 'allow-placeholder-connections'
				| 'allow-stairs'
				| 'allow-elevators'
				| 'longer-outdoor-walks'
				| 'allow-outdoor-connectors';
			/** `longer-outdoor-walks`: the longer limit. */
			maxOutdoorMeters?: number;
	  };

/** Codes of `PlannedRoute.error`. */
export type RouteErrorCode =
	| 'unknown-node'
	| 'unknown-access-point'
	| 'access-point-not-in-graph'
	| 'unknown-building'
	| 'floor-not-in-network'
	| 'building-has-no-entrance'
	| 'point-off-network'
	| 'empty-endpoint'
	| 'invalid-endpoint'
	| 'no-route'
	| 'provider-error';

/** Values of an error's text (`PlannedRoute.error.params`, `EndpointError.params`). */
export interface RouteErrorParams {
	/** Which endpoint the error is about; the English text starts with it (`origin: …`). */
	endpoint?: 'origin' | 'destination' | 'waypoint';
	/** With `endpoint: 'waypoint'`: its position in the stops (1 for the first waypoint). */
	waypointIndex?: number;
	nodeId?: string;
	accessPointId?: string;
	buildingId?: string;
	buildingName?: string;
	floor?: string;
	/** `floor-not-in-network`: the floors that are in the network. */
	floors?: string[];
	/** `point-off-network`. */
	maxSnapMeters?: number;
	lat?: number;
	lng?: number;
	networkName?: string;
	/** `no-route`: the indoor network alone was tried (`planGopherWayRoute`), or every stage. */
	variant?: 'general' | 'network-only';
	/** `invalid-endpoint`: the error text, as thrown (not translated). */
	detail?: string;
}

/** A point a leg starts or ends at. */
export interface LegEndpoint {
	nodeId?: string;
	buildingId?: string;
	floor?: string;
	lat: number;
	lng: number;
	label?: string;
}

/** One edge of a leg, oriented in walking direction (for highlighting and clicks). */
export interface PlannedRouteSegment {
	edgeId: string;
	geometry: LineString | MultiLineString;
	status: RouteStatusValue;
	lengthMeters: number;
	/** The geometry is a straight line between two nodes, not a drawn path. */
	schematic?: boolean;
}

export interface PlannedRouteLeg {
	mode: PlannedLegMode;
	geometry: LineString | MultiLineString;
	distanceMeters: number;
	/** Project estimate, or the provider's duration. */
	estimatedSeconds: number;
	from: LegEndpoint;
	to: LegEndpoint;
	/** Edges of the routing graph; empty for legs from an external provider. */
	edgeIds: string[];
	/** `local-gopher-way`, `local-osm` or the id of the provider that made the leg. */
	providerId: string;
	source: 'local' | 'external';
	buildingId?: string;
	fromFloor?: string;
	toFloor?: string;
	/** Worst status along the leg (`closed` > `restricted` > `unknown` > `open`). */
	status: RouteStatusValue;
	segments: PlannedRouteSegment[];
	/** English text of each step. */
	instructions: string[];
	/** The same steps as data, one per instruction. Always set on legs the planners make. */
	directions?: RouteDirection[];
	warnings: RouteWarning[];
}

export interface RouteTransition {
	type:
		| 'elevator'
		| 'stairs'
		| 'floor-name-change'
		| 'same-building'
		| 'unknown'
		| 'enter-building'
		| 'exit-building';
	nodeId?: string;
	buildingId?: string;
	fromFloor?: string;
	toFloor?: string;
	lat: number;
	lng: number;
	/** Index of the leg in `PlannedRoute.legs`. */
	legIndex: number;
}

export interface RouteStageResult {
	stage: 'gopher-way-only' | 'hybrid-local' | 'hybrid-provider' | 'full-external-fallback';
	outcome: 'found' | 'no-path' | 'skipped' | 'error';
	note?: string;
}

export interface PlannedRouteSummary {
	/** Metres on official Gopher Way lines. */
	gopherWayMeters: number;
	/** Metres on other indoor links (same-building, entrances). */
	indoorMeters: number;
	/** Metres outdoors (local OpenStreetMap ways or providers). */
	outdoorMeters: number;
	/** Metres from external providers. */
	externalMeters: number;
	/** `gopherWayMeters / distanceMeters` (0 when the route has no length). */
	gopherWayShare: number;
	outdoorConnectors: number;
	floorChanges: number;
	/** Longest single outdoor leg, metres. */
	longestOutdoorMeters: number;
}

export interface PlannedRoute {
	id: string;
	status: 'success' | 'no-route' | 'invalid-input' | 'provider-error';
	origin: HybridRouteEndpoint | ResolvedRouteEndpoint;
	destination: HybridRouteEndpoint | ResolvedRouteEndpoint;
	legs: PlannedRouteLeg[];
	geometry: LineString | MultiLineString;
	/** Every graph edge used, in order. */
	edgeIds: string[];
	distanceMeters: number;
	estimatedSeconds: number;
	/** `<buildingId>:<floor>` in the order visited. */
	floors: string[];
	transitions: RouteTransition[];
	warnings: RouteWarning[];
	/** `none` when no route was found. */
	routeStrategy: RouteStrategy | 'none';
	providerIds: string[];
	createdAt: string;
	summary: PlannedRouteSummary;
	/** What each planning stage did. */
	stages: RouteStageResult[];
	/** Why no route was found (`status` other than `success`), in English. */
	reasons?: string[];
	/** The same reasons as data, one per reason, when the planner worked them out. */
	reasonDetails?: RouteFailureReason[];
	error?: { code: string; message: string; params?: RouteErrorParams };
}

// ---------------------------------------------------------------------------
// Providers

export interface LatLng {
	lat: number;
	lng: number;
}

export interface OutdoorRoutingRequest {
	origin: LatLng;
	destination: LatLng;
	profile?: 'walking' | 'cycling' | 'driving';
	alternatives?: number;
}

/** Plans outdoor walks: the local OpenStreetMap network or a remote routing service. */
export interface OutdoorRoutingProvider {
	readonly id: string;
	plan(request: OutdoorRoutingRequest): Promise<PlannedRouteLeg>;
}

export interface BuildingSearchResult {
	buildingId: string;
	name: string;
	providerId: string;
	matchType: 'exact' | 'fuzzy' | 'external';
	/** 0–1, higher is better. */
	score: number;
	floor?: string;
	accessPointId?: string;
	nodeId?: string;
	/** Label position for display only; routes use `buildingId` / `accessPointId`. */
	lat?: number;
	lng?: number;
	label?: string;
}

export interface BuildingSearchRequest {
	query: string;
	limit?: number;
	campus?: string;
}

export interface BuildingSearchProvider {
	readonly id: string;
	search(request: BuildingSearchRequest): Promise<BuildingSearchResult[]>;
}

export interface DevicePosition {
	lat: number;
	lng: number;
	accuracyMeters?: number;
	heading?: number;
	speedMetersPerSecond?: number;
	/** Floor chosen by the user or a trusted indoor system; GPS never sets it. */
	floor?: string;
	/** Building chosen by the user. */
	buildingId?: string;
	updatedAt?: string;
}

export interface RouteMatch {
	onRoute: boolean;
	nearestNodeId?: string;
	nearestEdgeId?: string;
	/** Index of the leg the nearest edge belongs to. */
	legIndex?: number;
	distanceToRouteMeters: number;
	buildingId?: string;
	floor?: string;
	/** Where `floor` came from: the device / user, or the matched route edge. */
	floorSource: 'device' | 'route' | 'unknown';
	confidence: 'high' | 'medium' | 'low' | 'unknown';
	/** Off the route with a usable fix: plan again from here. */
	shouldReroute: boolean;
	notes: string[];
}

export interface MapMatcherProvider {
	readonly id: string;
	match(position: DevicePosition): Promise<RouteMatch>;
	matchTrace?(positions: DevicePosition[]): Promise<RouteMatch[]>;
}

export interface RouteStatusProvider {
	readonly id: string;
	getStatuses(options?: { buildingId?: string; segmentIds?: string[] }): Promise<RouteStatus[]>;
}

/** Providers `planHybridRoute()` may use. Everything works without any of them. */
export interface RoutingProviders {
	/** Tried in order for outdoor connectors the local network cannot make, and for the full fallback. */
	outdoorRouting?: OutdoorRoutingProvider | OutdoorRoutingProvider[];
	/** Statuses applied on top of the bundled snapshot before planning. */
	routeStatus?: RouteStatusProvider;
}

/** Options of the generic remote providers. */
export interface RemoteProviderOptions<Request, Result> {
	providerId: string;
	/** Base URL. Keys are added by the host app (in `requestMapper` or `fetcher`), never stored in this package. */
	endpoint: string;
	/** Turns a request into a URL and fetch options. Default: GET `endpoint` with no changes. */
	requestMapper?: (request: Request, endpoint: string) => { url: string; init?: RequestInit };
	/** Turns the service's JSON into this package's shape. */
	responseMapper: (json: unknown, request: Request) => Result;
	fetcher?: typeof fetch;
}
