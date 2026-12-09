// The planners of `umn-campus-map/routing`: the core planners (hybrid-planner.ts) with
// the bundled UMN data as the default graph.
import type { RouteGraph } from './graph.js';
import * as core from './hybrid-planner.js';
import type { BuildingNamer } from './legs.js';
import { loadRouteGraph, type LoadRouteDataOptions } from './loader.js';
import type { HybridRoutePreferences, PlannedRoute, RoutingProviders } from './hybrid-types.js';

export interface PlanHybridRouteInput extends Omit<core.PlanHybridRouteInput, 'graph'> {
	/** The routing graph; loaded with `loadRouteGraph()` (and cached) when left out. */
	graph?: RouteGraph;
	/** Options for loading the graph when `graph` is not given. */
	loadOptions?: LoadRouteDataOptions;
}

let cachedGraph: Promise<RouteGraph> | null = null;

/**
 * Plans a route that uses the Gopher Way as much as it can:
 * 1. Gopher Way only (`gopher-way-only`);
 * 2. Gopher Way with short outdoor walks between access points, on the bundled
 *    OpenStreetMap network (`gopher-way-with-outdoor-connector`, or `outdoor-only`
 *    when a short walk alone is enough);
 * 3. the same, with outdoor providers walking the origin / destination side;
 * 4. only with `allowFullExternalFallback`: the whole route from an outdoor provider
 *    (`full-external-fallback`).
 * Each outdoor walk is at most `maxOutdoorDistanceMeters`. Without a route the result
 * has `status: 'no-route'` and `reasons`.
 */
export async function planHybridRoute(input: PlanHybridRouteInput): Promise<PlannedRoute> {
	const { loadOptions, ...rest } = input;
	const graph = input.graph ?? (await (cachedGraph ??= loadRouteGraph(loadOptions)));
	return core.planHybridRoute({ ...rest, graph });
}

export interface FallbackRoutePlannerOptions {
	graph?: RouteGraph;
	loadOptions?: LoadRouteDataOptions;
	providers?: RoutingProviders;
	/** Defaults merged under each request's preferences. */
	preferences?: Partial<HybridRoutePreferences>;
	buildingName?: BuildingNamer;
}

/**
 * A planner with its providers set up once. Providers are tried in order (remote
 * first, for example) and the bundled local network is always there underneath, so a
 * failing remote provider falls back to local data.
 */
export function createFallbackRoutePlanner(options: FallbackRoutePlannerOptions = {}) {
	const { graph, loadOptions, ...rest } = options;
	return core.createFallbackRoutePlanner(
		graph ? { ...rest, graph } : { ...rest, loadGraph: () => loadRouteGraph(loadOptions) }
	);
}
