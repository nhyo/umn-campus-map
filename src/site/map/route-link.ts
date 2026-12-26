// A planned route as a link: the form's values in the part of the address after `#`,
// which browsers do not send to the server. The site template of campus-map-builder has
// a JavaScript copy (templates/site/src/lib/route-link.js): keep the two in step.

/** One end of the route: a building (and floor), or a point on the map. */
export type LinkPlace = { buildingId: string; floor?: string } | { lat: number; lng: number };

export interface RouteLink {
	from?: LinkPlace;
	to?: LinkPlace;
	stepFree?: boolean;
	avoidStairs?: boolean;
	/** Walking outdoors all the way was allowed. */
	outdoors?: boolean;
	/** Longest outdoor walk, metres. */
	maxWalk?: number;
}

function formatPlace(place: LinkPlace): string {
	// Five decimals are about a metre.
	return 'buildingId' in place ? place.buildingId : `@${place.lat.toFixed(5)},${place.lng.toFixed(5)}`;
}

function parsePlace(text: string | null, floor: string | null): LinkPlace | undefined {
	if (!text) return undefined;
	if (!text.startsWith('@')) return floor ? { buildingId: text, floor } : { buildingId: text };
	const match = /^@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(text);
	if (!match) return undefined;
	const [lat, lng] = [Number(match[1]), Number(match[2])];
	return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : undefined;
}

/** The link's `#…` part. */
export function formatRouteLink(link: RouteLink): string {
	const params = new URLSearchParams();
	for (const side of ['from', 'to'] as const) {
		const place = link[side];
		if (!place) continue;
		params.set(side, formatPlace(place));
		if ('buildingId' in place && place.floor) params.set(`${side}Floor`, place.floor);
	}
	if (link.stepFree) params.set('stepFree', '1');
	if (link.avoidStairs) params.set('avoidStairs', '1');
	if (link.outdoors) params.set('outdoors', '1');
	if (link.maxWalk) params.set('maxWalk', String(link.maxWalk));
	return `#${params.toString().replaceAll('%40', '@').replaceAll('%2C', ',')}`;
}

/** Reads the `#…` part of an address; null when it is not a route link. */
export function parseRouteLink(hash: string): RouteLink | null {
	const params = new URLSearchParams(hash.replace(/^#/, ''));
	if (!params.has('from') && !params.has('to')) return null;
	const link: RouteLink = {};
	const from = parsePlace(params.get('from'), params.get('fromFloor'));
	const to = parsePlace(params.get('to'), params.get('toFloor'));
	if (from) link.from = from;
	if (to) link.to = to;
	if (params.get('stepFree') === '1') link.stepFree = true;
	if (params.get('avoidStairs') === '1') link.avoidStairs = true;
	if (params.get('outdoors') === '1') link.outdoors = true;
	const maxWalk = Number(params.get('maxWalk'));
	if (Number.isFinite(maxWalk) && maxWalk > 0) link.maxWalk = maxWalk;
	return link;
}
