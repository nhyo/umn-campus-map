// Turns walked steps into legs, and legs into a PlannedRoute.
import type { LineString, MultiLineString, Position } from 'geojson';
import { distanceMeters, joinGeometries, lineLengthMeters, linesOf, reverseGeometry, round } from './geo.js';
import type { RouteGraph } from './graph.js';
import { isOutdoorEdge } from './graph.js';
import { networkNameOf } from './format.js';
import type { WalkStep } from './engine.js';
import type {
	HybridRouteEndpoint,
	LegEndpoint,
	PlannedLegMode,
	PlannedRoute,
	PlannedRouteLeg,
	PlannedRouteSummary,
	ResolvedRouteEndpoint,
	RouteStageResult,
	RouteStrategy,
	RouteTransition,
	RouteWarning
} from './hybrid-types.js';
import type { RouteEdge, RouteNode, RouteStatusValue } from './types.js';

export const LOCAL_GOPHER_WAY_PROVIDER = 'local-gopher-way';
export const LOCAL_OSM_PROVIDER = 'local-osm';

export type BuildingNamer = (buildingId: string) => string | undefined;

export function defaultBuildingNamer(graph: RouteGraph | undefined, custom?: BuildingNamer): BuildingNamer {
	const names = new Map((graph?.buildings ?? []).map((b) => [b.id, b.name]));
	return (id) => custom?.(id) ?? names.get(id) ?? (id.startsWith('name:') ? id.slice(5) : undefined);
}

const STATUS_RANK: Record<RouteStatusValue, number> = { open: 0, unknown: 1, restricted: 2, closed: 3 };
export const worstStatus = (values: RouteStatusValue[]): RouteStatusValue =>
	values.reduce<RouteStatusValue>((worst, v) => (STATUS_RANK[v] > STATUS_RANK[worst] ? v : worst), 'open');

function stepMode(edge: RouteEdge, outdoorMode: PlannedLegMode): PlannedLegMode {
	if (isOutdoorEdge(edge)) return outdoorMode;
	switch (edge.mode) {
		case 'hallway':
			return 'indoor-hallway';
		case 'entrance-connection':
			return 'entrance';
		case 'elevator':
			return 'elevator';
		case 'stairs':
			return 'stairs';
		case 'floor-transition':
			return 'floor-transition';
		default:
			return 'gopher-way';
	}
}

function endpointOf(graph: RouteGraph, nodeId: string, namer: BuildingNamer): LegEndpoint {
	const node = graph.nodeById.get(nodeId) as RouteNode;
	const label =
		node.type === 'entrance'
			? `${node.name ?? 'Entrance'}${node.buildingId ? `, ${namer(node.buildingId) ?? node.buildingId}` : ''}`
			: node.buildingId
				? namer(node.buildingId) ?? node.buildingId
				: undefined;
	return {
		nodeId,
		buildingId: node.buildingId,
		floor: node.floor,
		lat: node.lat,
		lng: node.lng,
		label
	};
}

const floorText = (floor?: string) => (floor ? `floor ${floor}` : 'an unknown floor');
const meters = (m: number) => `${Math.round(m)} m`;

/** Plain-language instructions for one leg. */
export function legInstructions(graph: RouteGraph | undefined, leg: PlannedRouteLeg, namer: BuildingNamer): string[] {
	const building = leg.buildingId ? namer(leg.buildingId) ?? leg.buildingId : 'the building';
	const network = networkNameOf(graph);
	switch (leg.mode) {
		case 'gopher-way':
			return [`Follow the ${network} through ${building} (${floorText(leg.toFloor)}) for ${meters(leg.distanceMeters)}.`];
		case 'indoor-hallway':
			return [
				`Walk about ${meters(leg.distanceMeters)} inside ${building} (${floorText(leg.toFloor)}); the exact way is not in the data.`
			];
		case 'elevator':
			return [`Take the elevator in ${building} from ${floorText(leg.fromFloor)} to ${floorText(leg.toFloor)}.`];
		case 'stairs':
			return [`Take the stairs in ${building} from ${floorText(leg.fromFloor)} to ${floorText(leg.toFloor)}.`];
		case 'floor-transition': {
			const via = leg.edgeIds
				.map((id) => graph?.edgeById.get(id)?.transition?.viaNodeId)
				.map((id) => (id ? graph?.nodeById.get(id) : undefined))
				.find(Boolean);
			if (via?.transitionKind === 'floor-name-change') {
				return [`Continue on the same level; the floor name changes from ${leg.fromFloor ?? '?'} to ${leg.toFloor ?? '?'}.`];
			}
			if (via?.transitionKind === 'same-building') {
				return [
					`Go from ${floorText(leg.fromFloor)} to ${floorText(leg.toFloor)} in ${building}; whether by stairs or elevator is not in the data.`
				];
			}
			return [`The floor changes from ${leg.fromFloor ?? '?'} to ${leg.toFloor ?? '?'} here (connection not verified).`];
		}
		case 'entrance': {
			const entranceNode = [leg.from.nodeId, leg.to.nodeId]
				.map((id) => (id ? graph?.nodeById.get(id) : undefined))
				.find((n) => n?.type === 'entrance');
			const name = entranceNode?.name ?? 'the entrance';
			return leg.from.nodeId === entranceNode?.id
				? [`Enter ${building} at ${name} and go to the ${network} (${floorText(leg.toFloor)}).`]
				: [`Leave the ${network} and exit ${building} at ${name}.`];
		}
		case 'outdoor-connector':
		case 'outdoor-walk': {
			const target = leg.to.label ? ` to ${leg.to.label}` : '';
			const by = leg.source === 'external' ? ` (route from ${leg.providerId})` : '';
			return [`Walk ${meters(leg.distanceMeters)} outside${target}${by}.`];
		}
	}
}

/** Warnings about the edges of one leg. */
function legWarnings(edges: RouteEdge[], mode: PlannedLegMode): RouteWarning[] {
	const warnings: RouteWarning[] = [];
	const add = (code: RouteWarning['code'], severity: RouteWarning['severity'], message: string, list: RouteEdge[]) => {
		if (list.length) warnings.push({ code, severity, message, edgeIds: list.map((e) => e.id) });
	};
	const indoor = edges.filter((e) => !isOutdoorEdge(e));
	add('closed', 'error', 'Uses officially closed segments.', edges.filter((e) => e.status === 'closed' || e.temporarilyClosed));
	add('restricted', 'warning', 'Uses partly closed (restricted) segments.', edges.filter((e) => e.status === 'restricted'));
	add('status-unknown', 'info', 'Open / closed status is unknown.', indoor.filter((e) => e.status === 'unknown'));
	add(
		'assumed-open',
		'info',
		'Assumed open in both directions (project rule; no live status is used).',
		indoor.filter((e) => e.status === 'open' && e.statusSource?.startsWith('project rule'))
	);
	add(
		'inferred-connections',
		'info',
		'Connections inferred from the data, not stated by an official source.',
		indoor.filter((e) => e.connectionConfidence === 'inferred')
	);
	add('unknown-connections', 'warning', 'Placeholder connections that need manual review.', edges.filter((e) => e.connectionConfidence === 'unknown'));
	add('unknown-accessibility', 'info', 'Accessibility is unknown.', edges.filter((e) => e.accessible === 'unknown'));
	add(
		'same-building-assumption',
		'info',
		'Assumes the parts of one building connect; the exact way (and any stairs or elevator) is not in the data.',
		edges.filter((e) => e.sameBuilding && e.mode !== 'entrance-connection')
	);
	add('schematic-geometry', 'info', 'Drawn as a straight line between two points, not a mapped path.', edges.filter((e) => e.schematicGeometry));
	add('card-access-unknown', 'info', 'U Card / door access is unknown.', edges.filter((e) => e.requiresCard === 'unknown'));
	add('direction-unknown', 'info', 'Walking direction rules are unknown.', edges.filter((e) => e.direction === 'unknown'));
	add('outdoor-stairs', 'info', 'Outdoor steps.', edges.filter((e) => e.highway === 'steps'));
	if (mode === 'outdoor-connector' || mode === 'outdoor-walk') {
		add(
			'outdoor-rule',
			'info',
			'Outdoor ways from OpenStreetMap, open to everyone by project rule (weather, construction and traffic are not considered).',
			edges.filter((e) => e.mode === 'outdoor')
		);
	}
	return warnings;
}

/** Groups walked steps into legs. */
export function buildLegs(
	graph: RouteGraph,
	steps: WalkStep[],
	options: { outdoorMode: PlannedLegMode; namer: BuildingNamer }
): PlannedRouteLeg[] {
	const groups: { mode: PlannedLegMode; buildingId?: string; floor?: string; steps: WalkStep[] }[] = [];
	for (const step of steps) {
		const mode = stepMode(step.edge, options.outdoorMode);
		const toNode = graph.nodeById.get(step.to);
		const buildingId = step.edge.buildingId ?? toNode?.buildingId;
		const last = groups.at(-1);
		const sameLeg =
			last &&
			last.mode === mode &&
			// Outdoor connectors stay separate legs (each is checked against the limit).
			!(step.outdoor && last.steps.at(-1)?.to !== step.from) &&
			(mode !== 'gopher-way' && mode !== 'indoor-hallway'
				? true
				: step.edge.mode === 'building-connection' || (last.buildingId === buildingId && last.floor === toNode?.floor));
		if (last && sameLeg) {
			last.steps.push(step);
		} else {
			groups.push({ mode, buildingId, floor: toNode?.floor, steps: [step] });
		}
	}
	// Split outdoor groups at entrances (one connector ends where the next begins).
	return groups.map((group) => {
		const edges = group.steps.map((s) => s.edge);
		const segments = group.steps.map((s) => ({
			edgeId: s.edge.id,
			geometry: s.reverse ? reverseGeometry(s.edge.geometry) : s.edge.geometry,
			status: s.edge.status,
			lengthMeters: s.edge.lengthMeters,
			schematic: s.edge.schematicGeometry || undefined
		}));
		const first = group.steps[0];
		const last = group.steps.at(-1) as WalkStep;
		const from = endpointOf(graph, first.from, options.namer);
		const to = endpointOf(graph, last.to, options.namer);
		const leg: PlannedRouteLeg = {
			mode: group.mode,
			geometry: joinGeometries(segments.map((s) => s.geometry)),
			distanceMeters: round(edges.reduce((sum, e) => sum + e.lengthMeters, 0), 1),
			estimatedSeconds: round(edges.reduce((sum, e) => sum + (e.estimatedSeconds ?? e.lengthMeters / 1.2), 0), 1),
			from,
			to,
			edgeIds: edges.map((e) => e.id),
			providerId: group.mode === 'outdoor-connector' || group.mode === 'outdoor-walk' ? LOCAL_OSM_PROVIDER : LOCAL_GOPHER_WAY_PROVIDER,
			source: 'local',
			buildingId:
				group.mode === 'outdoor-connector' || group.mode === 'outdoor-walk'
					? undefined
					: group.buildingId ?? from.buildingId ?? to.buildingId,
			fromFloor: from.floor,
			toFloor: to.floor,
			status: worstStatus(edges.map((e) => e.status)),
			segments,
			instructions: [],
			warnings: legWarnings(edges, group.mode)
		};
		const synthetic = group.steps.flatMap((s) => [s.from, s.to]).some((id) => graph.nodeById.get(id)?.synthetic);
		if (synthetic) {
			leg.warnings.push({
				code: 'synthetic-entrance',
				severity: 'info',
				message: 'The building has no mapped entrance: the route uses the point of the building closest to an outdoor way.',
				edgeIds: edges.filter((e) => [e.from, e.to].some((id) => graph.nodeById.get(id)?.synthetic)).map((e) => e.id)
			});
		}
		leg.instructions = legInstructions(graph, leg, options.namer);
		return leg;
	});
}

const STRATEGY_RANK: Record<RouteStrategy, number> = {
	'gopher-way-only': 0,
	'gopher-way-with-outdoor-connector': 1,
	'outdoor-only': 2,
	'full-external-fallback': 3
};
export const widerStrategy = (a: RouteStrategy, b: RouteStrategy) => (STRATEGY_RANK[a] >= STRATEGY_RANK[b] ? a : b);

const OUTDOOR_MODES = new Set<PlannedLegMode>(['outdoor-connector', 'outdoor-walk']);
const GOPHER_WAY_MODES = new Set<PlannedLegMode>(['gopher-way', 'indoor-hallway', 'elevator', 'stairs', 'floor-transition']);

/** The strategy a set of legs amounts to (before any full fallback). */
export function strategyOf(legs: PlannedRouteLeg[]): RouteStrategy {
	const outdoor = legs.some((l) => OUTDOOR_MODES.has(l.mode));
	const gopherWay = legs.some((l) => GOPHER_WAY_MODES.has(l.mode));
	if (!outdoor) return 'gopher-way-only';
	return gopherWay ? 'gopher-way-with-outdoor-connector' : 'outdoor-only';
}

function transitionsOf(graph: RouteGraph | undefined, legs: PlannedRouteLeg[]): RouteTransition[] {
	const transitions: RouteTransition[] = [];
	legs.forEach((leg, legIndex) => {
		if (leg.mode === 'elevator' || leg.mode === 'stairs' || leg.mode === 'floor-transition') {
			if (leg.fromFloor === leg.toFloor) return;
			const viaId = leg.edgeIds.map((id) => graph?.edgeById.get(id)?.transition?.viaNodeId).find(Boolean);
			const via = viaId ? graph?.nodeById.get(viaId) : undefined;
			const type: RouteTransition['type'] =
				leg.mode !== 'floor-transition'
					? leg.mode
					: via?.transitionKind === 'floor-name-change'
						? 'floor-name-change'
						: via?.transitionKind === 'same-building'
							? 'same-building'
							: 'unknown';
			transitions.push({
				type,
				nodeId: via?.id,
				buildingId: leg.buildingId,
				fromFloor: leg.fromFloor,
				toFloor: leg.toFloor,
				lat: via?.lat ?? leg.from.lat,
				lng: via?.lng ?? leg.from.lng,
				legIndex
			});
		} else if (leg.mode === 'entrance') {
			const entering = graph?.nodeById.get(leg.from.nodeId ?? '')?.type === 'entrance';
			const at = entering ? leg.from : leg.to;
			transitions.push({
				type: entering ? 'enter-building' : 'exit-building',
				nodeId: at.nodeId,
				buildingId: leg.buildingId,
				fromFloor: leg.fromFloor,
				toFloor: leg.toFloor,
				lat: at.lat,
				lng: at.lng,
				legIndex
			});
		}
	});
	return transitions;
}

function mergeWarnings(lists: RouteWarning[][]): RouteWarning[] {
	const byCode = new Map<string, RouteWarning>();
	for (const warning of lists.flat()) {
		const key = `${warning.code}|${warning.providerId ?? ''}`;
		const existing = byCode.get(key);
		if (!existing) byCode.set(key, { ...warning, edgeIds: warning.edgeIds ? [...warning.edgeIds] : undefined });
		else if (warning.edgeIds) existing.edgeIds = [...new Set([...(existing.edgeIds ?? []), ...warning.edgeIds])];
	}
	const order = { error: 0, warning: 1, info: 2 };
	return [...byCode.values()].sort((a, b) => order[a.severity] - order[b.severity]);
}

function summaryOf(legs: PlannedRouteLeg[], transitions: RouteTransition[]): PlannedRouteSummary {
	const sum = (filter: (leg: PlannedRouteLeg) => boolean) =>
		round(legs.filter(filter).reduce((total, leg) => total + leg.distanceMeters, 0), 1);
	const distance = sum(() => true);
	const gopherWayMeters = sum((l) => l.mode === 'gopher-way');
	const outdoorLegs = legs.filter((l) => OUTDOOR_MODES.has(l.mode));
	return {
		gopherWayMeters,
		indoorMeters: sum((l) => l.mode === 'indoor-hallway' || l.mode === 'entrance'),
		outdoorMeters: sum((l) => OUTDOOR_MODES.has(l.mode)),
		externalMeters: sum((l) => l.source === 'external'),
		gopherWayShare: distance ? round(gopherWayMeters / distance, 3) : 0,
		outdoorConnectors: legs.filter((l) => l.mode === 'outdoor-connector').length,
		floorChanges: transitions.filter((t) => !['enter-building', 'exit-building', 'floor-name-change'].includes(t.type)).length,
		longestOutdoorMeters: outdoorLegs.reduce((max, l) => Math.max(max, l.distanceMeters), 0)
	};
}

let routeCounter = 0;
export const newRouteId = () => `route-${Date.now().toString(36)}-${(routeCounter += 1).toString(36)}`;

export interface CombineOptions {
	origin: HybridRouteEndpoint | ResolvedRouteEndpoint;
	destination: HybridRouteEndpoint | ResolvedRouteEndpoint;
	/** Default: worked out from the legs. */
	routeStrategy?: RouteStrategy;
	/** Extra route-level warnings (provider notes, stale status, …). */
	warnings?: RouteWarning[];
	stages?: RouteStageResult[];
	/** For transition details (via nodes); optional. */
	graph?: RouteGraph;
}

/**
 * Combines legs (from the local graph and / or providers) into one PlannedRoute:
 * geometry, totals, floors, transitions, warnings and summary.
 */
export function combineRouteLegs(legs: PlannedRouteLeg[], options: CombineOptions): PlannedRoute {
	const transitions = transitionsOf(options.graph, legs);
	const floors: string[] = [];
	for (const leg of legs) {
		for (const point of [leg.from, leg.to]) {
			if (!point.floor || !point.buildingId) continue;
			const key = `${point.buildingId}:${point.floor}`;
			if (floors.at(-1) !== key) floors.push(key);
		}
	}
	const strategy = options.routeStrategy ?? strategyOf(legs);
	const warnings = mergeWarnings([
		[{ code: 'estimated-times', severity: 'info', message: 'Times are project estimates, not official walking times.' }],
		options.warnings ?? [],
		...legs.map((l) => l.warnings)
	]);
	return {
		id: newRouteId(),
		status: 'success',
		origin: options.origin,
		destination: options.destination,
		legs,
		geometry: joinGeometries(legs.map((l) => l.geometry)),
		edgeIds: legs.flatMap((l) => l.edgeIds),
		distanceMeters: round(legs.reduce((sum, l) => sum + l.distanceMeters, 0), 1),
		estimatedSeconds: round(legs.reduce((sum, l) => sum + l.estimatedSeconds, 0), 1),
		floors: floors.filter((f, i) => floors.indexOf(f) === i || floors[i - 1] !== f),
		transitions,
		warnings,
		routeStrategy: strategy,
		providerIds: [...new Set(legs.map((l) => l.providerId))],
		createdAt: new Date().toISOString(),
		summary: summaryOf(legs, transitions),
		stages: options.stages ?? []
	};
}

/** A route that was not found. */
export function failedRoute(
	status: Exclude<PlannedRoute['status'], 'success'>,
	options: {
		origin: HybridRouteEndpoint | ResolvedRouteEndpoint;
		destination: HybridRouteEndpoint | ResolvedRouteEndpoint;
		code: string;
		message: string;
		reasons?: string[];
		stages?: RouteStageResult[];
		warnings?: RouteWarning[];
	}
): PlannedRoute {
	return {
		id: newRouteId(),
		status,
		origin: options.origin,
		destination: options.destination,
		legs: [],
		geometry: { type: 'LineString', coordinates: [] },
		edgeIds: [],
		distanceMeters: 0,
		estimatedSeconds: 0,
		floors: [],
		transitions: [],
		warnings: options.warnings ?? [],
		routeStrategy: 'none',
		providerIds: [],
		createdAt: new Date().toISOString(),
		summary: {
			gopherWayMeters: 0,
			indoorMeters: 0,
			outdoorMeters: 0,
			externalMeters: 0,
			gopherWayShare: 0,
			outdoorConnectors: 0,
			floorChanges: 0,
			longestOutdoorMeters: 0
		},
		stages: options.stages ?? [],
		reasons: options.reasons ?? [options.message],
		error: { code: options.code, message: options.message }
	};
}

/** A leg from a provider's line (outdoor walk). */
export function providerLeg(options: {
	providerId: string;
	source: 'local' | 'external';
	geometry: LineString | MultiLineString;
	distanceMeters?: number;
	durationSeconds?: number;
	from: LegEndpoint;
	to: LegEndpoint;
	instructions?: string[];
}): PlannedRouteLeg {
	const length = options.distanceMeters ?? linesOf(options.geometry).reduce((sum, line) => sum + lineLengthMeters(line), 0);
	const leg: PlannedRouteLeg = {
		mode: 'outdoor-walk',
		geometry: options.geometry,
		distanceMeters: round(length, 1),
		estimatedSeconds: round(options.durationSeconds ?? length / 1.2, 1),
		from: options.from,
		to: options.to,
		edgeIds: [],
		providerId: options.providerId,
		source: options.source,
		status: 'unknown',
		segments: [],
		instructions: options.instructions ?? [],
		warnings:
			options.source === 'external'
				? [
						{
							code: 'external-provider',
							severity: 'info',
							message: `Outdoor walk planned by ${options.providerId}; not part of the bundled routing data.`,
							providerId: options.providerId
						}
					]
				: []
	};
	if (!leg.instructions.length) leg.instructions = legInstructions(undefined, leg, () => undefined);
	return leg;
}

/** Straight distance from a position to the first / last point of a geometry. */
export function endGap(geometry: LineString | MultiLineString, point: Position, end: 'start' | 'end'): number {
	const lines = linesOf(geometry);
	const p = end === 'start' ? lines[0]?.[0] : lines.at(-1)?.at(-1);
	return p ? distanceMeters(p, point) : Infinity;
}
