import type { GopherWaySources } from '#lib';

import { bundledGopherWaySources } from '../lib/gopher-way-data.js';

/**
 * A campus-map-builder output data directory has `display/` and `routing/`
 * folders. Set VITE_CAMPUS_MAP_DATA_URL to that directory's public URL (for
 * example `/data`) to override both data sets.
 */
const dataRootSetting = (import.meta.env.VITE_CAMPUS_MAP_DATA_URL ?? '')
	.trim()
	.replace(/\/+$/, '');
const dataRootIsNone = dataRootSetting.toLowerCase() === 'none';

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
const legacyDisplaySetting = (import.meta.env.VITE_GOPHER_WAY_DATA_URL ?? '')
	.trim()
	.replace(/\/+$/, '');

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

export type CampusMapDataMode = 'bundled' | 'external' | 'none';

/** How the standalone site selects its display and routing data. */
export const campusMapDataMode: CampusMapDataMode = dataRootSetting
	? dataRootIsNone
		? 'none'
		: 'external'
	: 'bundled';

/** Public root containing `display/` and `routing/`, when external data is enabled. */
export const campusMapDataUrl = campusMapDataMode === 'external' ? dataRootSetting : null;

const displaySetting =
	campusMapDataMode === 'external'
		? `${campusMapDataUrl}/display`
		: campusMapDataMode === 'none'
			? 'none'
			: legacyDisplaySetting;

export const gopherWaySources: GopherWaySources | null = sourcesFor(displaySetting);

/** Public folder containing `manifest.json` and the routing files, if configured. */
export const routingDataUrl = campusMapDataUrl ? `${campusMapDataUrl}/routing` : null;

/** `true` when the site uses the data bundled with the package. */
export const usesBundledData = campusMapDataMode === 'bundled' && !legacyDisplaySetting;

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
