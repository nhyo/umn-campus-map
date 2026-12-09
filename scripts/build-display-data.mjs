// Adds the neutral properties of data format 2.x to the bundled display data
// (src/lib/data/gopher-way/*.geojson): buildingId, floor, buildingName and, on lines,
// featureId. They are read from the UMN ArcGIS fields SITE_BUILDING_FLOOR,
// BLDG_NAME_LABEL and OBJECTID, which stay in the files (the routing build compares
// them with the official layers). Running it again changes nothing.
//
// Usage: npm run data:display:build   (after replacing a snapshot file)

import { readFile, writeFile } from 'node:fs/promises';
import { parseLocation } from '../src/lib/gopher-way-index.ts';

const DIR = new URL('../src/lib/data/gopher-way/', import.meta.url);
const FILES = [
	['buildings.geojson', false],
	['hallways.geojson', false],
	['routes.geojson', true],
	['different-level.geojson', true]
];
const NEUTRAL = ['buildingId', 'floor', 'buildingName', 'featureId'];

for (const [name, lines] of FILES) {
	const url = new URL(name, DIR);
	const text = await readFile(url, 'utf8');
	const data = JSON.parse(text);
	let missing = 0;
	for (const feature of data.features) {
		const original = Object.fromEntries(
			Object.entries(feature.properties ?? {}).filter(([key]) => !NEUTRAL.includes(key))
		);
		const location = parseLocation(original.SITE_BUILDING_FLOOR, original.BLDG_NAME_LABEL);
		if (!location.buildingId) missing++;
		const label = typeof original.BLDG_NAME_LABEL === 'string' ? original.BLDG_NAME_LABEL.trim() : '';
		feature.properties = {
			...(location.buildingId ? { buildingId: location.buildingId, floor: location.floor } : {}),
			...(label ? { buildingName: label } : {}),
			...(lines && typeof original.OBJECTID === 'number' ? { featureId: original.OBJECTID } : {}),
			...original
		};
	}
	// Same layout as the source snapshots: compact, no trailing newline.
	await writeFile(url, JSON.stringify(data));
	console.log(`${name}: ${data.features.length} features${missing ? `, ${missing} without a building` : ''}`);
}
