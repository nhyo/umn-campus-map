// Outdoor routing providers: the bundled OpenStreetMap network, any REST service
// (through mappers supplied by the host app), and a fallback chain.
import type { LineString, MultiLineString } from 'geojson';
import { createContext, evaluateEdge, outdoorOnlySearch, type PlanContext } from './engine.js';
import { distanceMeters, linesOf } from './geo.js';
import { isOutdoorEdge, type RouteGraph } from './graph.js';
import {
	DEFAULT_HYBRID_ROUTE_PREFERENCES,
	type HybridRoutePreferences,
	type OutdoorRoutingProvider,
	type OutdoorRoutingRequest,
	type PlannedRouteLeg,
	type RemoteProviderOptions
} from './hybrid-types.js';
import { buildLegs, defaultBuildingNamer, LOCAL_OSM_PROVIDER, providerLeg, warning } from './legs.js';
import { callRemote } from './remote.js';
import type { RouteNode } from './types.js';

/**
 * Rejects provider results that are not usable as a walking route: no geometry, an
 * invalid length, or a single straight line presented as a long walk.
 */
export function checkProviderLeg(leg: PlannedRouteLeg, providerId: string): void {
	const points = linesOf(leg.geometry).flat();
	if (points.length < 2) throw new Error(`${providerId}: the route has no geometry`);
	if (!Number.isFinite(leg.distanceMeters) || leg.distanceMeters < 0) throw new Error(`${providerId}: invalid distance`);
	if (leg.source === 'external' && points.length === 2 && leg.distanceMeters > 40) {
		throw new Error(`${providerId}: a straight line is not a walking route`);
	}
	if (!leg.providerId) throw new Error(`${providerId}: leg without providerId`);
}

interface Snap {
	node: RouteNode;
	d: number;
}

/** Outdoor nodes within `max` metres of a point, nearest first. */
function outdoorNodesNear(graph: RouteGraph, point: { lat: number; lng: number }, max: number): Snap[] {
	const p = [point.lng, point.lat];
	const near: Snap[] = [];
	for (const node of graph.nodes) {
		if (node.type !== 'outdoor') continue;
		const d = distanceMeters([node.lng, node.lat], p);
		if (d <= max) near.push({ node, d });
	}
	return near.sort((a, b) => a.d - b.d);
}

/** Labels every outdoor node with the connected part of the usable outdoor ways it is in. */
function outdoorParts(ctx: PlanContext): Map<string, string> {
	const { graph } = ctx;
	const neighbours = new Map<string, string[]>();
	const link = (from: string, to: string) => {
		const list = neighbours.get(from);
		if (list) list.push(to);
		else neighbours.set(from, [to]);
	};
	for (const edge of graph.edges) {
		if (!isOutdoorEdge(edge) || !evaluateEdge(ctx, edge).usable) continue;
		if (graph.nodeById.get(edge.from)?.type !== 'outdoor' || graph.nodeById.get(edge.to)?.type !== 'outdoor') continue;
		link(edge.from, edge.to);
		link(edge.to, edge.from);
	}
	const parts = new Map<string, string>();
	for (const start of neighbours.keys()) {
		if (parts.has(start)) continue;
		parts.set(start, start);
		const stack = [start];
		while (stack.length) {
			for (const next of neighbours.get(stack.pop() as string) ?? []) {
				if (parts.has(next)) continue;
				parts.set(next, start);
				stack.push(next);
			}
		}
	}
	return parts;
}

/** The closest pair of outdoor nodes that are in the same connected part of the network. */
function snapToSamePart(parts: Map<string, string>, origins: Snap[], destinations: Snap[]): [Snap, Snap] | null {
	const nearestPerPart = (snaps: Snap[]) => {
		const nearest = new Map<string, Snap>();
		for (const snap of snaps) {
			const part = parts.get(snap.node.id);
			if (part && !nearest.has(part)) nearest.set(part, snap);
		}
		return nearest;
	};
	const ends = nearestPerPart(destinations);
	let best: [Snap, Snap] | null = null;
	for (const [part, a] of nearestPerPart(origins)) {
		const b = ends.get(part);
		if (b && (!best || a.d + b.d < best[0].d + best[1].d)) best = [a, b];
	}
	return best;
}

/**
 * Walking routes on the bundled OpenStreetMap network (no key, no network access).
 * Points are joined to the nearest outdoor way node within `maxSnapMeters` (default 60 m);
 * that short gap is reported, not drawn. When the nearest nodes are not connected (a
 * courtyard path, a mapped fragment), the nearest pair that is connected is used.
 */
export function createLocalOutdoorRoutingProvider(
	graph: RouteGraph,
	options: { maxSnapMeters?: number; preferences?: Partial<HybridRoutePreferences> } = {}
): OutdoorRoutingProvider {
	const max = options.maxSnapMeters ?? 60;
	const prefs = { ...DEFAULT_HYBRID_ROUTE_PREFERENCES, ...options.preferences, preferIndoor: false };
	const namer = defaultBuildingNamer(graph);
	let parts: Map<string, string> | null = null;
	return {
		id: LOCAL_OSM_PROVIDER,
		async plan(request: OutdoorRoutingRequest) {
			if (request.profile && request.profile !== 'walking') throw new Error(`${LOCAL_OSM_PROVIDER}: only walking is supported`);
			const origins = outdoorNodesNear(graph, request.origin, max);
			const destinations = outdoorNodesNear(graph, request.destination, max);
			let a = origins[0];
			let b = destinations[0];
			if (!a || !b) throw new Error(`${LOCAL_OSM_PROVIDER}: no outdoor way within ${max} m of the ${a ? 'destination' : 'origin'}`);
			const ctx = createContext(graph, prefs);
			const walk = () => (a.node.id === b.node.id ? { reached: a.node.id, steps: [] } : outdoorOnlySearch(ctx, a.node.id, b.node.id));
			let result = walk();
			if (!result.reached) {
				const pair = snapToSamePart((parts ??= outdoorParts(ctx)), origins, destinations);
				if (pair) {
					[a, b] = pair;
					result = walk();
				}
			}
			if (!result.reached) throw new Error(`${LOCAL_OSM_PROVIDER}: the outdoor network does not connect the two points`);
			const legs = buildLegs(graph, result.steps, { outdoorMode: 'outdoor-walk', namer });
			const from = { lat: request.origin.lat, lng: request.origin.lng };
			const to = { lat: request.destination.lat, lng: request.destination.lng };
			if (!legs.length) {
				return providerLeg({
					providerId: LOCAL_OSM_PROVIDER,
					source: 'local',
					geometry: { type: 'LineString', coordinates: [[a.node.lng, a.node.lat], [a.node.lng, a.node.lat]] },
					distanceMeters: 0,
					from,
					to
				});
			}
			const leg = legs[0];
			leg.from = { ...leg.from, ...from, nodeId: undefined, label: undefined };
			leg.to = { ...leg.to, ...to, nodeId: undefined, label: undefined };
			const gap = Math.round(Math.max(a.d, b.d));
			if (gap >= 1) {
				leg.warnings.push(warning({ code: 'snap-distance', severity: gap > 30 ? 'warning' : 'info', params: { distanceMeters: gap } }));
			}
			return leg;
		}
	};
}

/** What a remote outdoor routing service must be mapped to. */
export interface RemoteOutdoorRoute {
	geometry: LineString | MultiLineString;
	distanceMeters: number;
	durationSeconds?: number;
	instructions?: string[];
}

/**
 * Outdoor walks from any routing service (Google Routes, Mapbox Directions, ArcGIS,
 * GraphHopper, Valhalla, …). `requestMapper` builds the request (including any key the
 * host app holds); `responseMapper` returns the line, distance and duration. No vendor
 * SDK or key is part of this package.
 */
export function createRemoteOutdoorRoutingProvider(
	options: RemoteProviderOptions<OutdoorRoutingRequest, RemoteOutdoorRoute>
): OutdoorRoutingProvider {
	return {
		id: options.providerId,
		async plan(request) {
			const route = await callRemote(options, request);
			const leg = providerLeg({
				providerId: options.providerId,
				source: 'external',
				geometry: route.geometry,
				distanceMeters: route.distanceMeters,
				durationSeconds: route.durationSeconds,
				from: { ...request.origin },
				to: { ...request.destination },
				instructions: route.instructions
			});
			checkProviderLeg(leg, options.providerId);
			return leg;
		}
	};
}

/** Tries providers in order; the first answer wins. Errors are collected in the final error. */
export function createFallbackOutdoorRoutingProvider(providers: OutdoorRoutingProvider[]): OutdoorRoutingProvider {
	return {
		id: providers.map((p) => p.id).join('>'),
		async plan(request) {
			const errors: string[] = [];
			for (const provider of providers) {
				try {
					const leg = await provider.plan(request);
					checkProviderLeg(leg, provider.id);
					return leg;
				} catch (error) {
					errors.push(`${provider.id}: ${(error as Error).message}`);
				}
			}
			throw new Error(`no outdoor routing provider answered (${errors.join('; ')})`);
		}
	};
}
