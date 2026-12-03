// Project module: the one place the UI plans routes. It resolves both endpoints first
// (so the UI can say which side is wrong), calls planHybridRoute, validates the result
// and sorts the outcome into the project's error categories.
import {
	planHybridRoute,
	resolvePreferences,
	validatePlannedRoute,
	type HybridRouteEndpoint,
	type HybridRoutePreferences,
	type PlannedRoute,
	type RouteGraph,
	type RouteWarning,
	type RoutingProviders,
	type ValidationReport
} from '#lib/routing.js';
import { checkEndpoint } from './route-endpoints.js';

/** Project-level error categories (see the "Errors, warnings and limits" page). */
export type RouteErrorCategory =
	| 'invalid-input'
	| 'origin-not-found'
	| 'destination-not-found'
	| 'no-path'
	| 'provider-error'
	| 'data-load-error';

/** Project-level notices derived from route warnings. */
export type RouteNoticeCategory =
	| 'stale-status'
	| 'unknown-accessibility'
	| 'unknown-connections'
	| 'synthetic-entrance'
	| 'provider-error'
	| 'long-outdoor'
	| 'non-gopher-way';

export interface RoutePlanRequest {
	origin: HybridRouteEndpoint;
	destination: HybridRouteEndpoint;
	preferences?: Partial<HybridRoutePreferences>;
	/** Default false. Only set it from an explicit user choice. */
	allowFullExternalFallback?: boolean;
	providers?: RoutingProviders;
}

export type RoutePlanOutcome =
	| {
			kind: 'route';
			route: PlannedRoute;
			validation: ValidationReport;
			notices: RouteNoticeCategory[];
	  }
	| {
			kind: 'error';
			category: RouteErrorCategory;
			message: string;
			/** Library error code (`EndpointError.code`, `no-route`, `provider-error`, …). */
			code?: string;
			/** The failed route (no-route / provider-error): `reasons` and `stages` explain it. */
			route?: PlannedRoute;
	  };

/** Outdoor legs longer than this get a "long outdoor walk" notice. */
export const LONG_OUTDOOR_METERS = 250;

export function noticesOf(route: PlannedRoute): RouteNoticeCategory[] {
	const codes = new Set(route.warnings.map((warning: RouteWarning) => warning.code));
	const notices: RouteNoticeCategory[] = [];
	if (codes.has('stale-status')) notices.push('stale-status');
	if (codes.has('unknown-accessibility')) notices.push('unknown-accessibility');
	if (codes.has('unknown-connections')) notices.push('unknown-connections');
	if (codes.has('synthetic-entrance')) notices.push('synthetic-entrance');
	if (codes.has('provider-error')) notices.push('provider-error');
	if (route.summary.longestOutdoorMeters > LONG_OUTDOOR_METERS) notices.push('long-outdoor');
	if (route.routeStrategy === 'full-external-fallback' || route.routeStrategy === 'outdoor-only') notices.push('non-gopher-way');
	return notices;
}

/**
 * Plans a route for the UI. Never throws for routing problems: every failure comes
 * back as `{ kind: 'error', category }`.
 */
export async function planRouteForUi(graph: RouteGraph, request: RoutePlanRequest): Promise<RoutePlanOutcome> {
	const origin = checkEndpoint(graph, request.origin);
	if (!origin.ok) return { kind: 'error', category: 'origin-not-found', code: origin.code, message: origin.message };
	const destination = checkEndpoint(graph, request.destination);
	if (!destination.ok) {
		return { kind: 'error', category: 'destination-not-found', code: destination.code, message: destination.message };
	}

	const route = await planHybridRoute({
		graph,
		origin: request.origin,
		destination: request.destination,
		preferences: request.preferences,
		allowFullExternalFallback: request.allowFullExternalFallback ?? false,
		providers: request.providers
	});

	if (route.status === 'success') {
		const preferences = resolvePreferences({
			origin: request.origin,
			destination: request.destination,
			preferences: request.preferences
		});
		const validation = validatePlannedRoute(graph, route, {
			maxOutdoorDistanceMeters: preferences.maxOutdoorDistanceMeters
		});
		return { kind: 'route', route, validation, notices: noticesOf(route) };
	}

	const message = route.error?.message ?? 'No route.';
	switch (route.status) {
		case 'invalid-input':
			return { kind: 'error', category: 'invalid-input', code: route.error?.code, message, route };
		case 'provider-error':
			return { kind: 'error', category: 'provider-error', code: route.error?.code, message, route };
		default:
			return { kind: 'error', category: 'no-path', code: route.error?.code, message, route };
	}
}
