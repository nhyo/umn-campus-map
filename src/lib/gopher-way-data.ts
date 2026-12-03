import type { GopherWaySources } from './types.js';

/**
 * URLs of the Gopher Way GeoJSON files shipped with this package.
 *
 * Import this entry only when you want the bundled data: bundlers that understand
 * `new URL(..., import.meta.url)` (Vite, webpack 5, Rollup with an asset plugin)
 * copy the four files into your build and rewrite these URLs.
 *
 * ```ts
 * import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
 * ```
 */
export const bundledGopherWaySources: GopherWaySources = {
	buildings: new URL('./data/gopher-way/buildings.geojson', import.meta.url).href,
	hallways: new URL('./data/gopher-way/hallways.geojson', import.meta.url).href,
	routes: new URL('./data/gopher-way/routes.geojson', import.meta.url).href,
	differentLevel: new URL('./data/gopher-way/different-level.geojson', import.meta.url).href
};
