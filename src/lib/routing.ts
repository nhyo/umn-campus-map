/**
 * Routing data for the Gopher Way and the outdoor walking network (OpenStreetMap):
 * nodes, edges, access points, vertical connectors, segment attributes and status,
 * with provenance on every record.
 *
 * ```ts
 * import { loadRouteGraph, neighbors } from 'umn-campus-map/routing';
 * const graph = await loadRouteGraph();
 * ```
 *
 * See DATA_SOURCES.md ("Routing data") for what is official, inferred or unknown.
 */
export { bundledRouteDataSources, loadRouteData, loadRouteGraph } from './routing/loader.js';
export type { LoadRouteDataOptions } from './routing/loader.js';
export { decodePolyline, parseOutdoorNetwork, parseRouteData } from './routing/parse.js';
export { validateRouteData, TWIN_CITIES_BOUNDS } from './routing/validate.js';
export {
	DATA_FORMAT_VERSION,
	DEFAULT_NETWORK_NAME,
	convertRouteDataFiles,
	networkNameOf
} from './routing/format.js';
export type { CoordinateBounds, ValidateOptions } from './routing/validate.js';
export { buildRouteGraph, checkEdge, isOutdoorEdge, nearestNode, neighbors, reachableFrom } from './routing/graph.js';
export type { EdgeCheck, RouteGraph, RoutePreferences, RouteStep } from './routing/graph.js';
export { planRoute } from './routing/planner.js';
export type {
	PlanRouteOptions,
	ResolvedEndpoint,
	RouteEndpoint,
	RouteFound,
	RouteLeg,
	RouteNotFound,
	RouteResult,
	RouteStepResult,
	RouteSummary
} from './routing/planner.js';
export type * from './routing/types.js';

// Hybrid planning: Gopher Way first, short outdoor connectors, external fallback last.
export {
	planHybridRoute,
	planGopherWayRoute,
	findNearbyGopherWayAccessPoints,
	getRouteInstructions,
	createFallbackRoutePlanner,
	validatePlannedRoute,
	resolvePreferences
} from './routing/hybrid-planner.js';
export type {
	PlanHybridRouteInput,
	GopherWayAccessCandidate,
	FallbackRoutePlannerOptions
} from './routing/hybrid-planner.js';
export { resolveRouteEndpoint, EndpointError } from './routing/endpoints.js';
export type { ResolveOptions } from './routing/endpoints.js';
export { combineRouteLegs } from './routing/legs.js';
export type { CombineOptions, BuildingNamer } from './routing/legs.js';
export {
	createLocalOutdoorRoutingProvider,
	createRemoteOutdoorRoutingProvider,
	createFallbackOutdoorRoutingProvider,
	checkProviderLeg
} from './routing/providers.js';
export type { RemoteOutdoorRoute } from './routing/providers.js';
export {
	createLocalBuildingSearchProvider,
	createRemoteBuildingSearchProvider,
	createFallbackBuildingSearchProvider,
	searchResultToEndpoint
} from './routing/search.js';
export type { LocalBuildingSearchOptions } from './routing/search.js';
export { findNearestRouteNode, matchPositionToRoute, createLocalMapMatcherProvider } from './routing/matcher.js';
export {
	getRouteStatus,
	getRouteStatusFreshness,
	applyRouteStatuses,
	createLocalRouteStatusProvider,
	createRemoteRouteStatusProvider,
	createFallbackRouteStatusProvider
} from './routing/status.js';
export { DEFAULT_HYBRID_ROUTE_PREFERENCES } from './routing/hybrid-types.js';
export type * from './routing/hybrid-types.js';
