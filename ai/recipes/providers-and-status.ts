// task: add a remote outdoor routing service and live open / closed status
import {
	applyRouteStatuses,
	createFallbackRoutePlanner,
	createRemoteOutdoorRoutingProvider,
	createRemoteRouteStatusProvider,
	type RouteGraph,
	type RouteStatus
} from 'umn-campus-map/routing';

declare const graph: RouteGraph;
declare const apiKey: string; // held by your app, never by the library

const outdoor = createRemoteOutdoorRoutingProvider({
	providerId: 'my-router',
	endpoint: 'https://router.example.com/walk',
	requestMapper: (req, endpoint) => ({
		url: `${endpoint}?from=${req.origin.lat},${req.origin.lng}&to=${req.destination.lat},${req.destination.lng}&key=${apiKey}`
	}),
	responseMapper: (json) => {
		const r = json as { line: [number, number][]; meters: number; seconds: number };
		return { geometry: { type: 'LineString', coordinates: r.line }, distanceMeters: r.meters, durationSeconds: r.seconds };
	}
});

// Planner with providers fixed once; the local OSM network is always tried after them.
const planner = createFallbackRoutePlanner({ graph, providers: { outdoorRouting: outdoor }, preferences: { maxOutdoorDistanceMeters: 300 } });
const route = await planner.plan({ origin: { buildingId: '01-050' }, destination: { buildingId: '02-322' }, allowFullExternalFallback: true });
console.log(route.routeStrategy, route.providerIds);

// Live status: refresh on a schedule and plan on the updated graph (not per plan).
const status = createRemoteRouteStatusProvider({
	providerId: 'facilities',
	endpoint: 'https://status.example.com/gopher-way',
	responseMapper: (json) => json as RouteStatus[]
});
let current = graph;
setInterval(async () => {
	current = applyRouteStatuses(graph, await status.getStatuses());
}, 5 * 60_000);
console.log(current.edges.length);
