// Search engine of the hybrid planner.
//
// The routing graph has an indoor part (Gopher Way lines, same-building links,
// elevators, transitions, entrance links) and an outdoor part (OpenStreetMap ways
// and the links from entrances onto them). The engine runs Dijkstra on the indoor
// part. Outdoor ways are only entered as a whole "connector": from an entrance (or an
// outdoor start point) a bounded search along outdoor ways finds the entrances (or the
// outdoor end point) within `maxOutdoorDistanceMeters` of walking. A connector cannot
// follow another connector directly, so every single outdoor walk stays within the limit.
import { checkEdge, isOutdoorEdge, type RouteGraph, type RoutePreferences, type RouteStep } from './graph.js';
import type { HybridRoutePreferences } from './hybrid-types.js';
import type { RouteEdge, RouteNode } from './types.js';

/** Outdoor walking costs this much more than indoor walking with `preferIndoor`. */
export const OUTDOOR_COST_FACTOR = 1.5;
/** Cost of stepping outside once (seconds or metres). */
export const CONNECTOR_PENALTY = 30;
export const FLOOR_CHANGE_PENALTY = 120;
export const STAIRS_PENALTY = 10;
export const CLOSED_PENALTY = 900;
export const RESTRICTED_PENALTY = 300;

export class Queue {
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

export interface EdgeEvaluation {
	usable: boolean;
	/** Extra cost for closed / restricted edges allowed by `avoidClosedSegments: false`. */
	penalty: number;
}

export interface PlanContext {
	graph: RouteGraph;
	prefs: HybridRoutePreferences;
	evaluations: Map<string, EdgeEvaluation>;
	reach: Map<string, OutdoorReach>;
}

export function createContext(graph: RouteGraph, prefs: HybridRoutePreferences): PlanContext {
	return { graph, prefs, evaluations: new Map(), reach: new Map() };
}

export function edgePreferences(prefs: HybridRoutePreferences): RoutePreferences {
	return {
		accessibleOnly: prefs.requireAccessible,
		allowUnknownAccessibility: prefs.allowUnknownAccessibility ?? false,
		allowInferredConnections: true,
		allowUnknownConnections: prefs.allowUnknownConnections ?? false,
		allowRestricted: false,
		allowStairs: !prefs.avoidStairs,
		allowElevators: !prefs.avoidElevators
	};
}

export function evaluateEdge(ctx: PlanContext, edge: RouteEdge): EdgeEvaluation {
	const cached = ctx.evaluations.get(edge.id);
	if (cached) return cached;
	const closed = edge.status === 'closed' || edge.temporarilyClosed;
	const restricted = edge.status === 'restricted';
	let target = edge;
	let penalty = 0;
	if ((closed || restricted) && !ctx.prefs.avoidClosedSegments) {
		penalty = closed ? CLOSED_PENALTY : RESTRICTED_PENALTY;
		target = { ...edge, status: 'unknown', temporarilyClosed: false };
	}
	const result = { usable: checkEdge(target, edgePreferences(ctx.prefs)).usable, penalty };
	ctx.evaluations.set(edge.id, result);
	return result;
}

export const isFloorChange = (edge: RouteEdge) =>
	edge.mode === 'elevator' || edge.mode === 'stairs' || edge.mode === 'floor-transition';

export function edgeSeconds(edge: RouteEdge): number {
	return edge.estimatedSeconds ?? edge.lengthMeters / 1.2;
}

export function edgeCost(ctx: PlanContext, edge: RouteEdge, evaluation: EdgeEvaluation): number {
	const p = ctx.prefs;
	let cost = p.preferShortestDistance && !p.preferShortestTime ? edge.lengthMeters : edgeSeconds(edge);
	if (isOutdoorEdge(edge) && p.preferIndoor) cost *= OUTDOOR_COST_FACTOR;
	// A floor change is two edges (into and out of the transition node): half each.
	if (isFloorChange(edge) && p.avoidFloorChanges) cost += FLOOR_CHANGE_PENALTY / 2;
	if (edge.mode === 'stairs' || edge.highway === 'steps') cost += STAIRS_PENALTY;
	return cost + evaluation.penalty;
}

/** One walked edge. */
export interface WalkStep {
	edge: RouteEdge;
	reverse: boolean;
	from: string;
	to: string;
	/** Part of an outdoor connector. */
	outdoor: boolean;
}

/** Bounded outdoor search from one gateway node (entrance or outdoor point). */
export interface OutdoorReach {
	meters: Map<string, number>;
	cost: Map<string, number>;
	previous: Map<string, { from: string; step: RouteStep }>;
	/** Entrances (other than the start) and outdoor targets reached. */
	ends: string[];
}

export function outdoorReach(
	ctx: PlanContext,
	start: string,
	maxMeters: number,
	outdoorTargets: Set<string>
): OutdoorReach {
	const key = `${start}|${maxMeters}|${[...outdoorTargets].join(',')}`;
	const cached = ctx.reach.get(key);
	if (cached) return cached;
	const meters = new Map([[start, 0]]);
	const cost = new Map([[start, 0]]);
	const previous: OutdoorReach['previous'] = new Map();
	const ends: string[] = [];
	const done = new Set<string>();
	const queue = new Queue();
	queue.push(start, 0);
	while (queue.size) {
		const { id } = queue.pop();
		if (done.has(id)) continue;
		done.add(id);
		const node = ctx.graph.nodeById.get(id);
		if (id !== start && (node?.type === 'entrance' || outdoorTargets.has(id))) {
			ends.push(id);
			if (node?.type === 'entrance') continue;
		}
		for (const step of ctx.graph.adjacency.get(id) ?? []) {
			if (!isOutdoorEdge(step.edge)) continue;
			const evaluation = evaluateEdge(ctx, step.edge);
			if (!evaluation.usable) continue;
			const m = (meters.get(id) as number) + step.edge.lengthMeters;
			if (m > maxMeters) continue;
			if (m < (meters.get(step.to) ?? Infinity)) {
				meters.set(step.to, m);
				cost.set(step.to, (cost.get(id) as number) + edgeCost(ctx, step.edge, evaluation));
				previous.set(step.to, { from: id, step });
				queue.push(step.to, m);
			}
		}
	}
	const result = { meters, cost, previous, ends };
	ctx.reach.set(key, result);
	return result;
}

export function outdoorPath(reach: OutdoorReach, end: string): WalkStep[] {
	const steps: WalkStep[] = [];
	let cursor = end;
	while (reach.previous.has(cursor)) {
		const { from, step } = reach.previous.get(cursor) as { from: string; step: RouteStep };
		steps.push({ edge: step.edge, reverse: step.reverse, from, to: cursor, outdoor: true });
		cursor = from;
	}
	return steps.reverse();
}

type Previous =
	| { kind: 'edge'; state: string; step: RouteStep; from: string }
	| { kind: 'connector'; state: string; from: string; reach: OutdoorReach; end: string };

export interface SearchResult {
	/** Node id reached, or null. */
	reached: string | null;
	cost: number;
	steps: WalkStep[];
	/** Nodes settled (for diagnostics). */
	settled: number;
}

// Search states are node ids with flags after a NUL:
// - `o` (outside): arrived by a connector and not yet walked indoors;
// - `i` (inside): an entrance reached from inside its building. An entrance links to
//   every floor of its building, so from there the route may only go outside: the
//   entrance never stands in for an elevator or stairs.
const SEP = '\u0000';
const nodeOf = (state: string) => {
	const i = state.indexOf(SEP);
	return i < 0 ? state : state.slice(0, i);
};
const flagsOf = (state: string) => {
	const i = state.indexOf(SEP);
	return i < 0 ? '' : state.slice(i + 1);
};
const stateOf = (id: string, inside: boolean, outside: boolean) =>
	inside || outside ? `${id}${SEP}${inside ? 'i' : ''}${outside ? 'o' : ''}` : id;

const isGateway = (node: RouteNode | undefined) => node?.type === 'entrance' || node?.type === 'outdoor';

/**
 * Cheapest route from any start to any target.
 * - `connectors: false`: indoor edges only (Gopher Way-only stage).
 * - `connectors: true`: indoor edges plus bounded outdoor connectors.
 */
export function search(
	ctx: PlanContext,
	starts: string[],
	targets: Set<string>,
	options: { connectors: boolean; maxOutdoorMeters: number; costLimit?: number }
): SearchResult {
	const { graph } = ctx;
	const outdoorTargets = new Set([...targets].filter((id) => graph.nodeById.get(id)?.type === 'outdoor'));
	const cost = new Map<string, number>();
	const previous = new Map<string, Previous>();
	const done = new Set<string>();
	const queue = new Queue();
	for (const id of starts) {
		cost.set(id, 0);
		queue.push(id, 0);
	}
	let reachedState: string | null = null;
	while (queue.size) {
		const { id: state, cost: current } = queue.pop();
		if (done.has(state)) continue;
		done.add(state);
		if (options.costLimit !== undefined && current > options.costLimit) break;
		const id = nodeOf(state);
		if (targets.has(id)) {
			reachedState = state;
			break;
		}
		const node = graph.nodeById.get(id);
		const relax = (nextState: string, next: number, prev: Previous) => {
			if (next < (cost.get(nextState) ?? Infinity)) {
				cost.set(nextState, next);
				previous.set(nextState, prev);
				queue.push(nextState, next);
			}
		};
		const flags = flagsOf(state);
		const outside = flags.includes('o');
		const inside = flags.includes('i');
		for (const step of graph.adjacency.get(id) ?? []) {
			if (isOutdoorEdge(step.edge)) continue;
			const throughEntrance = step.edge.mode === 'entrance-connection';
			if (inside && throughEntrance) continue;
			const evaluation = evaluateEdge(ctx, step.edge);
			if (!evaluation.usable) continue;
			// After a connector the route stays "just outside" until it walks a real indoor
			// edge: stepping into an entrance and out again does not reset the outdoor limit.
			const toEntrance = throughEntrance && graph.nodeById.get(step.to)?.type === 'entrance';
			const nextState = stateOf(step.to, toEntrance, outside && throughEntrance);
			relax(nextState, current + edgeCost(ctx, step.edge, evaluation), { kind: 'edge', state, step, from: id });
		}
		// A connector may start only after the route has walked indoors since the last one.
		if (options.connectors && isGateway(node) && !outside) {
			const reach = outdoorReach(ctx, id, options.maxOutdoorMeters, outdoorTargets);
			for (const end of reach.ends) {
				const next = current + (reach.cost.get(end) as number) + CONNECTOR_PENALTY;
				relax(stateOf(end, false, true), next, { kind: 'connector', state, from: id, reach, end });
			}
		}
	}
	if (!reachedState) return { reached: null, cost: Infinity, steps: [], settled: done.size };
	const steps: WalkStep[] = [];
	let cursor = reachedState;
	while (previous.has(cursor)) {
		const prev = previous.get(cursor) as Previous;
		if (prev.kind === 'edge') {
			steps.push({ edge: prev.step.edge, reverse: prev.step.reverse, from: prev.from, to: nodeOf(cursor), outdoor: false });
		} else {
			steps.push(...outdoorPath(prev.reach, prev.end).reverse());
		}
		cursor = prev.state;
	}
	return { reached: nodeOf(reachedState), cost: cost.get(reachedState) as number, steps: steps.reverse(), settled: done.size };
}

/** Plain Dijkstra along outdoor ways only (no length limit): local full outdoor route. */
export function outdoorOnlySearch(ctx: PlanContext, start: string, target: string): SearchResult {
	const reach = outdoorReach(ctx, start, Infinity, new Set([target]));
	if (!reach.meters.has(target)) return { reached: null, cost: Infinity, steps: [], settled: reach.meters.size };
	return { reached: target, cost: reach.cost.get(target) as number, steps: outdoorPath(reach, target), settled: reach.meters.size };
}
