// task: plan on your own campus data set with routing/core (no UMN routing files in the build)
import {
	buildRouteGraph,
	loadRouteGraph,
	networkNameOf,
	parseRouteData,
	planHybridRoute,
	validateRouteData,
	type RawRouteData,
	type RouteDataSources
} from 'umn-campus-map/routing/core';

// Files in data format 2.x, served by your site or a CDN (outdoorNetwork and buildings are optional).
const base = '/campus-data';
const sources: RouteDataSources = {
	manifest: `${base}/manifest.json`,
	nodes: `${base}/nodes.geojson`,
	edges: `${base}/edges.geojson`,
	accessPoints: `${base}/access-points.geojson`,
	verticalConnectors: `${base}/vertical-connectors.geojson`,
	segmentAttributes: `${base}/segment-attributes.json`,
	routeStatus: `${base}/route-status.json`,
	buildings: `${base}/buildings.json`
};

const graph = await loadRouteGraph({ sources });
const route = await planHybridRoute({ graph, origin: { buildingId: 'LIB' }, destination: { buildingId: 'GYM' } });
console.log(networkNameOf(graph), route.status, route.routeStrategy);

// Validating raw files (for example in CI): pass bounds for data outside the Twin Cities.
declare const raw: RawRouteData;
const data = parseRouteData(raw);
const report = validateRouteData(data, { bounds: { south: 51.4, west: -0.3, north: 51.6, east: 0.1 } });
if (!report.ok) for (const e of report.errors) console.error(e.check, e.id, e.message);
console.log(buildRouteGraph(data).nodes.length);
