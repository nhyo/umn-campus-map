import type {
	AccessPoint,
	RouteData,
	RouteEdge,
	RouteNode,
	RouteStatus,
	SegmentAttributes,
	VerticalConnector
} from './types.js';

/** One way to leave a node. */
export interface RouteStep {
	edge: RouteEdge;
	/** The node this step leads to. */
	to: string;
	/** The edge is walked from `to` back to `from`. */
	reverse: boolean;
	/** `false` when the edge's direction is `unknown` (the step is allowed, not confirmed). */
	directionKnown: boolean;
}

export interface RouteGraph extends RouteData {
	nodeById: Map<string, RouteNode>;
	edgeById: Map<string, RouteEdge>;
	/** Steps out of each node. Edges with an unknown direction appear both ways. */
	adjacency: Map<string, RouteStep[]>;
	attributesBySegment: Map<string, SegmentAttributes>;
	statusByTarget: Map<string, RouteStatus>;
	connectorById: Map<string, VerticalConnector>;
	accessPointById: Map<string, AccessPoint>;
}

export function buildRouteGraph(data: RouteData): RouteGraph {
	const adjacency = new Map<string, RouteStep[]>();
	const push = (node: string, step: RouteStep) => {
		const list = adjacency.get(node);
		if (list) list.push(step);
		else adjacency.set(node, [step]);
	};

	for (const edge of data.edges) {
		const known = edge.direction !== 'unknown';
		if (edge.direction !== 'backward') {
			push(edge.from, { edge, to: edge.to, reverse: false, directionKnown: known });
		}
		if (edge.direction !== 'forward') {
			push(edge.to, { edge, to: edge.from, reverse: true, directionKnown: known });
		}
	}

	return {
		...data,
		nodeById: new Map(data.nodes.map((node) => [node.id, node])),
		edgeById: new Map(data.edges.map((edge) => [edge.id, edge])),
		adjacency,
		attributesBySegment: new Map(data.segmentAttributes.map((entry) => [entry.segmentId, entry])),
		statusByTarget: new Map(data.routeStatus.map((entry) => [entry.targetId, entry])),
		connectorById: new Map(data.verticalConnectors.map((c) => [c.properties.id, c])),
		accessPointById: new Map(data.accessPoints.map((a) => [a.properties.id, a]))
	};
}

/**
 * What a planner may use. Defaults are cautious: closed and partly closed segments
 * are avoided and placeholder (`unknown`) connections are not used.
 */
export interface RoutePreferences {
	/** Step-free only: no stairs or edges known to be inaccessible. Default `false`. */
	accessibleOnly?: boolean;
	/**
	 * With `accessibleOnly`, count `accessible: 'unknown'` as accessible. Default `true`
	 * (project rule); `false` uses only edges known to be accessible.
	 */
	allowUnknownAccessibility?: boolean;
	/** Allow edges with `connectionConfidence: 'inferred'`. Default `true`. */
	allowInferredConnections?: boolean;
	/** Allow placeholder edges (`connectionConfidence: 'unknown'`). Default `false`. */
	allowUnknownConnections?: boolean;
	/** Allow `restricted` edges (for example partial closures). Default `false`. */
	allowRestricted?: boolean;
	/** Allow edges known to need a U Card. Default `true` (no edge is known to yet). */
	allowCardRequired?: boolean;
	/** Allow elevators. Default `true`. */
	allowElevators?: boolean;
	/** Allow stairs. Default `true` (ignored when `accessibleOnly`). */
	allowStairs?: boolean;
}

export interface EdgeCheck {
	usable: boolean;
	/** Why the edge is not usable, or what is uncertain about it. */
	reasons: string[];
}

/**
 * Outdoor way pieces and the entrance links onto them. Project rule: outdoor ways have
 * no restrictions, so the inferred-connection preference does not apply to them.
 */
export function isOutdoorEdge(edge: RouteEdge): boolean {
	return edge.mode === 'outdoor' || edge.mode === 'outdoor-connection';
}

/** Whether an edge may be used under the given preferences. Closed edges never are. */
export function checkEdge(edge: RouteEdge, preferences: RoutePreferences = {}): EdgeCheck {
	const p = {
		accessibleOnly: false,
		// Project rule: unknown accessibility counts as accessible unless turned off.
		allowUnknownAccessibility: true,
		allowInferredConnections: true,
		allowUnknownConnections: false,
		allowRestricted: false,
		allowCardRequired: true,
		allowElevators: true,
		allowStairs: true,
		...preferences
	};
	const blocked: string[] = [];
	const caveats: string[] = [];

	if (edge.status === 'closed' || edge.temporarilyClosed) blocked.push('closed');
	if (edge.status === 'restricted') (p.allowRestricted ? caveats : blocked).push('restricted');
	if (edge.status === 'unknown') caveats.push('status unknown');

	if (edge.connectionConfidence === 'unknown') {
		(p.allowUnknownConnections ? caveats : blocked).push('connection unknown');
	} else if (edge.connectionConfidence === 'inferred' && !isOutdoorEdge(edge)) {
		(p.allowInferredConnections ? caveats : blocked).push('connection inferred');
	}

	const stairs = edge.mode === 'stairs' || edge.highway === 'steps';
	if (edge.mode === 'elevator' && !p.allowElevators) blocked.push('elevator');
	if (stairs && (!p.allowStairs || p.accessibleOnly)) blocked.push('stairs');

	if (p.accessibleOnly) {
		if (edge.accessible === false) blocked.push('not accessible');
		else if (edge.accessible === 'unknown') {
			(p.allowUnknownAccessibility ? caveats : blocked).push('accessibility unknown');
		}
	} else if (edge.accessible === 'unknown') {
		caveats.push('accessibility unknown');
	}

	if (edge.requiresCard === true && !p.allowCardRequired) blocked.push('U Card required');
	if (edge.requiresCard === 'unknown') caveats.push('card access unknown');
	if (edge.direction === 'unknown') caveats.push('direction unknown');

	return { usable: blocked.length === 0, reasons: blocked.length ? blocked : caveats };
}

/** Usable steps out of a node. */
export function neighbors(
	graph: RouteGraph,
	nodeId: string,
	preferences: RoutePreferences = {}
): RouteStep[] {
	return (graph.adjacency.get(nodeId) ?? []).filter((step) => checkEdge(step.edge, preferences).usable);
}

const M_PER_DEG_LAT = 111_195;

/** Nearest node to a point, optionally restricted (for example to a building and floor). */
export function nearestNode(
	graph: RouteGraph,
	lat: number,
	lng: number,
	filter: (node: RouteNode) => boolean = (node) => graph.adjacency.has(node.id)
): { node: RouteNode; distanceMeters: number } | null {
	const mPerDegLng = M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180);
	let best: { node: RouteNode; distanceMeters: number } | null = null;
	for (const node of graph.nodes) {
		if (!filter(node)) continue;
		const d = Math.hypot((node.lat - lat) * M_PER_DEG_LAT, (node.lng - lng) * mPerDegLng);
		if (!best || d < best.distanceMeters) best = { node, distanceMeters: d };
	}
	return best;
}

/** Node ids reachable from `start` under the preferences (breadth-first). */
export function reachableFrom(
	graph: RouteGraph,
	start: string,
	preferences: RoutePreferences = {}
): Set<string> {
	const seen = new Set([start]);
	const queue = [start];
	while (queue.length) {
		const current = queue.shift() as string;
		for (const step of neighbors(graph, current, preferences)) {
			if (!seen.has(step.to)) {
				seen.add(step.to);
				queue.push(step.to);
			}
		}
	}
	return seen;
}
