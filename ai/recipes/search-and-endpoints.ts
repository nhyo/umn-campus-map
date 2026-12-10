// task: search buildings, pick a floor, plan between search results
import {
	createLocalBuildingSearchProvider,
	planHybridRoute,
	searchResultToEndpoint,
	type RouteGraph
} from 'umn-campus-map/routing';

declare const graph: RouteGraph;
// With `graph`: every building of the routing data, not only Gopher Way buildings. ASCII queries only.
const search = createLocalBuildingSearchProvider(null, { graph, aliases: { '01-165': ['CSE building'] } });
const [from] = await search.search({ query: 'keller', limit: 5 });
const [to] = await search.search({ query: 'coffman' });

// Floors that can be an endpoint of a building on the indoor network:
const floors = [...new Set(graph.nodes.filter((n) => n.buildingId === from.buildingId && n.floor).map((n) => n.floor))];
console.log(from.name, floors);

const route = await planHybridRoute({
	graph,
	origin: { ...searchResultToEndpoint(from), floor: floors[0] },
	destination: searchResultToEndpoint(to),
	preferences: { requireAccessible: true }
});
if (route.status === 'invalid-input' && route.error?.code === 'floor-not-in-network') console.log(route.error.params?.floors);
