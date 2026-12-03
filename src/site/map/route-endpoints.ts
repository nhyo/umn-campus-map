// Wrapper module: building lists, floors, search and endpoint checks.
import {
	createFallbackBuildingSearchProvider,
	createLocalBuildingSearchProvider,
	EndpointError,
	resolveRouteEndpoint,
	searchResultToEndpoint,
	type BuildingSearchProvider,
	type BuildingSearchResult,
	type HybridRouteEndpoint,
	type ResolvedRouteEndpoint,
	type RouteGraph,
	type RoutingBuilding
} from '#lib/routing.js';
import type { CampusMapIndex } from '#lib';

/** Buildings a route can start or end at, sorted by name. */
export function routableBuildings(graph: RouteGraph): RoutingBuilding[] {
	return (graph.buildings ?? [])
		.filter((building) => building.gopherWay || building.entranceNodeIds.length > 0)
		.toSorted((a, b) => a.name.localeCompare(b.name));
}

/**
 * Floors with Gopher Way nodes in a building. Only these floors can be passed as
 * `floor`; a building without Gopher Way nodes has none (its floor is unknown and the
 * route starts / ends at its entrances).
 */
export function gopherWayFloors(graph: RouteGraph, buildingId: string): string[] {
	const floors = new Set<string>();
	for (const node of graph.nodes) {
		if (node.buildingId !== buildingId || !node.floor) continue;
		if (node.type === 'entrance' || node.type === 'outdoor') continue;
		if (!graph.adjacency.has(node.id)) continue;
		floors.add(node.floor);
	}
	return [...floors].sort();
}

/**
 * Local search over the routing buildings (and the map index, when the map has loaded),
 * optionally followed by a remote provider. A failing remote provider is skipped and
 * reported through `onError`.
 */
export function createBuildingSearch(
	graph: RouteGraph,
	options: {
		index?: CampusMapIndex | null;
		aliases?: Record<string, string[]>;
		remote?: BuildingSearchProvider;
		onError?: (providerId: string, error: unknown) => void;
	} = {}
): BuildingSearchProvider {
	const local = createLocalBuildingSearchProvider(options.index ?? null, { graph, aliases: options.aliases });
	return options.remote ? createFallbackBuildingSearchProvider([local, options.remote], options.onError) : local;
}

/** A search result (plus the floor the user picked) as a route endpoint. */
export function endpointFromSearch(result: BuildingSearchResult, floor?: string): HybridRouteEndpoint {
	const endpoint = searchResultToEndpoint(result);
	// Never route to the label point: lat / lng of a result are for display only.
	return floor && endpoint.buildingId ? { ...endpoint, floor } : endpoint;
}

export type EndpointCheck =
	| { ok: true; resolved: ResolvedRouteEndpoint }
	| { ok: false; code: string; message: string };

/** Resolves an endpoint before planning, so the UI can say which side is wrong. */
export function checkEndpoint(graph: RouteGraph, endpoint: HybridRouteEndpoint | string): EndpointCheck {
	try {
		return { ok: true, resolved: resolveRouteEndpoint(graph, endpoint) };
	} catch (error) {
		if (error instanceof EndpointError) return { ok: false, code: error.code, message: error.message };
		return { ok: false, code: 'invalid-endpoint', message: (error as Error).message };
	}
}
