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
import { campusMapDataMode, routingDataUrl } from '../config.js';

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
let cachedKey: string | null = null;

const REQUIRED_FILES = [
	'nodes',
	'edges',
	'accessPoints',
	'verticalConnectors',
	'segmentAttributes',
	'routeStatus'
] as const;
const OPTIONAL_FILES = ['outdoorNetwork', 'buildings'] as const;

function childUrl(base: string, file: string): string {
	return `${base.replace(/\/+$/, '')}/${file.replace(/^\/+/, '')}`;
}

async function externalRouteGraph(base: string, signal?: AbortSignal): Promise<RouteGraph> {
	const manifest = childUrl(base, 'manifest.json');
	const response = await fetch(manifest, { signal });
	if (!response.ok) throw new Error(`Routing data request for ${manifest} failed with status ${response.status}`);
	const value = (await response.json()) as { files?: Record<string, unknown> };
	const files = value.files ?? {};
	const missing = REQUIRED_FILES.filter((key) => typeof files[key] !== 'string');
	if (missing.length) throw new Error(`Routing manifest is missing files: ${missing.join(', ')}`);

	const sources = {
		manifest,
		...Object.fromEntries(
			[...REQUIRED_FILES, ...OPTIONAL_FILES]
				.filter((key) => typeof files[key] === 'string')
				.map((key) => [key, childUrl(base, files[key] as string)])
		)
	} as RouteDataSources;
	return loadRouteGraph({
		sources,
		signal,
		fetch: (url, init) => url === manifest ? Promise.resolve(Response.json(value)) : fetch(url, init)
	});
}

export interface GetRouteGraphOptions {
	/**
	 * Explicit file URLs. Otherwise use the site's configured data directory or its
	 * bundled default.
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
	const explicitKey = options.sources ? JSON.stringify(options.sources) : null;
	const key =
		explicitKey ??
		(campusMapDataMode === 'external'
			? `external:${routingDataUrl}`
			: campusMapDataMode === 'none'
				? 'none'
				: 'bundled');
	if (!cached || cachedKey !== key) {
		cachedKey = key;
		const load = options.sources
			? loadRouteGraph({ sources: options.sources, signal: options.signal })
			: campusMapDataMode === 'external'
				? externalRouteGraph(routingDataUrl!, options.signal)
				: campusMapDataMode === 'none'
					? Promise.reject(new Error('Campus map data is disabled.'))
					: loadRouteGraph({ sources: bundledRouteDataSources, signal: options.signal });
		const graph = load.catch((error: unknown) => {
			if (cached === graph) clearRouteGraphCache();
			if (error instanceof DOMException && error.name === 'AbortError') throw error;
			throw new RouteDataError('The routing data could not be loaded.', { cause: error });
		});
		cached = graph;
	}
	return cached;
}

/** Drops the cached graph (for example after deploying new data files). */
export function clearRouteGraphCache() {
	cached = null;
	cachedKey = null;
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
