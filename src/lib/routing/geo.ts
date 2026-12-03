// Small geometry helpers (metres on a local equirectangular projection: accurate to
// well under 1 % across the campus).
import type { LineString, MultiLineString, Position } from 'geojson';

const M_PER_DEG_LAT = 111_195;
const COS_LAT = Math.cos((44.976 * Math.PI) / 180);

/** Distance in metres between two `[lng, lat]` positions. */
export function distanceMeters(a: Position, b: Position): number {
	return Math.hypot((a[0] - b[0]) * M_PER_DEG_LAT * COS_LAT, (a[1] - b[1]) * M_PER_DEG_LAT);
}

export function lineLengthMeters(coordinates: Position[]): number {
	let total = 0;
	for (let i = 1; i < coordinates.length; i += 1) total += distanceMeters(coordinates[i - 1], coordinates[i]);
	return total;
}

/** Distance from a point to a segment, metres. */
export function pointToSegmentMeters(p: Position, a: Position, b: Position): number {
	const kx = M_PER_DEG_LAT * COS_LAT;
	const ky = M_PER_DEG_LAT;
	const [px, py] = [(p[0] - a[0]) * kx, (p[1] - a[1]) * ky];
	const [bx, by] = [(b[0] - a[0]) * kx, (b[1] - a[1]) * ky];
	const length2 = bx * bx + by * by;
	const t = length2 ? Math.max(0, Math.min(1, (px * bx + py * by) / length2)) : 0;
	return Math.hypot(px - t * bx, py - t * by);
}

export function linesOf(geometry: LineString | MultiLineString): Position[][] {
	return geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
}

export function pointToGeometryMeters(p: Position, geometry: LineString | MultiLineString): number {
	let best = Infinity;
	for (const line of linesOf(geometry)) {
		if (line.length === 1) best = Math.min(best, distanceMeters(p, line[0]));
		for (let i = 1; i < line.length; i += 1) best = Math.min(best, pointToSegmentMeters(p, line[i - 1], line[i]));
	}
	return best;
}

export function reverseGeometry(geometry: LineString | MultiLineString): LineString | MultiLineString {
	if (geometry.type === 'LineString') return { type: 'LineString', coordinates: [...geometry.coordinates].reverse() };
	return {
		type: 'MultiLineString',
		coordinates: [...geometry.coordinates].reverse().map((line) => [...line].reverse())
	};
}

/**
 * Joins geometries end to end. Parts that do not meet (more than `gapMeters` apart)
 * stay separate lines of a MultiLineString, so no straight line is invented.
 */
export function joinGeometries(
	parts: (LineString | MultiLineString)[],
	gapMeters = 3
): LineString | MultiLineString {
	const lines: Position[][] = [];
	let current: Position[] = [];
	for (const part of parts) {
		for (const line of linesOf(part)) {
			if (!line.length) continue;
			const last = current.at(-1);
			if (last && distanceMeters(last, line[0]) > gapMeters) {
				lines.push(current);
				current = [];
			}
			for (const point of line) {
				const prev = current.at(-1);
				if (!prev || prev[0] !== point[0] || prev[1] !== point[1]) current.push(point);
			}
		}
	}
	if (current.length) lines.push(current);
	for (const line of lines) if (line.length === 1) line.push(line[0]);
	if (!lines.length) return { type: 'LineString', coordinates: [] };
	return lines.length === 1 ? { type: 'LineString', coordinates: lines[0] } : { type: 'MultiLineString', coordinates: lines };
}

export const round = (value: number, digits = 1) => Number(value.toFixed(digits));
