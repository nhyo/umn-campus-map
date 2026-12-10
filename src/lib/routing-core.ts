/**
 * The routing API without the bundled UMN data: everything `umn-campus-map/routing`
 * exports except `bundledRouteDataSources`. Nothing here refers to the bundled files,
 * so a bundler copies none of them into your build. Give your own data instead:
 *
 * ```ts
 * import { loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing/core';
 * const graph = await loadRouteGraph({ sources });
 * const route = await planHybridRoute({ graph, origin, destination });
 * ```
 *
 * `planHybridRoute` needs `graph`, `createFallbackRoutePlanner` needs `graph` or
 * `loadGraph`, and `loadRouteData` / `loadRouteGraph` need `sources`.
 */
export { loadRouteData, loadRouteGraph } from './routing/fetch.js';
export type { LoadRouteDataOptions } from './routing/fetch.js';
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
	getRouteDirections,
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
export type { EndpointErrorCode } from './routing/endpoints.js';
export { formatRouteDirection, formatRouteWarning, formatRouteFailureReason, formatRouteError } from './routing/text.js';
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
