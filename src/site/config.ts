import type { GopherWaySources } from '#lib';

import { bundledGopherWaySources } from '../lib/gopher-way-data.js';

/**
 * Where the standalone site reads the Gopher Way GeoJSON from, set at build time
 * with `VITE_GOPHER_WAY_DATA_URL`:
 *
 * - empty (default): the copy bundled with this package;
 * - a folder URL (for example `https://example.org/gopher-way`) holding
 *   `buildings.geojson`, `hallways.geojson`, `routes.geojson` and
 *   `different-level.geojson`;
 * - `none`: base map only, with a "not configured" notice.
 */
const setting = (import.meta.env.VITE_GOPHER_WAY_DATA_URL ?? '').trim().replace(/\/+$/, '');

function sourcesFor(value: string): GopherWaySources | null {
	if (!value) return bundledGopherWaySources;
	if (value.toLowerCase() === 'none') return null;
	return {
		buildings: `${value}/buildings.geojson`,
		hallways: `${value}/hallways.geojson`,
		routes: `${value}/routes.geojson`,
		differentLevel: `${value}/different-level.geojson`
	};
}

export const gopherWaySources: GopherWaySources | null = sourcesFor(setting);

/** `true` when the site uses the data bundled with the package. */
export const usesBundledData = !setting;

export const officialLinks = [
	{ label: 'UMN Campus Maps', href: 'https://campusmaps.umn.edu/' },
	{
		label: 'Official Gopher Way interactive map',
		href: 'https://experience.arcgis.com/experience/058494ed354142bb895e9639db34338b/'
	},
	{
		label: 'Gopher Way guide (Parking & Transportation Services)',
		href: 'https://pts.umn.edu/walk-bike-and-scooter/getting-around/gopher-way'
	}
];

export function formatLength(meters: number): string {
	if (meters >= 1000) return `${(meters / 1000).toFixed(2)} km`;
	return `${Math.max(1, Math.round(meters))} m`;
}

export const LAYER_FILES = {
	routes: 'routes.geojson',
	differentLevel: 'different-level.geojson'
} as const;

export const LAYER_LABELS = {
	routes: 'Gopher Way route',
	differentLevel: 'Different-level segment'
} as const;
