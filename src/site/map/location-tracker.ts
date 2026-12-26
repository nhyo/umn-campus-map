// Wrapper module: device position → route match → (maybe) reroute.
//
// GPS jitters, and indoors it is often tens of metres off and says nothing about the
// floor. The tracker therefore throttles fixes, ignores tiny moves, and asks for a
// reroute only after the device has been off the route for a while.
import {
	matchPositionToRoute,
	type DevicePosition,
	type PlannedRoute,
	type RouteGraph,
	type RouteMatch
} from '#lib/routing.js';

export interface LocationTrackerOptions {
	graph: RouteGraph;
	/** The route being followed (null: nothing to match against). */
	getRoute: () => PlannedRoute | null;
	/** Floor / building the user picked; GPS never sets them. */
	getManualFloor?: () => { buildingId?: string; floor?: string } | null;
	onPosition?: (position: DevicePosition) => void;
	onMatch?: (match: RouteMatch, position: DevicePosition) => void;
	/** Called once the device has stayed off the route for `offRouteMs`. */
	onReroute?: (position: DevicePosition, match: RouteMatch) => void;
	onError?: (error: GeolocationPositionError | Error) => void;
	/** Ignore fixes that arrive sooner than this after the last one used. Default 3000 ms. */
	minIntervalMs?: number;
	/** Ignore moves shorter than this. Default 5 m. */
	minMoveMeters?: number;
	/** Time off the route before a reroute is requested. Default 10 000 ms. */
	offRouteMs?: number;
	/** No second reroute sooner than this. Default 30 000 ms. */
	rerouteCooldownMs?: number;
}

const metersBetween = (a: DevicePosition, b: DevicePosition) => {
	const dLat = (b.lat - a.lat) * 111_195;
	const dLng = (b.lng - a.lng) * 111_195 * Math.cos((a.lat * Math.PI) / 180);
	return Math.hypot(dLat, dLng);
};

/** The decision logic without the browser API (also used by the demo's simulated positions). */
export function createRouteFollower(options: Omit<LocationTrackerOptions, 'onError'>) {
	const minInterval = options.minIntervalMs ?? 3000;
	const minMove = options.minMoveMeters ?? 5;
	const offRouteMs = options.offRouteMs ?? 10_000;
	const cooldown = options.rerouteCooldownMs ?? 30_000;
	let last: { position: DevicePosition; at: number } | null = null;
	let offSince: number | null = null;
	let lastReroute = -Infinity;

	return {
		/** Feeds one position. `now` is injectable for tests. Returns the match, or null when the fix was skipped. */
		update(raw: DevicePosition, now = Date.now()): RouteMatch | null {
			if (last && now - last.at < minInterval && metersBetween(last.position, raw) < minMove) return null;
			const manual = options.getManualFloor?.() ?? null;
			const position: DevicePosition = { ...raw, ...(manual ?? {}) };
			last = { position, at: now };
			options.onPosition?.(position);
			const route = options.getRoute();
			if (!route || route.status !== 'success') return null;
			const match = matchPositionToRoute(options.graph, position, route);
			options.onMatch?.(match, position);
			if (match.onRoute || !match.shouldReroute) {
				offSince = null;
				return match;
			}
			offSince ??= now;
			if (now - offSince >= offRouteMs && now - lastReroute >= cooldown) {
				lastReroute = now;
				offSince = null;
				options.onReroute?.(position, match);
			}
			return match;
		},
		reset() {
			last = null;
			offSince = null;
		}
	};
}

/**
 * One fix, for "start from where I am". Browsers ask the user first, and only allow it
 * on https or localhost. Rejects with a sentence for the user.
 */
export function getCurrentLocation(): Promise<{ lat: number; lng: number; accuracyMeters: number }> {
	return new Promise((resolve, reject) => {
		if (!navigator.geolocation) {
			reject(new Error('This browser cannot tell where you are. Choose the start on the map.'));
			return;
		}
		navigator.geolocation.getCurrentPosition(
			({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude, accuracyMeters: coords.accuracy }),
			(error) =>
				reject(
					new Error(
						error.code === error.PERMISSION_DENIED
							? 'Location access is blocked. Allow it for this site, or choose the start on the map.'
							: 'Your location could not be found. Try again, or choose the start on the map.'
					)
				),
			{ enableHighAccuracy: true, maximumAge: 30_000, timeout: 15_000 }
		);
	});
}

/** Starts navigator.geolocation.watchPosition(); returns a stop function. */
export function startLocationTracking(options: LocationTrackerOptions): () => void {
	if (typeof navigator === 'undefined' || !navigator.geolocation) {
		options.onError?.(new Error('Geolocation is not available in this browser.'));
		return () => {};
	}
	const follower = createRouteFollower(options);
	const id = navigator.geolocation.watchPosition(
		(event) =>
			follower.update({
				lat: event.coords.latitude,
				lng: event.coords.longitude,
				accuracyMeters: event.coords.accuracy,
				heading: event.coords.heading ?? undefined,
				speedMetersPerSecond: event.coords.speed ?? undefined,
				updatedAt: new Date(event.timestamp).toISOString()
			}),
		(error) => options.onError?.(error),
		{ enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 }
	);
	return () => navigator.geolocation.clearWatch(id);
}
