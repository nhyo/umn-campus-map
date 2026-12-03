// Outdoor routing providers: the bundled OpenStreetMap network, any REST service
// (through mappers supplied by the host app), and a fallback chain.
import type { LineString, MultiLineString } from 'geojson';
import { createContext, outdoorOnlySearch } from './engine.js';
import { distanceMeters, linesOf } from './geo.js';
import type { RouteGraph } from './graph.js';
import {
	DEFAULT_HYBRID_ROUTE_PREFERENCES,
	type HybridRoutePreferences,
	type OutdoorRoutingProvider,
	type OutdoorRoutingRequest,
	type PlannedRouteLeg,
	type RemoteProviderOptions
} from './hybrid-types.js';
import { buildLegs, defaultBuildingNamer, LOCAL_OSM_PROVIDER, providerLeg } from './legs.js';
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

function nearestOutdoorNode(graph: RouteGraph, point: { lat: number; lng: number }, max: number) {
	let best: { node: RouteNode; d: number } | null = null;
	const p = [point.lng, point.lat];
	for (const node of graph.nodes) {
		if (node.type !== 'outdoor') continue;
		const d = distanceMeters([node.lng, node.lat], p);
		if (d <= max && (!best || d < best.d)) best = { node, d };
	}
	return best;
}

/**
 * Walking routes on the bundled OpenStreetMap network (no key, no network access).
 * Points are joined to the nearest outdoor way node within `maxSnapMeters` (default 60 m);
 * that short gap is reported, not drawn.
 */
export function createLocalOutdoorRoutingProvider(
	graph: RouteGraph,
	options: { maxSnapMeters?: number; preferences?: Partial<HybridRoutePreferences> } = {}
): OutdoorRoutingProvider {
	const max = options.maxSnapMeters ?? 60;
	const prefs = { ...DEFAULT_HYBRID_ROUTE_PREFERENCES, ...options.preferences, preferIndoor: false };
	const namer = defaultBuildingNamer(graph);
	return {
		id: LOCAL_OSM_PROVIDER,
		async plan(request: OutdoorRoutingRequest) {
			if (request.profile && request.profile !== 'walking') throw new Error(`${LOCAL_OSM_PROVIDER}: only walking is supported`);
			const a = nearestOutdoorNode(graph, request.origin, max);
			const b = nearestOutdoorNode(graph, request.destination, max);
			if (!a || !b) throw new Error(`${LOCAL_OSM_PROVIDER}: no outdoor way within ${max} m of the ${a ? 'destination' : 'origin'}`);
			const ctx = createContext(graph, prefs);
			const result = a.node.id === b.node.id ? { reached: a.node.id, steps: [] } : outdoorOnlySearch(ctx, a.node.id, b.node.id);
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
				leg.warnings.push({
					code: 'snap-distance',
					severity: gap > 30 ? 'warning' : 'info',
					message: `Up to ${gap} m between the given points and the outdoor network are not routed.`
				});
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
