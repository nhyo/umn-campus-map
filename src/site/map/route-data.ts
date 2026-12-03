// Wrapper module: loads the routing data once and caches the RouteGraph.
//
// The graph is about 30 000 nodes (most of them the OpenStreetMap outdoor network).
// Load it once per page session, never per planning request.
import {
	bundledRouteDataSources,
	getRouteStatusFreshness,
	loadRouteGraph,
	type RouteDataSources,
	type RouteGraph
} from '#lib/routing.js';

/** Data could not be fetched or parsed. `cause` keeps the original error. */
export class RouteDataError extends Error {
	readonly code = 'data-load-error';
	constructor(message: string, options?: { cause?: unknown }) {
		super(message, options);
		this.name = 'RouteDataError';
	}
}

/** Bundled files without the outdoor network (~2.8 MB): Gopher Way-only planning. */
export function gopherWayOnlySources(): RouteDataSources {
	const indoor: RouteDataSources = { ...bundledRouteDataSources };
	delete indoor.outdoorNetwork;
	return indoor;
}

let cached: Promise<RouteGraph> | null = null;
let cachedSources: RouteDataSources | null = null;

export interface GetRouteGraphOptions {
	/**
	 * Self-hosted copies of the data files (for example on your CDN). Default: the files
	 * bundled with umn-campus-map, which Vite copies into the build.
	 */
	sources?: RouteDataSources;
	/** Cancels this caller's wait; an aborted load is not cached. */
	signal?: AbortSignal;
}

/**
 * The cached graph. The first call starts loading; later calls share the same promise.
 * A failed load is dropped from the cache so the next call retries.
 */
export function getRouteGraph(options: GetRouteGraphOptions = {}): Promise<RouteGraph> {
	const sources = options.sources ?? bundledRouteDataSources;
	if (!cached || cachedSources !== sources) {
		cachedSources = sources;
		cached = loadRouteGraph({ sources, signal: options.signal }).catch((error: unknown) => {
			cached = null;
			if (error instanceof DOMException && error.name === 'AbortError') throw error;
			throw new RouteDataError('The routing data could not be loaded.', { cause: error });
		});
	}
	return cached;
}

/** Drops the cached graph (for example after deploying new data files). */
export function clearRouteGraphCache() {
	cached = null;
	cachedSources = null;
}

/** Version facts to show next to routes (data version, generation time, status age). */
export function describeRouteData(graph: RouteGraph) {
	const freshness = getRouteStatusFreshness(graph);
	return {
		dataVersion: graph.manifest.version,
		generatedAt: graph.manifest.generatedAt,
		coverage: graph.manifest.coverage,
		statusUpdatedAt: freshness.updatedAt,
		statusStale: freshness.stale,
		hasOutdoorNetwork: graph.nodes.some((node) => node.type === 'outdoor')
	};
}
