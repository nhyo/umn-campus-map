import { buildRouteGraph, type RouteGraph } from './graph.js';
import { parseRouteData } from './parse.js';
import type { RawRouteData, RouteData, RouteDataSources } from './types.js';

/**
 * URLs of the routing files shipped with this package. Importing this module makes
 * bundlers that understand `new URL(..., import.meta.url)` copy them into the build.
 */
export const bundledRouteDataSources: RouteDataSources = {
	manifest: new URL('../data/routing/manifest.json', import.meta.url).href,
	nodes: new URL('../data/routing/nodes.geojson', import.meta.url).href,
	edges: new URL('../data/routing/edges.geojson', import.meta.url).href,
	accessPoints: new URL('../data/routing/access-points.geojson', import.meta.url).href,
	verticalConnectors: new URL('../data/routing/vertical-connectors.geojson', import.meta.url).href,
	segmentAttributes: new URL('../data/routing/segment-attributes.json', import.meta.url).href,
	routeStatus: new URL('../data/routing/route-status.json', import.meta.url).href,
	outdoorNetwork: new URL('../data/routing/outdoor-network.json', import.meta.url).href,
	buildings: new URL('../data/routing/buildings.json', import.meta.url).href
};

export interface LoadRouteDataOptions {
	/** Defaults to the bundled files. */
	sources?: RouteDataSources;
	fetch?: typeof fetch;
	signal?: AbortSignal;
}

/** Fetches and parses the routing files (in parallel). */
export async function loadRouteData(options: LoadRouteDataOptions = {}): Promise<RouteData> {
	const sources = options.sources ?? bundledRouteDataSources;
	const doFetch = options.fetch ?? fetch;
	const keys = (Object.keys(sources) as (keyof RouteDataSources)[]).filter((key) => sources[key]);
	const values = await Promise.all(
		keys.map(async (key) => {
			const response = await doFetch(sources[key]!, { signal: options.signal });
			if (!response.ok) {
				throw new Error(`Routing data request for ${sources[key]} failed with status ${response.status}`);
			}
			return response.json() as Promise<unknown>;
		})
	);
	const raw = Object.fromEntries(keys.map((key, i) => [key, values[i]])) as unknown as RawRouteData;
	return parseRouteData(raw);
}

/**
 * Loads the routing data and indexes it for a planner:
 *
 * ```ts
 * const graph = await loadRouteGraph();
 * neighbors(graph, nodeId, { accessibleOnly: true });
 * ```
 */
export async function loadRouteGraph(options: LoadRouteDataOptions = {}): Promise<RouteGraph> {
	return buildRouteGraph(await loadRouteData(options));
}
