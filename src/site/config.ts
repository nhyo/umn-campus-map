import type { GopherWaySources } from '#lib';

/**
 * Base URL of the Gopher Way GeoJSON files for the standalone site, set at build
 * time with `VITE_GOPHER_WAY_DATA_URL` (for example `/data/gopher-way` or
 * `https://example.org/gopher-way`). The folder must hold `buildings.geojson`,
 * `hallways.geojson`, `routes.geojson` and `different-level.geojson`.
 *
 * Left empty, the site shows the base map only and says that the data is not
 * configured.
 */
const dataBaseUrl = (import.meta.env.VITE_GOPHER_WAY_DATA_URL ?? '').trim().replace(/\/+$/, '');

export const gopherWaySources: GopherWaySources | null = dataBaseUrl
	? {
			buildings: `${dataBaseUrl}/buildings.geojson`,
			hallways: `${dataBaseUrl}/hallways.geojson`,
			routes: `${dataBaseUrl}/routes.geojson`,
			differentLevel: `${dataBaseUrl}/different-level.geojson`
		}
	: null;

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
