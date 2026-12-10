// The English text of route steps, warnings, failure reasons and errors, made from their
// data. The planners write their text with these functions, so a site that writes the
// same data in another language says exactly what the English text says.
import type {
	RouteDirection,
	RouteErrorCode,
	RouteErrorParams,
	RouteFailureReason,
	RouteWarning
} from './hybrid-types.js';

const floorText = (floor?: string) => (floor ? `floor ${floor}` : 'an unknown floor');
const meters = (m: number) => `${Math.round(m)} m`;
const place = (d: { buildingId?: string; buildingName?: string }) => d.buildingName ?? d.buildingId ?? 'the building';

/** English text of one route step (the text in `PlannedRouteLeg.instructions`). */
export function formatRouteDirection(direction: RouteDirection): string {
	const d = direction;
	switch (d.kind) {
		case 'follow-network':
			return `Follow the ${d.networkName} through ${place(d)} (${floorText(d.floor)}) for ${meters(d.distanceMeters)}.`;
		case 'walk-indoors':
			return `Walk about ${meters(d.distanceMeters)} inside ${place(d)} (${floorText(d.floor)}); the exact way is not in the data.`;
		case 'take-elevator':
			return `Take the elevator in ${place(d)} from ${floorText(d.fromFloor)} to ${floorText(d.toFloor)}.`;
		case 'take-stairs':
			return `Take the stairs in ${place(d)} from ${floorText(d.fromFloor)} to ${floorText(d.toFloor)}.`;
		case 'floor-name-change':
			return `Continue on the same level; the floor name changes from ${d.fromFloor ?? '?'} to ${d.toFloor ?? '?'}.`;
		case 'change-floor-in-building':
			return `Go from ${floorText(d.fromFloor)} to ${floorText(d.toFloor)} in ${place(d)}; whether by stairs or elevator is not in the data.`;
		case 'change-floor-unverified':
			return `The floor changes from ${d.fromFloor ?? '?'} to ${d.toFloor ?? '?'} here (connection not verified).`;
		case 'enter-building':
			return `Enter ${place(d)} at ${d.entranceName ?? 'the entrance'} and go to the ${d.networkName} (${floorText(d.floor)}).`;
		case 'exit-building':
			return `Leave the ${d.networkName} and exit ${place(d)} at ${d.entranceName ?? 'the entrance'}.`;
		case 'walk-outdoors':
			return `Walk ${meters(d.distanceMeters)} outside${d.toLabel ? ` to ${d.toLabel}` : ''}${d.external ? ` (route from ${d.providerId})` : ''}.`;
		case 'provider-text':
			return d.text;
		case 'not-using-network':
			return `This route does not use the ${d.networkName} indoor network.`;
	}
}

const FIXED_WARNINGS: Partial<Record<RouteWarning['code'], string>> = {
	'estimated-times': 'Times are project estimates, not official walking times.',
	closed: 'Uses officially closed segments.',
	restricted: 'Uses partly closed (restricted) segments.',
	'status-unknown': 'Open / closed status is unknown.',
	'assumed-open': 'Assumed open in both directions (project rule; no live status is used).',
	'inferred-connections': 'Connections inferred from the data, not stated by an official source.',
	'unknown-connections': 'Placeholder connections that need manual review.',
	'unknown-accessibility': 'Accessibility is unknown.',
	'same-building-assumption':
		'Assumes the parts of one building connect; the exact way (and any stairs or elevator) is not in the data.',
	'schematic-geometry': 'Drawn as a straight line between two points, not a mapped path.',
	'card-access-unknown': 'U Card / door access is unknown.',
	'direction-unknown': 'Walking direction rules are unknown.',
	'outdoor-stairs': 'Outdoor steps.',
	'outdoor-rule':
		'Outdoor ways from OpenStreetMap, open to everyone by project rule (weather, construction and traffic are not considered).',
	'synthetic-entrance': 'The building has no mapped entrance: the route uses the point of the building closest to an outdoor way.'
};

/** English text of a warning (the text in `RouteWarning.message`). */
export function formatRouteWarning(warning: Pick<RouteWarning, 'code' | 'params' | 'providerId'>): string {
	const p = warning.params ?? {};
	switch (warning.code) {
		case 'snap-distance':
			return p.endpoint
				? `The ${p.endpoint} point is ${Math.round(p.distanceMeters ?? 0)} m from the nearest outdoor way or entrance; that part is not routed.`
				: `Up to ${Math.round(p.distanceMeters ?? 0)} m between the given points and the outdoor network are not routed.`;
		case 'external-provider':
			return `Outdoor walk planned by ${warning.providerId}; not part of the bundled routing data.`;
		case 'no-gopher-way':
			return `This route does not use the ${p.networkName} indoor network: it is an outdoor route from ${warning.providerId}.`;
		case 'provider-error':
			return `${warning.providerId}: ${p.detail}`;
		case 'stale-status':
			return p.reason === 'live-unavailable'
				? `Live status unavailable (${p.detail}); using the bundled snapshot from ${p.updatedAt ?? 'an unknown date'}.`
				: `Status data is from ${p.updatedAt}; it may be out of date.`;
		default:
			return FIXED_WARNINGS[warning.code] ?? warning.code;
	}
}

const RELAXATIONS: Record<Extract<RouteFailureReason, { kind: 'route-if-relaxed' }>['relaxation'], string> = {
	'allow-unknown-accessibility': 'allow edges whose accessibility is unknown',
	'drop-accessibility': 'drop the accessibility requirement',
	'allow-closed': 'allow closed or partly closed segments',
	'allow-placeholder-connections': 'allow placeholder connections',
	'allow-stairs': 'allow stairs',
	'allow-elevators': 'allow elevators',
	'longer-outdoor-walks': 'allow outdoor walks up to {m} m',
	'allow-outdoor-connectors': 'allow short outdoor connectors'
};

/** English text of a reason why no route was found (the text in `PlannedRoute.reasons`). */
export function formatRouteFailureReason(reason: RouteFailureReason): string {
	switch (reason.kind) {
		case 'no-entrance-in-reach':
			return `No usable ${reason.networkName} entrance can be reached within ${reason.maxOutdoorMeters} m of outdoor walking from the ${reason.endpoint}.`;
		case 'connectors-not-allowed':
			return 'Outdoor connectors are not allowed (allowOutdoorFallback: false).';
		case 'full-fallback-not-allowed':
			return 'A full outdoor route is not allowed (allowFullExternalFallback: false).';
		case 'route-if-relaxed':
			return `A route exists if you ${RELAXATIONS[reason.relaxation].replace('{m}', String(reason.maxOutdoorMeters))}.`;
	}
}

/** English text of an error, without the endpoint (`origin: `) in front. */
function errorBody(code: RouteErrorCode | string, p: RouteErrorParams): string {
	const building = p.buildingName ?? p.buildingId;
	switch (code) {
		case 'unknown-node':
			return `No connected route node ${p.nodeId}.`;
		case 'unknown-access-point':
			return `No access point ${p.accessPointId}.`;
		case 'access-point-not-in-graph':
			return `Access point ${p.accessPointId} is not linked to the route graph (no entrance node or route node within the threshold).`;
		case 'floor-not-in-network':
			return `Floor ${p.floor} of ${building} has no ${p.networkName} nodes (floors in the network: ${(p.floors ?? []).join(', ')}).`;
		case 'building-has-no-entrance':
			return `${building} has no entrance or route node in the data.`;
		case 'unknown-building':
			return `No building ${p.buildingId} in the routing data.`;
		case 'point-off-network':
			return `No outdoor way or entrance within ${p.maxSnapMeters} m of ${p.lat}, ${p.lng}.`;
		case 'empty-endpoint':
			return 'The endpoint needs a nodeId, accessPointId, buildingId or lat / lng.';
		case 'no-route':
			return p.variant === 'network-only'
				? `The ${p.networkName} alone does not connect the origin and destination under these preferences.`
				: 'No route connects the origin and destination under these preferences.';
		case 'provider-error':
			return `No route: the ${p.networkName} and short outdoor connectors do not join the endpoints, and every outdoor provider failed.`;
		default:
			return p.detail ?? code;
	}
}

/** English text of an error (the text in `PlannedRoute.error.message` and `EndpointError.message`). */
export function formatRouteError(code: RouteErrorCode | string, params: RouteErrorParams = {}): string {
	const body = errorBody(code, params);
	if (!params.endpoint) return body;
	const which = params.endpoint === 'waypoint' ? `waypoint ${params.waypointIndex}` : params.endpoint;
	return `${which}: ${body}`;
}
