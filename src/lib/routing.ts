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
export type { ValidateOptions } from './routing/validate.js';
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
