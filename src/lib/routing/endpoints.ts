import { distanceMeters } from './geo.js';
import { networkNameOf } from './format.js';
import type { RouteGraph } from './graph.js';
import type { HybridRouteEndpoint, ResolvedRouteEndpoint, RouteErrorParams } from './hybrid-types.js';
import { formatRouteError } from './text.js';
import type { RouteNode } from './types.js';

const GOPHER_WAY_TYPES = new Set(['junction', 'endpoint', 'elevator', 'stairs', 'floor-transition', 'wayfinding']);

/** A node of the Gopher Way network itself (not an entrance or outdoor node). */
export const isGopherWayNode = (node: RouteNode | undefined) => !!node && GOPHER_WAY_TYPES.has(node.type);

export type EndpointErrorCode =
	| 'unknown-node'
	| 'unknown-access-point'
	| 'access-point-not-in-graph'
	| 'unknown-building'
	| 'floor-not-in-network'
	| 'building-has-no-entrance'
	| 'point-off-network'
	| 'empty-endpoint';

export class EndpointError extends Error {
	readonly code: EndpointErrorCode;
	/** The values in the message, for writing it in another language (see `formatRouteError`). */
	readonly params: RouteErrorParams;
	/** Without `message`, the English text is made from `code` and `params`. */
	constructor(code: EndpointErrorCode, message?: string, params: RouteErrorParams = {}) {
		super(message ?? formatRouteError(code, params));
		this.code = code;
		this.params = params;
	}
}

const fail = (code: EndpointErrorCode, params: RouteErrorParams = {}) => new EndpointError(code, undefined, params);

export interface ResolveOptions {
	/** How far a `{ lat, lng }` point may be from the outdoor network or an entrance. Default 75 m. */
	maxSnapMeters?: number;
}

function connected(graph: RouteGraph, node: RouteNode) {
	return (graph.adjacency.get(node.id)?.length ?? 0) > 0;
}

function entrancesOf(graph: RouteGraph, buildingId: string): RouteNode[] {
	const listed = graph.buildings?.find((b) => b.id === buildingId)?.entranceNodeIds;
	const ids = listed ?? graph.nodes.filter((n) => n.type === 'entrance' && n.buildingId === buildingId).map((n) => n.id);
	return ids.map((id) => graph.nodeById.get(id)).filter((n): n is RouteNode => !!n && connected(graph, n));
}

/**
 * Resolves an endpoint to graph nodes. Throws `EndpointError` (with a `code`) when it
 * cannot: a building is never reduced to its centre point.
 */
export function resolveRouteEndpoint(
	graph: RouteGraph,
	endpoint: HybridRouteEndpoint | string,
	options: ResolveOptions = {}
): ResolvedRouteEndpoint {
	const input = typeof endpoint === 'string' ? { nodeId: endpoint } : endpoint;
	const base = (node: RouteNode, kind: ResolvedRouteEndpoint['kind'], label: string): ResolvedRouteEndpoint => ({
		input: endpoint,
		kind,
		label: input.label ?? label,
		buildingId: node.buildingId,
		floor: node.floor,
		nodeIds: node.type === 'outdoor' ? [] : [node.id],
		outdoorNodeId: node.type === 'outdoor' ? node.id : undefined,
		lat: node.lat,
		lng: node.lng,
		onGopherWay: isGopherWayNode(node)
	});
	const nameOf = (id: string) => graph.buildings?.find((b) => b.id === id)?.name ?? id;
	const buildingParams = (buildingId: string) => ({ buildingId, buildingName: graph.buildings?.find((b) => b.id === buildingId)?.name });

	if (input.nodeId) {
		const node = graph.nodeById.get(input.nodeId);
		if (!node || !connected(graph, node)) throw fail('unknown-node', { nodeId: input.nodeId });
		return base(node, 'node', node.name ?? (node.buildingId ? nameOf(node.buildingId) : node.id));
	}

	if (input.accessPointId) {
		const point = graph.accessPointById.get(input.accessPointId);
		if (!point) throw fail('unknown-access-point', { accessPointId: input.accessPointId });
		const id = point.properties.graphNodeId ?? point.properties.connectedNodeId;
		const node = id ? graph.nodeById.get(id) : undefined;
		if (!node) {
			throw fail('access-point-not-in-graph', { accessPointId: input.accessPointId });
		}
		return base(node, 'access-point', point.properties.name ?? input.accessPointId);
	}

	if (input.buildingId) {
		const buildingId = input.buildingId;
		const gopherWay = graph.nodes.filter((n) => n.buildingId === buildingId && isGopherWayNode(n) && connected(graph, n));
		const entrances = entrancesOf(graph, buildingId);
		let nodes: RouteNode[];
		if (gopherWay.length) {
			nodes = input.floor ? gopherWay.filter((n) => n.floor === input.floor) : gopherWay;
			if (!nodes.length) {
				const floors = [...new Set(gopherWay.map((n) => n.floor))].sort() as string[];
				throw fail('floor-not-in-network', {
					...buildingParams(buildingId),
					floor: input.floor,
					floors,
					networkName: networkNameOf(graph)
				});
			}
		} else if (entrances.length) {
			// Not a Gopher Way building: start / end at its entrances. The floor is unknown.
			nodes = entrances;
		} else if (graph.buildings?.some((b) => b.id === buildingId) || graph.nodes.some((n) => n.buildingId === buildingId)) {
			throw fail('building-has-no-entrance', buildingParams(buildingId));
		} else {
			throw fail('unknown-building', { buildingId });
		}
		// With a point as well, keep the nodes nearest to it first (Dijkstra uses all).
		if (input.lat !== undefined && input.lng !== undefined) {
			const p = [input.lng, input.lat];
			nodes = [...nodes].sort((a, b) => distanceMeters([a.lng, a.lat], p) - distanceMeters([b.lng, b.lat], p));
		}
		return {
			input: endpoint,
			kind: 'building',
			label: input.label ?? `${nameOf(buildingId)}${input.floor ? `, floor ${input.floor}` : ''}`,
			buildingId,
			floor: input.floor,
			nodeIds: nodes.map((n) => n.id),
			lat: nodes[0].lat,
			lng: nodes[0].lng,
			onGopherWay: gopherWay.length > 0
		};
	}

	if (input.lat !== undefined && input.lng !== undefined) {
		const max = options.maxSnapMeters ?? 75;
		const p = [input.lng, input.lat];
		// A device position says nothing reliable about floors, so it is matched to the
		// outdoor network or an entrance, not to an indoor node.
		let best: { node: RouteNode; d: number } | null = null;
		for (const node of graph.nodes) {
			if (node.type !== 'outdoor' && node.type !== 'entrance') continue;
			const d = distanceMeters([node.lng, node.lat], p);
			if (d <= max && (!best || d < best.d) && connected(graph, node)) best = { node, d };
		}
		if (!best) throw fail('point-off-network', { maxSnapMeters: max, lat: input.lat, lng: input.lng });
		return {
			...base(best.node, 'point', `${input.lat.toFixed(5)}, ${input.lng.toFixed(5)}`),
			lat: input.lat,
			lng: input.lng,
			snapDistanceMeters: Math.round(best.d * 10) / 10,
			onGopherWay: false
		};
	}

	throw fail('empty-endpoint');
}
