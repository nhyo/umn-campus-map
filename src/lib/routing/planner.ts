import type { LineString, MultiLineString, Position } from 'geojson';
import { checkEdge, isOutdoorEdge, nearestNode, type RouteGraph, type RoutePreferences } from './graph.js';
import type { RouteEdge, RouteEdgeMode, RouteNode } from './types.js';

/**
 * Where a route starts or ends:
 * - a node id (`node:…`, `elevator:…`, …);
 * - `{ accessPointId }`: an access point, through its `connectedNodeId`;
 * - `{ buildingId, floor? }`: any node of that building (and floor), the planner picks
 *   the one that gives the cheapest route;
 * - `{ lat, lng, buildingId?, floor? }`: the nearest usable node to a point.
 */
export type RouteEndpoint =
	| string
	| { nodeId: string }
	| { accessPointId: string }
	| { buildingId: string; floor?: string }
	| { lat: number; lng: number; buildingId?: string; floor?: string };

export interface PlanRouteOptions extends RoutePreferences {
	/** What to minimise. Default `time` (estimated seconds). */
	optimize?: 'time' | 'distance';
	/** Only use edges whose direction is known. Default `false` (no edge has one yet). */
	requireKnownDirection?: boolean;
	/** Extra cost (seconds) for each `inferred` indoor edge, to prefer official ones. Default 0. Outdoor ways are exempt. */
	inferredPenaltySeconds?: number;
	/** Extra cost (seconds) for each edge whose accessibility is `unknown`. Default 0. */
	unknownAccessibilityPenaltySeconds?: number;
	/** Extra cost (seconds) for each floor change (elevator, transition). Default 0. */
	floorChangePenaltySeconds?: number;
	/** How far a `{ lat, lng }` endpoint may be from its node. Default 75 m. */
	maxSnapMeters?: number;
	/**
	 * When no route exists, try relaxing the preferences one at a time and report which
	 * relaxation would find one (`RouteNotFound.relaxations`). Default `true`.
	 */
	diagnose?: boolean;
}

export interface ResolvedEndpoint {
	/** Candidate start / end nodes (one, or all nodes of a building / floor). */
	nodeIds: string[];
	/** For `{ lat, lng }` endpoints: distance to the chosen node, in metres. */
	snapDistanceMeters?: number;
	description: string;
}

export interface RouteStepResult {
	edgeId: string;
	from: string;
	to: string;
	/** The edge was walked from its `to` node to its `from` node. */
	reverse: boolean;
	mode: RouteEdgeMode;
	segmentId?: string;
	buildingId?: string;
	/** Floor of the node this step ends on. */
	floor?: string;
	lengthMeters: number;
	/** Project estimate; see `RouteDataManifest.estimates`. */
	estimatedSeconds: number;
	connectionConfidence: RouteEdge['connectionConfidence'];
	/** Uncertainties that did not block the step (for example `accessibility unknown`). */
	caveats: string[];
	/** Geometry oriented in walking direction. */
	geometry: LineString | MultiLineString;
}

/** Consecutive steps in one building, on one floor, of one kind. */
export interface RouteLeg {
	/** `outdoor`: along outdoor ways (OpenStreetMap); `entrance`: between an entrance and the Gopher Way. */
	kind: 'walk' | 'elevator' | 'stairs' | 'floor-change' | 'building-change' | 'outdoor' | 'entrance';
	buildingId?: string;
	/** Floor at the start / end of the leg. */
	fromFloor?: string;
	toFloor?: string;
	fromNodeId: string;
	toNodeId: string;
	stepCount: number;
	lengthMeters: number;
	estimatedSeconds: number;
	segmentIds: string[];
}

export interface RouteSummary {
	floorChanges: number;
	buildings: string[];
	/** Inferred indoor / entrance steps (outdoor ways are counted in `outdoorSteps`). */
	inferredSteps: number;
	/** Steps along outdoor ways or from an entrance onto them (unrestricted by project rule). */
	outdoorSteps: number;
	/** Outdoor steps on `highway=steps`. */
	outdoorStairSteps: number;
	unknownConnectionSteps: number;
	unknownAccessibilitySteps: number;
	unknownStatusSteps: number;
	sameBuildingSteps: number;
	/** Steps whose geometry is only a straight line between nodes. */
	schematicSteps: number;
}

export interface RouteFound {
	found: true;
	origin: ResolvedEndpoint;
	destination: ResolvedEndpoint;
	nodeIds: string[];
	steps: RouteStepResult[];
	legs: RouteLeg[];
	totalLengthMeters: number;
	/** Sum of project estimates, not an official walking time. */
	totalEstimatedSeconds: number;
	/** The value that was minimised (seconds or metres, plus penalties). */
	cost: number;
	summary: RouteSummary;
	/** Plain-language notes about what in this route is uncertain. */
	warnings: string[];
	/** The full path as one line (walking direction). */
	geometry: LineString;
}

export interface RouteNotFound {
	found: false;
	reason: 'origin-not-found' | 'destination-not-found' | 'no-path';
	message: string;
	origin?: ResolvedEndpoint;
	destination?: ResolvedEndpoint;
	/** Number of nodes reachable from the origin under the preferences. */
	reachableNodeCount?: number;
	/** Preference changes that would each produce a route. */
	relaxations?: { change: Partial<PlanRouteOptions>; description: string }[];
}

export type RouteResult = RouteFound | RouteNotFound;

const STATUS_WARNINGS = 'No official live status exists: open/closed for most segments is unknown.';

function routeNodes(graph: RouteGraph, filter: (node: RouteNode) => boolean): string[] {
	return graph.nodes.filter((node) => graph.adjacency.has(node.id) && filter(node)).map((n) => n.id);
}

function resolveEndpoint(
	graph: RouteGraph,
	endpoint: RouteEndpoint,
	options: PlanRouteOptions
): ResolvedEndpoint | null {
	if (typeof endpoint === 'string' || 'nodeId' in endpoint) {
		const id = typeof endpoint === 'string' ? endpoint : endpoint.nodeId;
		return graph.nodeById.has(id) ? { nodeIds: [id], description: `node ${id}` } : null;
	}
	if ('accessPointId' in endpoint) {
		const point = graph.accessPointById.get(endpoint.accessPointId);
		const id = point?.properties.connectedNodeId;
		if (!id || !graph.nodeById.has(id)) return null;
		return { nodeIds: [id], description: `access point ${endpoint.accessPointId} (via ${id})` };
	}
	if ('lat' in endpoint) {
		const max = options.maxSnapMeters ?? 75;
		const hit = nearestNode(
			graph,
			endpoint.lat,
			endpoint.lng,
			(node) =>
				(graph.adjacency.get(node.id) ?? []).some((step) => checkEdge(step.edge, options).usable) &&
				(!endpoint.buildingId || node.buildingId === endpoint.buildingId) &&
				(!endpoint.floor || node.floor === endpoint.floor)
		);
		if (!hit || hit.distanceMeters > max) return null;
		return {
			nodeIds: [hit.node.id],
			snapDistanceMeters: Math.round(hit.distanceMeters * 10) / 10,
			description: `nearest node to ${endpoint.lat}, ${endpoint.lng}`
		};
	}
	const ids = routeNodes(
		graph,
		(node) =>
			node.buildingId === endpoint.buildingId && (!endpoint.floor || node.floor === endpoint.floor)
	);
	if (!ids.length) return null;
	return {
		nodeIds: ids,
		description: `building ${endpoint.buildingId}${endpoint.floor ? `, floor ${endpoint.floor}` : ''}`
	};
}

/** Small binary heap keyed by cost. */
class Queue {
	private items: { id: string; cost: number }[] = [];
	get size() {
		return this.items.length;
	}
	push(id: string, cost: number) {
		const items = this.items;
		items.push({ id, cost });
		let i = items.length - 1;
		while (i > 0) {
			const parent = (i - 1) >> 1;
			if (items[parent].cost <= items[i].cost) break;
			[items[parent], items[i]] = [items[i], items[parent]];
			i = parent;
		}
	}
	pop(): { id: string; cost: number } {
		const items = this.items;
		const top = items[0];
		const last = items.pop() as { id: string; cost: number };
		if (items.length) {
			items[0] = last;
			let i = 0;
			for (;;) {
				const l = 2 * i + 1;
				const r = l + 1;
				let m = i;
				if (l < items.length && items[l].cost < items[m].cost) m = l;
				if (r < items.length && items[r].cost < items[m].cost) m = r;
				if (m === i) break;
				[items[m], items[i]] = [items[i], items[m]];
				i = m;
			}
		}
		return top;
	}
}

const isFloorChange = (edge: RouteEdge) =>
	edge.mode === 'elevator' || edge.mode === 'stairs' || edge.mode === 'floor-transition';

function edgeCost(edge: RouteEdge, options: PlanRouteOptions): number {
	let cost =
		options.optimize === 'distance'
			? edge.lengthMeters
			: (edge.estimatedSeconds ?? edge.lengthMeters / 1.2);
	if (edge.connectionConfidence === 'inferred' && !isOutdoorEdge(edge)) cost += options.inferredPenaltySeconds ?? 0;
	if (edge.accessible === 'unknown') cost += options.unknownAccessibilityPenaltySeconds ?? 0;
	// A floor change is two edges (into and out of the transition node): half each.
	if (isFloorChange(edge)) cost += (options.floorChangePenaltySeconds ?? 0) / 2;
	return cost;
}

interface Search {
	cost: Map<string, number>;
	previous: Map<string, { node: string; edge: RouteEdge; reverse: boolean }>;
	reached: string | null;
}

/**
 * An entrance reached from inside the building ("<id>\u0000i") only leads outside:
 * an entrance links to every floor of its building, and must not stand in for an
 * elevator or stairs between them.
 */
const INSIDE = '\u0000i';
const nodeOfState = (state: string) => (state.endsWith(INSIDE) ? state.slice(0, -INSIDE.length) : state);

function search(graph: RouteGraph, starts: string[], targets: Set<string>, options: PlanRouteOptions): Search {
	const cost = new Map<string, number>();
	const previous: Search['previous'] = new Map();
	const done = new Set<string>();
	const queue = new Queue();
	for (const id of starts) {
		cost.set(id, 0);
		queue.push(id, 0);
	}
	while (queue.size) {
		const { id: state, cost: current } = queue.pop();
		if (done.has(state)) continue;
		done.add(state);
		const id = nodeOfState(state);
		if (targets.has(id)) return { cost, previous, reached: state };
		const inside = state.endsWith(INSIDE);
		for (const step of graph.adjacency.get(id) ?? []) {
			if (options.requireKnownDirection && !step.directionKnown) continue;
			const throughEntrance = step.edge.mode === 'entrance-connection';
			if (inside && throughEntrance) continue;
			if (!checkEdge(step.edge, options).usable) continue;
			const next = current + edgeCost(step.edge, options);
			const toEntrance = throughEntrance && graph.nodeById.get(step.to)?.type === 'entrance';
			const keepInside = inside && step.edge.mode === 'outdoor-connection';
			const nextState = toEntrance || keepInside ? step.to + INSIDE : step.to;
			if (next < (cost.get(nextState) ?? Infinity)) {
				cost.set(nextState, next);
				previous.set(nextState, { node: state, edge: step.edge, reverse: step.reverse });
				queue.push(nextState, next);
			}
		}
	}
	return { cost, previous, reached: null };
}

const round = (value: number, digits = 1) => Number(value.toFixed(digits));

function orient(geometry: LineString | MultiLineString, reverse: boolean): LineString | MultiLineString {
	if (!reverse) return geometry;
	if (geometry.type === 'LineString') {
		return { type: 'LineString', coordinates: [...geometry.coordinates].reverse() };
	}
	return {
		type: 'MultiLineString',
		coordinates: [...geometry.coordinates].reverse().map((line) => [...line].reverse())
	};
}

function legKind(edge: RouteEdge): RouteLeg['kind'] {
	if (edge.mode === 'elevator') return 'elevator';
	if (edge.mode === 'stairs') return 'stairs';
	if (edge.mode === 'floor-transition') return 'floor-change';
	if (edge.mode === 'building-connection') return 'building-change';
	if (isOutdoorEdge(edge)) return 'outdoor';
	if (edge.mode === 'entrance-connection') return 'entrance';
	return 'walk';
}

function buildLegs(graph: RouteGraph, steps: RouteStepResult[], startId: string): RouteLeg[] {
	const legs: RouteLeg[] = [];
	let fromNode = startId;
	for (const step of steps) {
		const edge = graph.edgeById.get(step.edgeId) as RouteEdge;
		const kind = legKind(edge);
		const startFloor = graph.nodeById.get(fromNode)?.floor;
		const endNode = graph.nodeById.get(step.to);
		const last = legs.at(-1);
		const sameWalk =
			last &&
			last.kind === kind &&
			(kind !== 'walk' || (last.buildingId === endNode?.buildingId && last.toFloor === endNode?.floor));
		if (last && sameWalk) {
			last.toNodeId = step.to;
			last.toFloor = endNode?.floor ?? last.toFloor;
			last.stepCount += 1;
			last.lengthMeters = round(last.lengthMeters + step.lengthMeters, 2);
			last.estimatedSeconds = round(last.estimatedSeconds + step.estimatedSeconds);
			if (step.segmentId && !last.segmentIds.includes(step.segmentId)) last.segmentIds.push(step.segmentId);
		} else {
			legs.push({
				kind,
				buildingId:
					kind === 'outdoor'
						? undefined
						: (endNode?.buildingId ?? edge.buildingId ?? graph.nodeById.get(fromNode)?.buildingId),
				fromFloor: startFloor,
				toFloor: endNode?.floor ?? startFloor,
				fromNodeId: fromNode,
				toNodeId: step.to,
				stepCount: 1,
				lengthMeters: step.lengthMeters,
				estimatedSeconds: step.estimatedSeconds,
				segmentIds: step.segmentId ? [step.segmentId] : []
			});
		}
		fromNode = step.to;
	}
	return legs;
}

function relaxations(
	graph: RouteGraph,
	origin: ResolvedEndpoint,
	targets: Set<string>,
	options: PlanRouteOptions
): RouteNotFound['relaxations'] {
	const candidates: { change: Partial<PlanRouteOptions>; description: string }[] = [];
	if (!options.allowUnknownConnections) {
		candidates.push({ change: { allowUnknownConnections: true }, description: 'allow placeholder (unknown) connections' });
	}
	if (!options.allowRestricted) {
		candidates.push({ change: { allowRestricted: true }, description: 'allow partly closed (restricted) segments' });
	}
	if (options.accessibleOnly && options.allowUnknownAccessibility === false) {
		candidates.push({ change: { allowUnknownAccessibility: true }, description: 'allow edges whose accessibility is unknown' });
	}
	if (options.accessibleOnly) {
		candidates.push({ change: { accessibleOnly: false }, description: 'drop the accessible-only requirement' });
	}
	if (options.allowInferredConnections === false) {
		candidates.push({ change: { allowInferredConnections: true }, description: 'allow inferred connections' });
	}
	if (options.allowElevators === false) {
		candidates.push({ change: { allowElevators: true }, description: 'allow elevators' });
	}
	if (options.requireKnownDirection) {
		candidates.push({ change: { requireKnownDirection: false }, description: 'allow edges with unknown direction' });
	}
	return candidates.filter(
		(candidate) => search(graph, origin.nodeIds, targets, { ...options, ...candidate.change }).reached
	);
}

/**
 * Finds the cheapest route between two endpoints on the routing graph (Dijkstra).
 *
 * Costs are project estimates (walking 1.2 m/s, elevator 45 s, …) or metres. Closed
 * segments are never used; restricted segments and placeholder connections only when
 * the preferences allow them. Everything uncertain about the result is listed in
 * `summary`, each step's `caveats` and `warnings`: this is not an official route.
 *
 * ```ts
 * const graph = await loadRouteGraph();
 * const route = planRoute(graph, { buildingId: '01-165' }, { buildingId: '01-152' }, { optimize: 'time' });
 * ```
 */
export function planRoute(
	graph: RouteGraph,
	origin: RouteEndpoint,
	destination: RouteEndpoint,
	preferences: PlanRouteOptions = {}
): RouteResult {
	const options: PlanRouteOptions = { optimize: 'time', diagnose: true, ...preferences };
	const from = resolveEndpoint(graph, origin, options);
	if (!from) {
		return { found: false, reason: 'origin-not-found', message: 'No usable route node matches the origin.' };
	}
	const to = resolveEndpoint(graph, destination, options);
	if (!to) {
		return {
			found: false,
			reason: 'destination-not-found',
			message: 'No usable route node matches the destination.',
			origin: from
		};
	}

	const targets = new Set(to.nodeIds);
	const result = search(graph, from.nodeIds, targets, options);
	if (!result.reached) {
		return {
			found: false,
			reason: 'no-path',
			message: 'No route connects the origin and destination under these preferences.',
			origin: from,
			destination: to,
			reachableNodeCount: result.cost.size,
			relaxations: options.diagnose === false ? undefined : relaxations(graph, from, targets, options)
		};
	}

	// Walk back from the reached node.
	const chain: { node: string; edge: RouteEdge; reverse: boolean; to: string }[] = [];
	let cursor = result.reached;
	while (result.previous.has(cursor)) {
		const prev = result.previous.get(cursor) as { node: string; edge: RouteEdge; reverse: boolean };
		chain.push({ ...prev, node: nodeOfState(prev.node), to: nodeOfState(cursor) });
		cursor = prev.node;
	}
	chain.reverse();
	const startId = nodeOfState(cursor);

	const steps: RouteStepResult[] = chain.map(({ node, edge, reverse, to: next }) => ({
		edgeId: edge.id,
		from: node,
		to: next,
		reverse,
		mode: edge.mode,
		segmentId: edge.segmentId,
		buildingId: edge.buildingId ?? graph.nodeById.get(next)?.buildingId,
		floor: graph.nodeById.get(next)?.floor,
		lengthMeters: edge.lengthMeters,
		estimatedSeconds: edge.estimatedSeconds ?? round(edge.lengthMeters / 1.2),
		connectionConfidence: edge.connectionConfidence,
		caveats: checkEdge(edge, options).reasons,
		geometry: orient(edge.geometry, reverse)
	}));

	const coordinates: Position[] = [];
	for (const step of steps) {
		const lines = step.geometry.type === 'LineString' ? [step.geometry.coordinates] : step.geometry.coordinates;
		for (const line of lines) {
			for (const point of line) {
				const last = coordinates.at(-1);
				if (!last || last[0] !== point[0] || last[1] !== point[1]) coordinates.push(point);
			}
		}
	}
	if (coordinates.length === 1) coordinates.push(coordinates[0]);
	if (!coordinates.length) {
		const node = graph.nodeById.get(startId) as RouteNode;
		coordinates.push([node.lng, node.lat], [node.lng, node.lat]);
	}

	const edgesUsed = chain.map((link) => link.edge);
	const nodeIds = [startId, ...chain.map((link) => link.to)];
	// A floor change passes through an elevator / stairs / transition node and ends on
	// another floor code than it started.
	let floorChanges = 0;
	for (let i = 1; i < nodeIds.length - 1; i += 1) {
		const node = graph.nodeById.get(nodeIds[i]);
		if (!node || !['elevator', 'stairs', 'floor-transition'].includes(node.type)) continue;
		const before = graph.nodeById.get(nodeIds[i - 1])?.floor;
		const after = graph.nodeById.get(nodeIds[i + 1])?.floor;
		if (before && after && before !== after) floorChanges += 1;
	}
	const summary: RouteSummary = {
		floorChanges,
		buildings: [...new Set(steps.map((s) => s.buildingId).filter((b): b is string => Boolean(b)))],
		inferredSteps: edgesUsed.filter((e) => e.connectionConfidence === 'inferred' && !isOutdoorEdge(e)).length,
		outdoorSteps: edgesUsed.filter(isOutdoorEdge).length,
		outdoorStairSteps: edgesUsed.filter((e) => e.mode === 'outdoor' && e.highway === 'steps').length,
		unknownConnectionSteps: edgesUsed.filter((e) => e.connectionConfidence === 'unknown').length,
		unknownAccessibilitySteps: edgesUsed.filter((e) => e.accessible === 'unknown').length,
		unknownStatusSteps: edgesUsed.filter((e) => e.status === 'unknown').length,
		sameBuildingSteps: edgesUsed.filter((e) => e.sameBuilding).length,
		schematicSteps: edgesUsed.filter((e) => e.schematicGeometry).length
	};

	const warnings: string[] = ['Times are project estimates, not official walking times.'];
	if (summary.unknownStatusSteps) warnings.push(STATUS_WARNINGS);
	if (summary.inferredSteps) {
		warnings.push(`${summary.inferredSteps} step(s) use connections inferred from the data, not stated by an official source.`);
	}
	if (summary.outdoorSteps) {
		warnings.push(
			`${summary.outdoorSteps} step(s) follow outdoor ways from OpenStreetMap, treated as open to everyone by project rule (weather, construction and traffic are not considered).`
		);
	}
	if (summary.outdoorStairSteps) warnings.push(`${summary.outdoorStairSteps} outdoor step(s) are stairs.`);
	if (summary.sameBuildingSteps) {
		warnings.push(
			`${summary.sameBuildingSteps} step(s) assume that parts of one building connect; the exact way (and any stairs or elevator) is not in the data.`
		);
	}
	if (summary.unknownConnectionSteps) {
		warnings.push(`${summary.unknownConnectionSteps} step(s) use placeholder connections that need manual review.`);
	}
	if (edgesUsed.some((e) => e.status === 'restricted')) warnings.push('The route uses partly closed (restricted) segments.');
	if (options.accessibleOnly && summary.unknownAccessibilitySteps) {
		warnings.push(`${summary.unknownAccessibilitySteps} step(s) have unknown accessibility.`);
	}
	if (edgesUsed.some((e) => e.requiresCard === 'unknown')) warnings.push('U Card / door access along the route is unknown.');
	if (edgesUsed.some((e) => e.direction === 'unknown')) warnings.push('Walking direction rules are unknown for these corridors.');

	return {
		found: true,
		origin: { ...from, nodeIds: [startId] },
		destination: { ...to, nodeIds: [nodeOfState(result.reached)] },
		nodeIds,
		steps,
		legs: buildLegs(graph, steps, startId),
		totalLengthMeters: round(steps.reduce((sum, s) => sum + s.lengthMeters, 0), 2),
		totalEstimatedSeconds: round(steps.reduce((sum, s) => sum + s.estimatedSeconds, 0)),
		cost: round(result.cost.get(result.reached) ?? 0, 2),
		summary,
		warnings,
		geometry: { type: 'LineString', coordinates }
	};
}
