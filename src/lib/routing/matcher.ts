// Matching a device position to the graph and to a planned route.
//
// GPS is unreliable indoors and says nothing about floors. The floor of a match comes
// from the device / user (`position.floor`) when given, otherwise from the matched
// route edge, and `floorSource` says which. Matches to indoor edges without a known
// floor are never better than `low` confidence.
import { distanceMeters, pointToGeometryMeters } from './geo.js';
import type { RouteGraph } from './graph.js';
import type { DevicePosition, MapMatcherProvider, PlannedRoute, RouteMatch } from './hybrid-types.js';
import type { RouteNode } from './types.js';

/**
 * Nearest connected route node to a position. With `position.floor` (or `buildingId`)
 * only nodes on that floor (or in that building) and outdoor / entrance nodes count.
 */
export function findNearestRouteNode(
	graph: RouteGraph,
	position: DevicePosition,
	options: { maxDistanceMeters?: number } = {}
): RouteNode | null {
	const p = [position.lng, position.lat];
	let best: { node: RouteNode; d: number } | null = null;
	for (const node of graph.nodes) {
		if (!graph.adjacency.has(node.id)) continue;
		const outside = node.type === 'outdoor' || node.type === 'entrance';
		if (!outside) {
			if (position.floor && node.floor !== position.floor) continue;
			if (position.buildingId && node.buildingId !== position.buildingId) continue;
		}
		const d = distanceMeters([node.lng, node.lat], p);
		if (d <= (options.maxDistanceMeters ?? Infinity) && (!best || d < best.d)) best = { node, d };
	}
	return best?.node ?? null;
}

function confidenceOf(accuracy: number | undefined): RouteMatch['confidence'] {
	if (accuracy === undefined) return 'unknown';
	if (accuracy <= 10) return 'high';
	if (accuracy <= 30) return 'medium';
	return 'low';
}

/**
 * Where a position is relative to a planned route: the nearest route edge and node,
 * the distance, the building / floor and whether to plan again. `onRoute` uses
 * `onRouteMeters` (default 25 m, widened by the reported accuracy up to 50 m).
 */
export function matchPositionToRoute(
	graph: RouteGraph,
	position: DevicePosition,
	route: PlannedRoute,
	options: { onRouteMeters?: number } = {}
): RouteMatch {
	const p = [position.lng, position.lat];
	const notes: string[] = [];
	let best: { d: number; edgeId?: string; legIndex: number } | null = null;
	route.legs.forEach((leg, legIndex) => {
		const parts = leg.segments.length ? leg.segments : [{ edgeId: undefined, geometry: leg.geometry }];
		for (const part of parts) {
			// With a known floor, skip indoor parts on other floors.
			const edge = part.edgeId ? graph.edgeById.get(part.edgeId) : undefined;
			if (position.floor && edge?.floor && edge.floor !== position.floor) continue;
			const d = pointToGeometryMeters(p, part.geometry);
			if (!best || d < best.d) best = { d, edgeId: part.edgeId, legIndex };
		}
	});
	const match = best as { d: number; edgeId?: string; legIndex: number } | null;
	if (!match) {
		return {
			onRoute: false,
			distanceToRouteMeters: Infinity,
			floorSource: position.floor ? 'device' : 'unknown',
			floor: position.floor,
			confidence: 'unknown',
			shouldReroute: false,
			notes: ['The route has no geometry to match against.']
		};
	}
	const edge = match.edgeId ? graph.edgeById.get(match.edgeId) : undefined;
	const leg = route.legs[match.legIndex];
	const nodes = edge ? [edge.from, edge.to].map((id) => graph.nodeById.get(id)).filter((n): n is RouteNode => !!n) : [];
	const nearestNode = nodes.sort(
		(a, b) => distanceMeters([a.lng, a.lat], p) - distanceMeters([b.lng, b.lat], p)
	)[0];
	const indoor = leg.mode !== 'outdoor-connector' && leg.mode !== 'outdoor-walk';
	let confidence = confidenceOf(position.accuracyMeters);
	if (position.accuracyMeters !== undefined && position.accuracyMeters > 30) {
		notes.push(`Location accuracy is ${Math.round(position.accuracyMeters)} m; the match is approximate.`);
	}
	const tolerance = (options.onRouteMeters ?? 25) + Math.min(position.accuracyMeters ?? 0, 25);
	const onRoute = match.d <= tolerance;
	// Matched to an indoor part without a floor from the user: the position is not
	// presented as a precise indoor location.
	if (onRoute && indoor && !position.floor) {
		if (confidence === 'high' || confidence === 'medium') confidence = 'low';
		notes.push('Indoors: GPS cannot tell the floor; choose the building and floor to confirm the position.');
	}
	const floor = position.floor ?? (indoor ? edge?.floor ?? nearestNode?.floor : undefined);
	return {
		onRoute,
		nearestNodeId: nearestNode?.id,
		nearestEdgeId: match.edgeId,
		legIndex: match.legIndex,
		distanceToRouteMeters: Math.round(match.d * 10) / 10,
		buildingId: position.buildingId ?? (indoor ? leg.buildingId ?? nearestNode?.buildingId : undefined),
		floor,
		floorSource: position.floor ? 'device' : floor ? 'route' : 'unknown',
		confidence,
		shouldReroute: !onRoute && (confidence === 'high' || confidence === 'medium'),
		notes
	};
}

/** Local matcher against the current route (or the nearest node without a route). */
export function createLocalMapMatcherProvider(
	graph: RouteGraph,
	currentRoute: () => PlannedRoute | null
): MapMatcherProvider {
	const match = async (position: DevicePosition): Promise<RouteMatch> => {
		const route = currentRoute();
		if (route && route.status === 'success') return matchPositionToRoute(graph, position, route);
		const node = findNearestRouteNode(graph, position);
		return {
			onRoute: false,
			nearestNodeId: node?.id,
			distanceToRouteMeters: Infinity,
			buildingId: position.buildingId ?? node?.buildingId,
			floor: position.floor,
			floorSource: position.floor ? 'device' : 'unknown',
			confidence: 'unknown',
			shouldReroute: false,
			notes: ['No route to match against.']
		};
	};
	return {
		id: 'local',
		match,
		matchTrace: (positions) => Promise.all(positions.map(match))
	};
}
