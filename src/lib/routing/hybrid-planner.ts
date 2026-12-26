// Hybrid route planner: Gopher Way first, short outdoor connectors between Gopher Way
// access points next, and a full outdoor route from a provider only as a last resort.
// This is the core version: it never loads the bundled data (see bundled-planner.ts).
import { isOutdoorEdge, type RouteGraph } from './graph.js';
import {
	CONNECTOR_PENALTY,
	OUTDOOR_COST_FACTOR,
	createContext,
	evaluateEdge,
	outdoorPath,
	outdoorReach,
	search,
	type PlanContext,
	type WalkStep
} from './engine.js';
import { EndpointError, isGopherWayNode, resolveRouteEndpoint, type ResolveOptions } from './endpoints.js';
import { distanceMeters, linesOf, round } from './geo.js';
import { DEFAULT_NETWORK_NAME, networkNameOf } from './format.js';
import {
	DEFAULT_HYBRID_ROUTE_PREFERENCES,
	type HybridRouteEndpoint,
	type HybridRoutePreferences,
	type HybridRouteRequest,
	type LatLng,
	type OutdoorRoutingProvider,
	type PlannedRoute,
	type PlannedRouteLeg,
	type ResolvedRouteEndpoint,
	type RouteDirection,
	type RouteErrorParams,
	type RouteFailureReason,
	type RouteStageResult,
	type RouteStrategy,
	type RouteWarning,
	type RoutingProviders
} from './hybrid-types.js';
import {
	buildLegs,
	combineRouteLegs,
	defaultBuildingNamer,
	describeLeg,
	failedRoute,
	warning,
	strategyOf,
	widerStrategy,
	type BuildingNamer
} from './legs.js';
import { checkProviderLeg, createLocalOutdoorRoutingProvider } from './providers.js';
import { applyRouteStatuses, getRouteStatusFreshness } from './status.js';
import { formatRouteDirection } from './text.js';
import type { RouteNode, ValidationIssue, ValidationReport } from './types.js';

export interface PlanHybridRouteInput extends HybridRouteRequest {
	/** The routing graph, from `loadRouteGraph({ sources })` or `buildRouteGraph(...)`. */
	graph: RouteGraph;
	providers?: RoutingProviders;
	/** Building names for instructions; default: names in the routing data. */
	buildingName?: BuildingNamer;
	/** How far a `{ lat, lng }` endpoint may be from the network. Default 75 m. */
	maxSnapMeters?: number;
}

export function resolvePreferences(request: HybridRouteRequest): HybridRoutePreferences {
	const prefs = { ...DEFAULT_HYBRID_ROUTE_PREFERENCES, ...request.preferences };
	if (request.allowOutdoorConnector !== undefined) prefs.allowOutdoorFallback = request.allowOutdoorConnector;
	if (request.allowFullExternalFallback !== undefined) prefs.allowFullExternalFallback = request.allowFullExternalFallback;
	if (prefs.preferShortestDistance && request.preferences?.preferShortestTime === undefined) prefs.preferShortestTime = false;
	return prefs;
}

const providerList = (providers?: RoutingProviders): OutdoorRoutingProvider[] =>
	providers?.outdoorRouting === undefined
		? []
		: Array.isArray(providers.outdoorRouting)
			? providers.outdoorRouting
			: [providers.outdoorRouting];

const maxOutdoor = (prefs: HybridRoutePreferences) => prefs.maxOutdoorDistanceMeters ?? 350;

function legCost(prefs: HybridRoutePreferences, leg: PlannedRouteLeg): number {
	const base = prefs.preferShortestDistance && !prefs.preferShortestTime ? leg.distanceMeters : leg.estimatedSeconds;
	return base * (prefs.preferIndoor ? OUTDOOR_COST_FACTOR : 1) + CONNECTOR_PENALTY;
}

function relabel(leg: PlannedRouteLeg, mode: PlannedRouteLeg['mode'], namer: BuildingNamer, graph: RouteGraph) {
	leg.mode = mode;
	describeLeg(graph, leg, namer);
}

function snapWarnings(endpoint: ResolvedRouteEndpoint, which: 'origin' | 'destination'): RouteWarning[] {
	if (!endpoint.snapDistanceMeters || endpoint.snapDistanceMeters < 1) return [];
	return [
		warning({
			code: 'snap-distance',
			severity: endpoint.snapDistanceMeters > 30 ? 'warning' : 'info',
			params: { endpoint: which, distanceMeters: endpoint.snapDistanceMeters }
		})
	];
}

/** Gopher Way entrances whose link into the building is usable. */
function gopherWayEntrances(ctx: PlanContext): RouteNode[] {
	return ctx.graph.nodes.filter(
		(node) =>
			node.type === 'entrance' &&
			node.gopherWay &&
			(ctx.graph.adjacency.get(node.id) ?? []).some(
				(step) => step.edge.mode === 'entrance-connection' && evaluateEdge(ctx, step.edge).usable
			)
	);
}

/** Gateways (entrances / outdoor point) a route may step outside from at an endpoint. */
function gatewaysOf(graph: RouteGraph, endpoint: ResolvedRouteEndpoint): string[] {
	if (endpoint.outdoorNodeId) return [endpoint.outdoorNodeId];
	const entrances = endpoint.nodeIds.filter((id) => graph.nodeById.get(id)?.type === 'entrance');
	if (entrances.length) return entrances;
	if (!endpoint.buildingId) return [];
	return graph.nodes.filter((n) => n.type === 'entrance' && n.buildingId === endpoint.buildingId).map((n) => n.id);
}

export interface GopherWayAccessCandidate {
	/** Entrance node in the graph. */
	nodeId: string;
	/** The matching record in access-points.geojson, for official entrances. */
	accessPointId?: string;
	buildingId?: string;
	buildingName?: string;
	name?: string;
	lat: number;
	lng: number;
	/** Walking distance along outdoor ways from the endpoint (0 when the endpoint is this entrance). */
	walkingDistanceMeters: number;
	/** Straight distance; for reference only. */
	straightDistanceMeters: number;
	accessible: boolean | 'unknown';
}

/**
 * Gopher Way entrances near an endpoint, ranked by walking distance along outdoor ways
 * (not by the distance between building centres). Entrances whose link into the
 * Gopher Way is closed, or not accessible when `requireAccessible`, are left out.
 */
export function findNearbyGopherWayAccessPoints(
	graph: RouteGraph,
	endpoint: HybridRouteEndpoint | string,
	options: { limit?: number; maxDistanceMeters?: number; preferences?: Partial<HybridRoutePreferences> } = {}
): GopherWayAccessCandidate[] {
	const prefs = { ...DEFAULT_HYBRID_ROUTE_PREFERENCES, ...options.preferences };
	const ctx = createContext(graph, prefs);
	const resolved = resolveRouteEndpoint(graph, endpoint);
	const max = options.maxDistanceMeters ?? maxOutdoor(prefs);
	const usable = new Set(gopherWayEntrances(ctx).map((n) => n.id));
	const best = new Map<string, number>();
	for (const gateway of gatewaysOf(graph, resolved)) {
		if (usable.has(gateway)) best.set(gateway, 0);
		const reach = outdoorReach(ctx, gateway, max, new Set());
		for (const end of reach.ends) {
			if (!usable.has(end)) continue;
			const m = reach.meters.get(end) as number;
			if (m < (best.get(end) ?? Infinity)) best.set(end, m);
		}
	}
	const origin = [resolved.lng, resolved.lat];
	return [...best]
		.map(([id, walking]) => {
			const node = graph.nodeById.get(id) as RouteNode;
			return {
				nodeId: id,
				accessPointId: node.accessPointId,
				buildingId: node.buildingId,
				buildingName: node.buildingName,
				name: node.name,
				lat: node.lat,
				lng: node.lng,
				walkingDistanceMeters: round(walking, 1),
				straightDistanceMeters: round(distanceMeters(origin, [node.lng, node.lat]), 1),
				accessible: node.accessible ?? 'unknown'
			};
		})
		.filter((c) => !prefs.requireAccessible || c.accessible === true || (prefs.allowUnknownAccessibility && c.accessible === 'unknown'))
		.sort((a, b) => a.walkingDistanceMeters - b.walkingDistanceMeters)
		.slice(0, options.limit ?? 10);
}

interface PartResult {
	route: PlannedRoute;
	/** Strategy of this part (for combining waypoints). */
	strategy?: RouteStrategy;
}

function routeFromSteps(
	ctx: PlanContext,
	from: ResolvedRouteEndpoint,
	to: ResolvedRouteEndpoint,
	steps: Parameters<typeof buildLegs>[1],
	namer: BuildingNamer,
	stages: RouteStageResult[],
	warnings: RouteWarning[]
): PlannedRoute {
	const legs = buildLegs(ctx.graph, steps, { outdoorMode: 'outdoor-connector', namer });
	const strategy = strategyOf(legs);
	if (strategy === 'outdoor-only') {
		for (const leg of legs) if (leg.mode === 'outdoor-connector') relabel(leg, 'outdoor-walk', namer, ctx.graph);
	}
	return combineRouteLegs(legs, {
		origin: from,
		destination: to,
		routeStrategy: strategy,
		graph: ctx.graph,
		stages,
		warnings: [...warnings, ...snapWarnings(from, 'origin'), ...snapWarnings(to, 'destination')]
	});
}

/** Picks the position used to hand an endpoint to an outdoor provider. */
function handoverPoint(graph: RouteGraph, endpoint: ResolvedRouteEndpoint, towards: LatLng): LatLng & { nodeId?: string } {
	if (endpoint.outdoorNodeId) return { lat: endpoint.lat, lng: endpoint.lng };
	const candidates = gatewaysOf(graph, endpoint)
		.map((id) => graph.nodeById.get(id) as RouteNode)
		.concat(endpoint.nodeIds.map((id) => graph.nodeById.get(id) as RouteNode));
	const target = [towards.lng, towards.lat];
	const best = candidates.sort(
		(a, b) => distanceMeters([a.lng, a.lat], target) - distanceMeters([b.lng, b.lat], target)
	)[0];
	return best ? { lat: best.lat, lng: best.lng, nodeId: best.id } : { lat: endpoint.lat, lng: endpoint.lng };
}

async function providerStage(
	ctx: PlanContext,
	from: ResolvedRouteEndpoint,
	to: ResolvedRouteEndpoint,
	providers: OutdoorRoutingProvider[],
	request: HybridRouteRequest,
	namer: BuildingNamer,
	warnings: RouteWarning[]
): Promise<{ legs: PlannedRouteLeg[] } | null> {
	const max = maxOutdoor(ctx.prefs);
	const perSide = request.maxCandidateAccessPoints ?? 5;
	const maxPairs = request.maxCandidatePairs ?? 9;
	const entrances = gopherWayEntrances(ctx);
	type Option = { nodes: string[]; leg: PlannedRouteLeg | null; meters: number };

	async function side(endpoint: ResolvedRouteEndpoint, direction: 'origin' | 'destination'): Promise<Option[]> {
		if (endpoint.onGopherWay) return [{ nodes: endpoint.nodeIds, leg: null, meters: 0 }];
		// The local network first: providers only walk a side the local data cannot.
		const usable = new Set(entrances.map((n) => n.id));
		const local: Option[] = [];
		for (const gateway of gatewaysOf(ctx.graph, endpoint)) {
			if (usable.has(gateway)) local.push({ nodes: [gateway], leg: null, meters: 0 });
			const reach = outdoorReach(ctx, gateway, max, new Set());
			for (const end of reach.ends.filter((id) => usable.has(id))) {
				const path = outdoorPath(reach, end);
				const steps: WalkStep[] =
					direction === 'origin'
						? path
						: path.reverse().map((s) => ({ ...s, from: s.to, to: s.from, reverse: !s.reverse }));
				const [leg] = buildLegs(ctx.graph, steps, { outdoorMode: 'outdoor-connector', namer });
				local.push({ nodes: [end], leg, meters: reach.meters.get(end) as number });
			}
		}
		if (local.length) return local;
		const points = endpoint.outdoorNodeId
			? [{ lat: endpoint.lat, lng: endpoint.lng }]
			: gatewaysOf(ctx.graph, endpoint)
					.slice(0, 3)
					.map((id) => ctx.graph.nodeById.get(id) as RouteNode);
		if (!points.length) return [];
		// Straight distance only ranks the candidates; the provider's walk decides.
		const candidates = entrances
			.map((entrance) => {
				const ranked = points
					.map((p) => ({ p, d: distanceMeters([p.lng, p.lat], [entrance.lng, entrance.lat]) }))
					.sort((a, b) => a.d - b.d)[0];
				return { entrance, point: ranked.p, d: ranked.d };
			})
			.filter((c) => c.d <= max)
			.sort((a, b) => a.d - b.d)
			.slice(0, perSide);
		const options: Option[] = [];
		for (const candidate of candidates) {
			const a = { lat: candidate.point.lat, lng: candidate.point.lng };
			const b = { lat: candidate.entrance.lat, lng: candidate.entrance.lng };
			for (const provider of providers) {
				try {
					const leg = await provider.plan({
						origin: direction === 'origin' ? a : b,
						destination: direction === 'origin' ? b : a,
						profile: 'walking'
					});
					checkProviderLeg(leg, provider.id);
					if (leg.distanceMeters > max) break;
					const entranceEnd = {
						nodeId: candidate.entrance.id,
						buildingId: candidate.entrance.buildingId,
						lat: candidate.entrance.lat,
						lng: candidate.entrance.lng,
						label: `${candidate.entrance.name ?? 'Entrance'}, ${namer(candidate.entrance.buildingId ?? '') ?? candidate.entrance.buildingId}`
					};
					if (direction === 'origin') leg.to = entranceEnd;
					else leg.from = entranceEnd;
					relabel(leg, 'outdoor-connector', namer, ctx.graph);
					options.push({ nodes: [candidate.entrance.id], leg, meters: leg.distanceMeters });
					break;
				} catch (error) {
					warnings.push(
						warning({ code: 'provider-error', severity: 'warning', providerId: provider.id, params: { detail: (error as Error).message } })
					);
				}
			}
		}
		return options;
	}

	if (from.onGopherWay && to.onGopherWay) return null;
	const origins = await side(from, 'origin');
	const destinations = await side(to, 'destination');
	const pairs = origins
		.flatMap((o) => destinations.map((d) => ({ o, d, meters: o.meters + d.meters })))
		.sort((x, y) => x.meters - y.meters)
		.slice(0, maxPairs);
	let best: { cost: number; legs: PlannedRouteLeg[] } | null = null;
	for (const { o, d } of pairs) {
		const result = search(ctx, o.nodes, new Set(d.nodes), { connectors: false, maxOutdoorMeters: max });
		if (!result.reached) continue;
		const cost = result.cost + (o.leg ? legCost(ctx.prefs, o.leg) : 0) + (d.leg ? legCost(ctx.prefs, d.leg) : 0);
		if (best && cost >= best.cost) continue;
		const inner = buildLegs(ctx.graph, result.steps, { outdoorMode: 'outdoor-connector', namer });
		best = { cost, legs: [...(o.leg ? [o.leg] : []), ...inner, ...(d.leg ? [d.leg] : [])] };
	}
	return best;
}

/** Why no hybrid route exists, plus which relaxation would help. */
function explain(ctx: PlanContext, from: ResolvedRouteEndpoint, to: ResolvedRouteEndpoint): RouteFailureReason[] {
	const reasons: RouteFailureReason[] = [];
	const max = maxOutdoor(ctx.prefs);
	const reachable = (endpoint: ResolvedRouteEndpoint) =>
		endpoint.onGopherWay ||
		gatewaysOf(ctx.graph, endpoint).some((gateway) => {
			const usable = new Set(gopherWayEntrances(ctx).map((n) => n.id));
			return usable.has(gateway) || outdoorReach(ctx, gateway, max, new Set()).ends.some((id) => usable.has(id));
		});
	if (ctx.prefs.allowOutdoorFallback) {
		const networkName = networkNameOf(ctx.graph);
		for (const [endpoint, point] of [['origin', from], ['destination', to]] as const) {
			if (!reachable(point)) reasons.push({ kind: 'no-entrance-in-reach', endpoint, networkName, maxOutdoorMeters: max });
		}
	} else {
		reasons.push({ kind: 'connectors-not-allowed' });
	}
	if (!ctx.prefs.allowFullExternalFallback) reasons.push({ kind: 'full-fallback-not-allowed' });
	type Relaxed = Extract<RouteFailureReason, { kind: 'route-if-relaxed' }>;
	const relaxations: [Partial<HybridRoutePreferences>, Relaxed][] = [];
	const relax = (change: Partial<HybridRoutePreferences>, relaxation: Relaxed['relaxation'], extra: Partial<Relaxed> = {}) =>
		relaxations.push([change, { kind: 'route-if-relaxed', relaxation, ...extra }]);
	if (ctx.prefs.requireAccessible && !ctx.prefs.allowUnknownAccessibility) {
		relax({ allowUnknownAccessibility: true }, 'allow-unknown-accessibility');
	}
	if (ctx.prefs.requireAccessible) relax({ requireAccessible: false }, 'drop-accessibility');
	if (ctx.prefs.avoidClosedSegments) relax({ avoidClosedSegments: false }, 'allow-closed');
	if (!ctx.prefs.allowUnknownConnections) relax({ allowUnknownConnections: true }, 'allow-placeholder-connections');
	if (ctx.prefs.avoidStairs) relax({ avoidStairs: false }, 'allow-stairs');
	if (ctx.prefs.avoidElevators) relax({ avoidElevators: false }, 'allow-elevators');
	if (ctx.prefs.allowOutdoorFallback) relax({ maxOutdoorDistanceMeters: max * 2 }, 'longer-outdoor-walks', { maxOutdoorMeters: max * 2 });
	else relax({ allowOutdoorFallback: true }, 'allow-outdoor-connectors');
	for (const [change, reason] of relaxations) {
		const relaxed = createContext(ctx.graph, { ...ctx.prefs, ...change });
		const starts = [...from.nodeIds, ...(from.outdoorNodeId ? [from.outdoorNodeId] : [])];
		const targets = new Set([...to.nodeIds, ...(to.outdoorNodeId ? [to.outdoorNodeId] : [])]);
		const result = search(relaxed, starts, targets, {
			connectors: relaxed.prefs.allowOutdoorFallback,
			maxOutdoorMeters: maxOutdoor(relaxed.prefs)
		});
		if (result.reached) reasons.push(reason);
	}
	return reasons;
}

async function planPart(
	ctx: PlanContext,
	from: ResolvedRouteEndpoint,
	to: ResolvedRouteEndpoint,
	request: HybridRouteRequest,
	providers: RoutingProviders | undefined,
	namer: BuildingNamer,
	baseWarnings: RouteWarning[]
): Promise<PartResult> {
	const prefs = ctx.prefs;
	const max = maxOutdoor(prefs);
	const stages: RouteStageResult[] = [];
	const warnings = [...baseWarnings];

	// Stage 1: Gopher Way only.
	if (!prefs.preferGopherWay) {
		stages.push({ stage: 'gopher-way-only', outcome: 'skipped', note: 'preferGopherWay is false' });
	} else if (!from.nodeIds.length || !to.nodeIds.length) {
		stages.push({ stage: 'gopher-way-only', outcome: 'skipped', note: 'an endpoint is an outdoor point' });
	} else {
		const result = search(ctx, from.nodeIds, new Set(to.nodeIds), { connectors: false, maxOutdoorMeters: max });
		if (result.reached) {
			stages.push({ stage: 'gopher-way-only', outcome: 'found' });
			const route = routeFromSteps(ctx, from, to, result.steps, namer, stages, warnings);
			return { route, strategy: route.routeStrategy as RouteStrategy };
		}
		stages.push({ stage: 'gopher-way-only', outcome: 'no-path', note: `the ${networkNameOf(ctx.graph)} alone does not connect the endpoints` });
	}

	// Stage 2: Gopher Way with short outdoor connectors on the local network.
	if (prefs.allowOutdoorFallback) {
		const starts = [...from.nodeIds, ...(from.outdoorNodeId ? [from.outdoorNodeId] : [])];
		const targets = new Set([...to.nodeIds, ...(to.outdoorNodeId ? [to.outdoorNodeId] : [])]);
		const result = search(ctx, starts, targets, { connectors: true, maxOutdoorMeters: max });
		if (result.reached) {
			stages.push({ stage: 'hybrid-local', outcome: 'found' });
			const route = routeFromSteps(ctx, from, to, result.steps, namer, stages, warnings);
			return { route, strategy: route.routeStrategy as RouteStrategy };
		}
		stages.push({ stage: 'hybrid-local', outcome: 'no-path', note: `no route with outdoor walks of at most ${max} m` });

		// Stage 3: outdoor providers bridge the endpoint sides.
		const list = providerList(providers);
		if (list.length) {
			const bridged = await providerStage(ctx, from, to, list, request, namer, warnings);
			if (bridged) {
				stages.push({ stage: 'hybrid-provider', outcome: 'found' });
				const route = combineRouteLegs(bridged.legs, {
					origin: from,
					destination: to,
					graph: ctx.graph,
					stages,
					warnings: [...warnings, ...snapWarnings(from, 'origin'), ...snapWarnings(to, 'destination')]
				});
				return { route, strategy: route.routeStrategy as RouteStrategy };
			}
			stages.push({ stage: 'hybrid-provider', outcome: 'no-path', note: 'no provider walk joined a connected pair of access points' });
		} else {
			stages.push({ stage: 'hybrid-provider', outcome: 'skipped', note: 'no outdoor routing provider configured' });
		}
	} else {
		stages.push({ stage: 'hybrid-local', outcome: 'skipped', note: 'allowOutdoorFallback is false' });
	}

	// Stage 4: the whole route from an outdoor provider, only when allowed.
	if (prefs.allowFullExternalFallback) {
		// The local network keeps to the preferences, such as step-free only.
		const chain = [...providerList(providers), createLocalOutdoorRoutingProvider(ctx.graph, { preferences: prefs })];
		const destinationPoint = handoverPoint(ctx.graph, to, { lat: from.lat, lng: from.lng });
		const originPoint = handoverPoint(ctx.graph, from, destinationPoint);
		for (const provider of chain) {
			try {
				const leg = await provider.plan({ origin: originPoint, destination: destinationPoint, profile: 'walking' });
				checkProviderLeg(leg, provider.id);
				leg.from = { ...leg.from, nodeId: originPoint.nodeId, buildingId: from.buildingId, label: from.label };
				leg.to = { ...leg.to, nodeId: destinationPoint.nodeId, buildingId: to.buildingId, label: to.label };
				relabel(leg, 'outdoor-walk', namer, ctx.graph);
				stages.push({ stage: 'full-external-fallback', outcome: 'found', note: provider.id });
				const route = combineRouteLegs([leg], {
					origin: from,
					destination: to,
					routeStrategy: 'full-external-fallback',
					graph: ctx.graph,
					stages,
					warnings: [
						...warnings,
						warning({
							code: 'no-gopher-way',
							severity: 'warning',
							providerId: provider.id,
							params: { networkName: networkNameOf(ctx.graph) }
						})
					]
				});
				return { route, strategy: 'full-external-fallback' };
			} catch (error) {
				warnings.push(
					warning({ code: 'provider-error', severity: 'warning', providerId: provider.id, params: { detail: (error as Error).message } })
				);
			}
		}
		stages.push({ stage: 'full-external-fallback', outcome: 'error', note: 'every provider failed' });
		return {
			route: failedRoute('provider-error', {
				origin: from,
				destination: to,
				code: 'provider-error',
				params: { networkName: networkNameOf(ctx.graph) },
				reasonDetails: explain(ctx, from, to),
				stages,
				warnings
			})
		};
	}
	stages.push({ stage: 'full-external-fallback', outcome: 'skipped', note: 'allowFullExternalFallback is false' });

	return {
		route: failedRoute('no-route', {
			origin: from,
			destination: to,
			code: 'no-route',
			params: { variant: 'general' },
			reasonDetails: explain(ctx, from, to),
			stages,
			warnings
		})
	};
}

/**
 * Plans a route that uses the Gopher Way as much as it can:
 * 1. Gopher Way only (`gopher-way-only`);
 * 2. Gopher Way with short outdoor walks between access points, on the bundled
 *    OpenStreetMap network (`gopher-way-with-outdoor-connector`, or `outdoor-only`
 *    when a short walk alone is enough);
 * 3. the same, with outdoor providers walking the origin / destination side;
 * 4. only with `allowFullExternalFallback`: the whole route from an outdoor provider
 *    (`full-external-fallback`).
 * Each outdoor walk is at most `maxOutdoorDistanceMeters`. Without a route the result
 * has `status: 'no-route'` and `reasons`.
 */
export async function planHybridRoute(input: PlanHybridRouteInput): Promise<PlannedRoute> {
	if (!input?.graph) {
		throw new TypeError(
			'planHybridRoute from umn-campus-map/routing/core needs input.graph; build one with loadRouteGraph({ sources }) or buildRouteGraph(...), or import from umn-campus-map/routing to use the bundled UMN data.'
		);
	}
	let graph = input.graph;
	const warnings: RouteWarning[] = [];
	if (input.providers?.routeStatus) {
		try {
			graph = applyRouteStatuses(graph, await input.providers.routeStatus.getStatuses());
		} catch (error) {
			const freshness = getRouteStatusFreshness(graph);
			warnings.push(
				warning({
					code: 'stale-status',
					severity: 'warning',
					providerId: input.providers.routeStatus.id,
					params: { reason: 'live-unavailable', detail: (error as Error).message, updatedAt: freshness.updatedAt ?? undefined }
				})
			);
		}
	}
	const freshness = getRouteStatusFreshness(graph);
	if (freshness.stale) {
		warnings.push(
			warning({ code: 'stale-status', severity: 'info', params: { reason: 'snapshot-old', updatedAt: freshness.updatedAt ?? undefined } })
		);
	}
	const prefs = resolvePreferences(input);
	const ctx = createContext(graph, prefs);
	const namer = defaultBuildingNamer(graph, input.buildingName);
	const resolveOptions: ResolveOptions = { maxSnapMeters: input.maxSnapMeters };
	const stops = [input.origin, ...(input.waypoints ?? []), input.destination];
	const resolved: ResolvedRouteEndpoint[] = [];
	for (const [i, stop] of stops.entries()) {
		try {
			resolved.push(resolveRouteEndpoint(graph, stop, resolveOptions));
		} catch (error) {
			const where: RouteErrorParams =
				i === 0 ? { endpoint: 'origin' } : i === stops.length - 1 ? { endpoint: 'destination' } : { endpoint: 'waypoint', waypointIndex: i };
			const known = error instanceof EndpointError;
			return failedRoute('invalid-input', {
				origin: typeof input.origin === 'string' ? { nodeId: input.origin } : input.origin,
				destination: typeof input.destination === 'string' ? { nodeId: input.destination } : input.destination,
				code: known ? error.code : 'invalid-endpoint',
				params: { ...(known ? error.params : { detail: (error as Error).message }), ...where }
			});
		}
	}

	const parts: PlannedRoute[] = [];
	let strategy: RouteStrategy = 'gopher-way-only';
	for (let i = 0; i + 1 < resolved.length; i += 1) {
		const part = await planPart(ctx, resolved[i], resolved[i + 1], input, input.providers, namer, warnings);
		if (part.route.status !== 'success') return { ...part.route, origin: resolved[0], destination: resolved.at(-1) as ResolvedRouteEndpoint };
		parts.push(part.route);
		strategy = widerStrategy(strategy, part.strategy ?? 'gopher-way-only');
	}
	if (parts.length === 1) return parts[0];
	return combineRouteLegs(
		parts.flatMap((p) => p.legs),
		{
			origin: resolved[0],
			destination: resolved.at(-1) as ResolvedRouteEndpoint,
			routeStrategy: strategy,
			graph,
			stages: parts.flatMap((p) => p.stages),
			warnings: parts.flatMap((p) => p.warnings)
		}
	);
}

/**
 * Gopher Way only: no outdoor walking, no providers. Returns `no-route` when the
 * Gopher Way alone does not connect the endpoints.
 */
export function planGopherWayRoute(
	graph: RouteGraph,
	origin: HybridRouteEndpoint | string,
	destination: HybridRouteEndpoint | string,
	preferences: Partial<HybridRoutePreferences> = {},
	options: { buildingName?: BuildingNamer } = {}
): PlannedRoute {
	const prefs = { ...DEFAULT_HYBRID_ROUTE_PREFERENCES, ...preferences, allowOutdoorFallback: false, allowFullExternalFallback: false };
	const ctx = createContext(graph, prefs);
	const namer = defaultBuildingNamer(graph, options.buildingName);
	let from: ResolvedRouteEndpoint;
	let to: ResolvedRouteEndpoint;
	try {
		from = resolveRouteEndpoint(graph, origin);
		to = resolveRouteEndpoint(graph, destination);
	} catch (error) {
		return failedRoute('invalid-input', {
			origin: typeof origin === 'string' ? { nodeId: origin } : origin,
			destination: typeof destination === 'string' ? { nodeId: destination } : destination,
			code: error instanceof EndpointError ? error.code : 'invalid-endpoint',
			params: error instanceof EndpointError ? error.params : { detail: (error as Error).message }
		});
	}
	const stages: RouteStageResult[] = [];
	const result = search(ctx, from.nodeIds, new Set(to.nodeIds), { connectors: false, maxOutdoorMeters: 0 });
	if (result.reached) {
		stages.push({ stage: 'gopher-way-only', outcome: 'found' });
		return routeFromSteps(ctx, from, to, result.steps, namer, stages, []);
	}
	stages.push({ stage: 'gopher-way-only', outcome: 'no-path' });
	return failedRoute('no-route', {
		origin: from,
		destination: to,
		code: 'no-route',
		params: { variant: 'network-only', networkName: networkNameOf(graph) },
		stages
	});
}

/** All instructions of a route, in order. `networkName`: see `networkNameOf(graph)`. */
export function getRouteInstructions(route: PlannedRoute, networkName = DEFAULT_NETWORK_NAME): string[] {
	if (route.status !== 'success') return [route.error?.message ?? 'No route.'];
	const lines = route.legs.flatMap((leg) => leg.instructions);
	if (route.routeStrategy === 'full-external-fallback') {
		lines.unshift(formatRouteDirection({ kind: 'not-using-network', networkName }));
	}
	return lines;
}

/**
 * All steps of a route as data, in the order of `getRouteInstructions` (empty when no
 * route was found: see `reasonDetails` and `error.params`). A leg without `directions`
 * (made by your own provider) gives its instructions as `provider-text`.
 */
export function getRouteDirections(route: PlannedRoute, networkName = DEFAULT_NETWORK_NAME): RouteDirection[] {
	if (route.status !== 'success') return [];
	const steps = route.legs.flatMap(
		(leg): RouteDirection[] =>
			leg.directions ?? leg.instructions.map((text) => ({ kind: 'provider-text', text, providerId: leg.providerId }))
	);
	if (route.routeStrategy === 'full-external-fallback') steps.unshift({ kind: 'not-using-network', networkName });
	return steps;
}

interface FallbackRoutePlannerBase {
	providers?: RoutingProviders;
	/** Defaults merged under each request's preferences. */
	preferences?: Partial<HybridRoutePreferences>;
	buildingName?: BuildingNamer;
}

/** Give the graph itself, or a function that loads it (called once, on first use). */
export type FallbackRoutePlannerOptions = FallbackRoutePlannerBase &
	(
		| { graph: RouteGraph; loadGraph?: () => Promise<RouteGraph> }
		| { graph?: undefined; loadGraph: () => Promise<RouteGraph> }
	);

/**
 * A planner with its providers set up once. Providers are tried in order (remote
 * first, for example) and the bundled local network is always there underneath, so a
 * failing remote provider falls back to local data.
 */
export function createFallbackRoutePlanner(options: FallbackRoutePlannerOptions) {
	if (!options?.graph && typeof options?.loadGraph !== 'function') {
		throw new TypeError(
			'createFallbackRoutePlanner from umn-campus-map/routing/core needs options.graph or options.loadGraph; import from umn-campus-map/routing to use the bundled UMN data.'
		);
	}
	const { loadGraph } = options;
	let graph: Promise<RouteGraph> | null = options.graph ? Promise.resolve(options.graph) : null;
	const getGraph = () => (graph ??= loadGraph!());
	return {
		graph: getGraph,
		async plan(request: HybridRouteRequest & { providers?: RoutingProviders }): Promise<PlannedRoute> {
			return planHybridRoute({
				...request,
				graph: await getGraph(),
				providers: request.providers ?? options.providers,
				buildingName: options.buildingName,
				preferences: { ...options.preferences, ...request.preferences }
			});
		}
	};
}

/**
 * Checks a planned route against the graph: every edge exists, closed edges are not
 * presented as open, outdoor legs come from mapped ways or a named provider (never a
 * made-up straight line), and outdoor connectors respect the length limit.
 */
export function validatePlannedRoute(
	graph: RouteGraph,
	route: PlannedRoute,
	options: { maxOutdoorDistanceMeters?: number } = {}
): ValidationReport {
	const errors: ValidationIssue[] = [];
	const checked: Record<string, number> = {};
	const count = (check: string) => (checked[check] = (checked[check] ?? 0) + 1);
	const error = (check: string, message: string, id?: string) => errors.push({ check, message, id });
	for (const id of route.edgeIds) {
		count('edge-references');
		if (!graph.edgeById.has(id)) error('edge-references', 'edge not in the graph', id);
	}
	route.legs.forEach((leg, i) => {
		const legId = `leg ${i}`;
		count('legs');
		if (!leg.providerId) error('legs', 'leg has no providerId', legId);
		for (const id of leg.edgeIds) {
			const edge = graph.edgeById.get(id);
			if (!edge) continue;
			const closed = edge.status === 'closed' || edge.temporarilyClosed;
			const segment = leg.segments.find((s) => s.edgeId === id);
			if (closed && segment && segment.status !== 'closed') error('status', 'closed edge shown with another status', id);
			if (edge.accessible === 'unknown' && leg.warnings.every((w) => w.code !== 'unknown-accessibility')) {
				error('accessibility', 'edge with unknown accessibility not flagged', id);
			}
		}
		const outdoor = leg.mode === 'outdoor-connector' || leg.mode === 'outdoor-walk';
		if (outdoor) {
			if (leg.source === 'local' && !leg.edgeIds.length) error('outdoor', 'local outdoor leg without mapped ways', legId);
			if (leg.source === 'local' && leg.edgeIds.some((id) => !isOutdoorEdge(graph.edgeById.get(id) ?? ({} as never)))) {
				error('outdoor', 'outdoor leg uses indoor edges', legId);
			}
			if (leg.source === 'external' && leg.warnings.every((w) => w.code !== 'external-provider')) {
				error('outdoor', 'external leg not marked as such', legId);
			}
			const points = linesOf(leg.geometry).flat();
			if (points.length === 2 && leg.distanceMeters > 40 && leg.source === 'external') {
				error('outdoor', 'external outdoor leg is a single straight line', legId);
			}
			if (
				leg.mode === 'outdoor-connector' &&
				options.maxOutdoorDistanceMeters !== undefined &&
				leg.distanceMeters > options.maxOutdoorDistanceMeters + 0.5
			) {
				error('outdoor', `connector of ${leg.distanceMeters} m exceeds ${options.maxOutdoorDistanceMeters} m`, legId);
			}
		}
		for (const id of leg.edgeIds) {
			const edge = graph.edgeById.get(id);
			if (edge && !isOutdoorEdge(edge) && outdoor) error('outdoor', 'indoor edge in an outdoor leg', id);
			if (edge && isOutdoorEdge(edge) && !outdoor) error('outdoor', 'outdoor edge in an indoor leg', id);
		}
	});
	count('strategy');
	if (route.status === 'success') {
		const outdoorLegs = route.legs.filter((l) => l.mode === 'outdoor-connector' || l.mode === 'outdoor-walk').length;
		if (route.routeStrategy === 'gopher-way-only' && outdoorLegs) error('strategy', 'gopher-way-only route has outdoor legs');
		if (route.routeStrategy === 'full-external-fallback' && !route.warnings.some((w) => w.code === 'no-gopher-way')) {
			error('strategy', 'full external fallback not flagged');
		}
		const nodesKnown = route.legs.every((l) => [l.from.nodeId, l.to.nodeId].every((id) => !id || graph.nodeById.has(id)));
		if (!nodesKnown) error('node-references', 'leg endpoint node not in the graph');
	}
	return { ok: errors.length === 0, errors, warnings: [], checked };
}
