// Loading routing files from URLs the caller gives. No bundled data here: this module
// must stay free of `new URL(..., import.meta.url)` so `umn-campus-map/routing/core`
// does not pull the UMN files into a build.
import { buildRouteGraph, type RouteGraph } from './graph.js';
import { parseRouteData } from './parse.js';
import type { RawRouteData, RouteData, RouteDataSources } from './types.js';

export interface LoadRouteDataOptions {
	/** URLs of the routing files. */
	sources: RouteDataSources;
	fetch?: typeof fetch;
	signal?: AbortSignal;
}

/** Fetches and parses the routing files at `options.sources` (in parallel). */
export async function loadRouteData(options: LoadRouteDataOptions): Promise<RouteData> {
	const sources = options?.sources;
	if (!sources) {
		throw new TypeError(
			'loadRouteData from umn-campus-map/routing/core needs options.sources; import from umn-campus-map/routing to load the bundled UMN data.'
		);
	}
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

/** Loads the routing files at `options.sources` and indexes them for a planner. */
export async function loadRouteGraph(options: LoadRouteDataOptions): Promise<RouteGraph> {
	return buildRouteGraph(await loadRouteData(options));
}
