// Downloads the outdoor walking network for the Twin Cities campus from
// OpenStreetMap (Overpass API) and writes a compact snapshot to
// data/sources/osm/ways.json. Data © OpenStreetMap contributors, ODbL.
//
// Every `highway=*` way is kept except roads people cannot walk on (motorways and
// trunk roads) and features that are not built roads. Building entrances
// (`entrance=*` nodes) are kept too. Tags are reduced to the few the build uses.
//
// Usage: node scripts/fetch-osm-ways.mjs
//   then: node scripts/build-routing-data.mjs

import { mkdir, writeFile } from 'node:fs/promises';

const ENDPOINT = 'https://overpass-api.de/api/interpreter';
/** south, west, north, east: same box as the map (CampusMap.svelte). */
const BBOX = [44.958, -93.262, 44.996, -93.16];
const EXCLUDED = [
	'motorway',
	'motorway_link',
	'trunk',
	'trunk_link',
	'construction',
	'proposed',
	'raceway',
	'bus_guideway',
	'abandoned',
	'platform',
	'corridor'
];
const KEEP_WAY_TAGS = ['highway', 'footway', 'name', 'access', 'foot', 'service'];
const OUT = new URL('../data/sources/osm/', import.meta.url);

const box = BBOX.join(',');
const query = `[out:json][timeout:180];
(
  way["highway"]["highway"!~"^(${EXCLUDED.join('|')})$"](${box});
  node["entrance"](${box});
);
out body;
>;
out skel qt;`;

const response = await fetch(ENDPOINT, {
	method: 'POST',
	headers: { 'User-Agent': 'umn-campus-map data build' },
	body: new URLSearchParams({ data: query })
});
if (!response.ok) throw new Error(`Overpass: HTTP ${response.status}`);
const data = await response.json();

const pick = (tags, keys) =>
	Object.fromEntries(keys.filter((key) => tags?.[key] !== undefined).map((key) => [key, tags[key]]));

const nodes = new Map();
const entrances = [];
const ways = [];
for (const element of data.elements) {
	if (element.type === 'node') {
		nodes.set(element.id, [Number(element.lon.toFixed(7)), Number(element.lat.toFixed(7))]);
		if (element.tags?.entrance) {
			entrances.push({
				id: element.id,
				entrance: element.tags.entrance,
				...pick(element.tags, ['name', 'wheelchair', 'access', 'door', 'automatic_door', 'ref'])
			});
		}
	} else if (element.type === 'way') {
		ways.push({ id: element.id, nodes: element.nodes, tags: pick(element.tags, KEEP_WAY_TAGS) });
	}
}

const used = new Set([...ways.flatMap((way) => way.nodes), ...entrances.map((e) => e.id)]);
const snapshot = {
	source: 'OpenStreetMap (Overpass API)',
	license: 'ODbL 1.0, © OpenStreetMap contributors',
	endpoint: ENDPOINT,
	bbox: BBOX,
	excludedHighway: EXCLUDED,
	osmBase: data.osm3s?.timestamp_osm_base ?? null,
	retrievedAt: new Date().toISOString(),
	nodes: Object.fromEntries([...nodes].filter(([id]) => used.has(id))),
	ways,
	entrances
};

await mkdir(OUT, { recursive: true });
await writeFile(new URL('ways.json', OUT), JSON.stringify(snapshot) + '\n');
console.log(
	`ways ${ways.length}, nodes ${Object.keys(snapshot.nodes).length}, entrances ${entrances.length}, OSM base ${snapshot.osmBase}`
);
