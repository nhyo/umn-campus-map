// Project module: route status. The package ships a status snapshot (every connection
// "open" by project rule); it is not a live campus status service. A project that has a
// real status feed plugs it in here and refreshes it on its own schedule.
import {
	applyRouteStatuses,
	createFallbackRouteStatusProvider,
	createLocalRouteStatusProvider,
	createRemoteRouteStatusProvider,
	getRouteStatusFreshness,
	type RouteGraph,
	type RouteStatus,
	type RouteStatusProvider,
	type RouteWarning
} from '#lib/routing.js';

/**
 * Remote feed (when the project has one) first, bundled snapshot second. The remote
 * endpoint is the project's own backend: it holds any key and maps the upstream data.
 */
export function createStatusProvider(graph: RouteGraph, remoteEndpoint?: string): RouteStatusProvider {
	const local = createLocalRouteStatusProvider(graph);
	if (!remoteEndpoint) return local;
	const remote = createRemoteRouteStatusProvider({
		providerId: 'project-status-api',
		endpoint: remoteEndpoint,
		requestMapper: (request, endpoint) => {
			const url = new URL(endpoint, location.origin);
			if (request.buildingId) url.searchParams.set('building', request.buildingId);
			return { url: url.href };
		},
		// The backend already answers in RouteStatus[]; check the shape anyway.
		responseMapper: (json) => {
			if (!Array.isArray(json)) throw new Error('expected an array of statuses');
			return json as RouteStatus[];
		}
	});
	return createFallbackRouteStatusProvider([remote, local]);
}

export interface StatusRefresh {
	/** Graph with the statuses applied (the input graph when nothing changed). */
	graph: RouteGraph;
	/** Present when the feed failed or the data is old: show it with the route. */
	warning?: RouteWarning;
	providerId: string;
	refreshedAt: string;
}

/**
 * Fetches statuses and applies them to a copy of the graph. Call it on a timer (for
 * example every few minutes) and keep the result, instead of passing the provider to
 * every planHybridRoute() call (that would rebuild the graph on each plan).
 */
export async function refreshRouteStatuses(base: RouteGraph, provider: RouteStatusProvider): Promise<StatusRefresh> {
	const refreshedAt = new Date().toISOString();
	try {
		const statuses = await provider.getStatuses();
		const graph = applyRouteStatuses(base, statuses);
		const freshness = getRouteStatusFreshness(graph);
		return {
			graph,
			providerId: provider.id,
			refreshedAt,
			warning: freshness.stale
				? { code: 'stale-status', severity: 'info', message: `Status data is from ${freshness.updatedAt}.` }
				: undefined
		};
	} catch (error) {
		const freshness = getRouteStatusFreshness(base);
		return {
			graph: base,
			providerId: provider.id,
			refreshedAt,
			warning: {
				code: 'stale-status',
				severity: 'warning',
				message: `Status feed failed (${(error as Error).message}); using the bundled snapshot from ${freshness.updatedAt ?? 'an unknown date'}.`,
				providerId: provider.id
			}
		};
	}
}
