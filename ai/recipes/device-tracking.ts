// task: follow the device along a route and re-plan when it leaves the route
import { matchPositionToRoute, planHybridRoute, type DevicePosition, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
let route: PlannedRoute;
declare const destination: { buildingId: string };

navigator.geolocation.watchPosition(async ({ coords }) => {
	// GPS has no floor: set floor / buildingId only from the user's choice.
	const position: DevicePosition = { lat: coords.latitude, lng: coords.longitude, accuracyMeters: coords.accuracy };
	const match = matchPositionToRoute(graph, position, route);
	if (match.shouldReroute) {
		route = await planHybridRoute({ graph, origin: { lat: position.lat, lng: position.lng }, destination });
	}
	console.log(match.onRoute, match.legIndex, match.confidence, match.notes);
	// Pass `position` to <CampusMap currentPosition={position} plannedRoute={route} />.
}, undefined, { enableHighAccuracy: true });
