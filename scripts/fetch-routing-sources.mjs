// Downloads the official University of Minnesota ArcGIS layers used to build the
// routing data, and writes raw snapshots to data/sources/arcgis/.
//
// Nothing here is interpreted: features are stored as the services return them
// (WGS 84), with the layer's own edit dates recorded in index.json. The only
// reductions are documented per layer below (stair linework keeps the stair CAD
// layer and three fields; building footprints keep two fields for sites 01/02).
//
// The four display layers of the bundled map data (src/lib/data/gopher-way/) are the
// official GW_FP_GROSS_AREA, GW_CIRCULATION_AREAS, GW_ROUTE and GW_PORTION_DIFFERENT_LEVEL
// layers; their snapshots here are what that data can be compared with.
//
// Usage: node scripts/fetch-routing-sources.mjs
//        node scripts/fetch-routing-sources.mjs --only GW_FP_GROSS_AREA,GW_CIRCULATION_AREAS
//          (fetches only those layers and merges them into the existing index.json; each
//          of them gets its own retrievedAt, the index's retrievedAt stays as it was)
//   then: node scripts/build-routing-data.mjs

import { mkdir, readFile, writeFile } from 'node:fs/promises';

const ORG = 'https://services1.arcgis.com/NEfPUcqTuMvqwoCp/arcgis/rest/services';
const WEB_MAP_ID = '7171709069ad4738af674591b0a89136'; // "Gopher Way Non-Schematic"
const EXPERIENCE_ID = '058494ed354142bb895e9639db34338b'; // official Gopher Way map app
const OUT = new URL('../data/sources/arcgis/', import.meta.url);

/**
 * name: file name and the layer name used in `sourceLayer`.
 * where/outFields/keep: optional server-side filter and local field reduction.
 */
const LAYERS = [
	{
		name: 'GW_FP_GROSS_AREA',
		service: 'GW_FP_GROSS_AREA',
		layer: 8,
		// One polygon per building floor ("Buildings Connected by the Gopher Way"): the source
		// of buildings.geojson. Drops the AutoCAD file, editor and area fields.
		outFields: 'OBJECTID,SITE_BUILDING_FLOOR,SITE_BUILDING,SITE,BUILDING,FLOOR,VERTICAL_ORDER,BLDG_NAME_LABEL'
	},
	{
		name: 'GW_CIRCULATION_AREAS',
		service: 'GW_CIRCULATION_AREAS',
		layer: 7,
		// Hallway polygons per room ("Hallways"): the source of hallways.geojson. Drops the
		// AutoCAD file, ETL timestamp and area fields.
		outFields: 'OBJECTID,SITE_BUILDING_FLOOR_ROOM,SITE_BUILDING_FLOOR,SITE_BUILDING,SITE,BUILDING,FLOOR,ROOM,USE_CODE'
	},
	{ name: 'GW_ROUTE', service: 'GW_ROUTE', layer: 4 },
	{ name: 'GW_PORTION_DIFFERENT_LEVEL', service: 'GW_PORTION_DIFFERENT_LEVEL', layer: 3 },
	{ name: 'GW_ELEVATORS', service: 'GW_ELEVATORS', layer: 2 },
	{ name: 'GW_FLOOR_NAME_CHANGE', service: 'GW_FLOOR_NAME_CHANGE', layer: 1 },
	{ name: 'GW_NON_ADA_ACCESSIBLE', service: 'GW_NON_ADA_ACCESSIBLE', layer: 0 },
	{ name: 'GW_QR_CODE_LOCS', service: 'GW_QR_CODE_LOCS', layer: 0 },
	{ name: 'GW_INFO_LABELS', service: 'GW_INFO_LABELS', layer: 0 },
	{
		name: 'GW_FP_LINES_STAIRS',
		service: 'GW_FP_LINES_STAIRS',
		layer: 6,
		// The layer holds all floor-plan linework near stairs; keep the stair drawings only.
		where: "SRC_AUTOCAD_LAYER = 'A-FLOR-STRS'",
		outFields: 'OBJECTID,SITE_BUILDING_FLOOR,SRC_AUTOCAD_LAYER'
	},
	{ name: 'GOPHER_WAY_LEVEL_CONNECTIONS', service: 'GOPHER_WAY_LEVEL_CONNECTIONS', layer: 0 },
	{ name: 'GOPHER_WAY_LEVEL_LINES', service: 'GOPHER_WAY_LEVEL_LINES', layer: 0 },
	{
		name: 'Accessible_Exterior_Entrances',
		service: 'Accessible_Exterior_Entrances',
		layer: 0,
		where: "Site IN ('01','02')"
	},
	{
		name: 'Accessiblity_Map_Elevators',
		service: 'Accessiblity_Map_Elevators',
		layer: 0,
		where: "Site IN ('01','02')"
	},
	{ name: 'Accessibility_Map_Connections', service: 'Accessibility_Map_Connections', layer: 0 },
	{ name: 'Accessibility_Map_Slopes', service: 'Accessibility_Map_Slopes', layer: 0 },
	{
		name: 'EGISADMIN_BUILDING_POLYGON_HOSTED',
		service: 'EGISADMIN_BUILDING_POLYGON_HOSTED',
		layer: 0,
		where: "SITE_BUILDING LIKE '01-%' OR SITE_BUILDING LIKE '02-%'",
		outFields: 'OBJECTID,SITE_BUILDING,BLDG_NAME_LABEL'
	}
];

async function getJson(url, init) {
	const response = await fetch(url, init);
	if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
	const json = await response.json();
	if (json.error) throw new Error(`${url}: ${JSON.stringify(json.error)}`);
	return json;
}

const iso = (ms) => (typeof ms === 'number' ? new Date(ms).toISOString() : null);

async function fetchLayer(spec) {
	const url = `${ORG}/${spec.service}/FeatureServer/${spec.layer}`;
	const meta = await getJson(`${url}?f=json`);
	const features = [];
	const pageSize = meta.maxRecordCount || 1000;
	for (let offset = 0; ; offset += pageSize) {
		const body = new URLSearchParams({
			where: spec.where ?? '1=1',
			outFields: spec.outFields ?? '*',
			outSR: '4326',
			orderByFields: 'OBJECTID',
			resultOffset: String(offset),
			resultRecordCount: String(pageSize),
			f: 'geojson'
		});
		const page = await getJson(`${url}/query`, { method: 'POST', body });
		features.push(...page.features);
		const more = page.exceededTransferLimit || page.properties?.exceededTransferLimit;
		if (!more || page.features.length === 0) break;
	}
	return {
		meta: {
			name: spec.name,
			title: meta.name,
			url,
			geometryType: meta.geometryType,
			where: spec.where ?? '1=1',
			outFields: spec.outFields ?? '*',
			featureCount: features.length,
			dataLastEditDate: iso(meta.editingInfo?.dataLastEditDate),
			schemaLastEditDate: iso(meta.editingInfo?.schemaLastEditDate),
			fields: (meta.fields ?? []).map((field) => ({
				name: field.name,
				type: field.type,
				codedValues: field.domain?.codedValues?.map((value) => value.name)
			}))
		},
		collection: { type: 'FeatureCollection', features }
	};
}

// Web Mercator (EPSG:3857) -> WGS 84.
function toWgs84([x, y]) {
	const lng = (x / 6378137) * (180 / Math.PI);
	const lat = (2 * Math.atan(Math.exp(y / 6378137)) - Math.PI / 2) * (180 / Math.PI);
	return [Number(lng.toFixed(9)), Number(lat.toFixed(9))];
}

/**
 * The official web map draws temporary closures as sketch layers (a rectangle and
 * a text label per closure). They carry no dates; the web map's own modified time
 * is the only timestamp available.
 */
async function fetchClosures() {
	const itemUrl = `https://www.arcgis.com/sharing/rest/content/items/${WEB_MAP_ID}`;
	const item = await getJson(`${itemUrl}?f=json`);
	const data = await getJson(`${itemUrl}/data?f=json`);
	const features = [];
	for (const layer of data.operationalLayers ?? []) {
		if (!/closure/i.test(layer.title ?? '') || !layer.featureCollection) continue;
		if (layer.visibility === false) continue;
		const texts = new Map();
		for (const sub of layer.featureCollection.layers ?? []) {
			for (const feature of sub.featureSet?.features ?? []) {
				const text = feature.symbol?.text;
				const title = String(feature.attributes?.title ?? '');
				if (text) texts.set(title.replace(/\s*Text$/i, ''), text.replace(/\s+/g, ' ').trim());
			}
		}
		for (const sub of layer.featureCollection.layers ?? []) {
			for (const feature of sub.featureSet?.features ?? []) {
				const rings = feature.geometry?.rings;
				if (!rings) continue;
				const title = String(feature.attributes?.title ?? '');
				const label = title.replace(/\s*Rectangle$/i, '');
				features.push({
					type: 'Feature',
					properties: {
						webMapLayer: layer.title,
						title,
						label,
						text: texts.get(label) ?? null
					},
					geometry: { type: 'Polygon', coordinates: rings.map((ring) => ring.map(toWgs84)) }
				});
			}
		}
	}
	return {
		meta: {
			name: 'GW_WEBMAP_CLOSURES',
			title: 'Temporary closure sketches in the "Gopher Way Non-Schematic" web map',
			url: itemUrl,
			webMapTitle: item.title,
			webMapModified: iso(item.modified),
			featureCount: features.length
		},
		collection: { type: 'FeatureCollection', features }
	};
}

await mkdir(OUT, { recursive: true });
const retrievedAt = new Date().toISOString();
const onlyArg = process.argv.indexOf('--only');
const only = onlyArg === -1 ? null : new Set(process.argv[onlyArg + 1]?.split(',').filter(Boolean));
const specs = [...LAYERS, 'closures'];
const nameOf = (spec) => (spec === 'closures' ? 'GW_WEBMAP_CLOSURES' : spec.name);
if (only) {
	const unknown = [...only].filter((name) => !specs.some((spec) => nameOf(spec) === name));
	if (only.size === 0 || unknown.length) throw new Error(`--only: unknown layer(s) ${unknown.join(', ')}`);
}

const index = only
	? JSON.parse(await readFile(new URL('index.json', OUT), 'utf8'))
	: {
			retrievedAt,
			organization: ORG,
			webMap: `https://www.arcgis.com/home/item.html?id=${WEB_MAP_ID}`,
			experience: `https://experience.arcgis.com/experience/${EXPERIENCE_ID}/`,
			layers: []
		};
const fetched = new Map();
for (const spec of specs) {
	if (only && !only.has(nameOf(spec))) continue;
	const { meta, collection } = spec === 'closures' ? await fetchClosures() : await fetchLayer(spec);
	await writeFile(new URL(`${meta.name}.geojson`, OUT), JSON.stringify(collection) + '\n');
	fetched.set(meta.name, only ? { ...meta, retrievedAt } : meta);
	console.log(`${meta.name}: ${meta.featureCount}`);
}
// Keep the order of LAYERS; layers not fetched this time keep their old entries.
const old = new Map(index.layers.map((layer) => [layer.name, layer]));
index.layers = specs.map(nameOf).flatMap((name) => fetched.get(name) ?? old.get(name) ?? []);

await writeFile(new URL('index.json', OUT), JSON.stringify(index, null, '\t') + '\n');
console.log(`wrote ${fetched.size} layer(s) to data/sources/arcgis/ (${retrievedAt})`);
