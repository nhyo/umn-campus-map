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
// Everything in the core entry, with the bundled data as the default where the core
// asks for a graph or sources. These explicit exports take the place of the core ones.
export * from './routing-core.js';
export { bundledRouteDataSources, loadRouteData, loadRouteGraph } from './routing/loader.js';
export type { LoadRouteDataOptions } from './routing/loader.js';
export { planHybridRoute, createFallbackRoutePlanner } from './routing/bundled-planner.js';
export type { PlanHybridRouteInput, FallbackRoutePlannerOptions } from './routing/bundled-planner.js';
