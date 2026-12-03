/**
 * Browser-accessible URLs for the four Gopher Way GeoJSON layers.
 * The data itself is not bundled with this package: the host app serves it.
 */
export interface GopherWaySources {
	/** Polygons of buildings connected to the Gopher Way. */
	buildings: string;
	/** Polygons of indoor hallways and tunnels. */
	hallways: string;
	/** Gopher Way route lines on the same level. */
	routes: string;
	/** Route segments that change floors (drawn dashed). */
	differentLevel: string;
}

export type GopherWayStatus = 'loading' | 'ready' | 'error';
