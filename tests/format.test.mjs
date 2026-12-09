// Data format 2.x: neutral names on disk, the library's own names in memory, 1.x still read.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { before, describe, it } from 'node:test';
import {
	DEFAULT_NETWORK_NAME,
	buildRouteGraph,
	convertRouteDataFiles,
	getRouteInstructions,
	networkNameOf,
	parseRouteData,
	planGopherWayRoute,
	validateRouteData
} from '../src/lib/routing.ts';
import { buildIndex } from '../src/lib/gopher-way-index.ts';
import { resolveLabels } from '../src/lib/presentation.ts';

const ROUTING = new URL('../src/lib/data/routing/', import.meta.url);
const DISPLAY = new URL('../src/lib/data/gopher-way/', import.meta.url);
const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));

let raw;
/** The same data written in format 1.x (in-memory names, no network name). */
let legacy;
before(async () => {
	const manifest = await readJson(new URL('manifest.json', ROUTING));
	raw = { manifest };
	for (const [key, file] of Object.entries(manifest.files)) raw[key] = await readJson(new URL(file, ROUTING));
	const converted = convertRouteDataFiles(raw, 'read');
	const { network, ...rest } = converted.manifest;
	legacy = { ...converted, manifest: { ...rest, version: '1.0.0' } };
});

describe('routing data names', () => {
	it('the bundled data is 2.x and uses no UMN names', async () => {
		assert.match(raw.manifest.version, /^2\./);
		assert.equal(raw.manifest.network.name, 'Gopher Way');
		for (const part of ['nodes', 'edges', 'accessPoints', 'segmentAttributes', 'buildings', 'outdoorNetwork']) {
			const text = JSON.stringify(raw[part]);
			assert.doesNotMatch(text, /gopher-?way/i, part);
		}
	});

	it('reading 2.x gives the same records as reading 1.x', () => {
		const a = parseRouteData(raw);
		const b = parseRouteData(legacy);
		for (const key of Object.keys(a)) {
			if (key === 'manifest') continue;
			assert.deepEqual(a[key], b[key], key);
		}
		assert.ok(a.nodes.some((n) => n.gopherWay === true));
		assert.ok(a.edges.some((e) => e.mode === 'gopher-way'));
		assert.ok(a.accessPoints.some((p) => p.properties.connectsToGopherWay === true));
	});

	it('write after read gives back the files', () => {
		assert.deepEqual(convertRouteDataFiles(convertRouteDataFiles(raw, 'read'), 'write'), raw);
	});

	it('1.x data still passes the checks', () => {
		assert.deepEqual(validateRouteData(parseRouteData(legacy)).errors, []);
	});
});

describe('network name', () => {
	it('defaults to Gopher Way', () => {
		assert.equal(networkNameOf(legacy), DEFAULT_NETWORK_NAME);
		assert.equal(networkNameOf(raw), 'Gopher Way');
		assert.equal(networkNameOf({ manifest: { network: { name: '  ' } } }), DEFAULT_NETWORK_NAME);
	});

	it('is used in route instructions and messages', () => {
		const data = parseRouteData({ ...raw, manifest: { ...raw.manifest, network: { name: 'Skyway' } } });
		const graph = buildRouteGraph(data);
		const route = planGopherWayRoute(graph, { buildingId: '01-165', floor: '04' }, { buildingId: '01-057' });
		assert.equal(route.status, 'success');
		const text = getRouteInstructions(route, networkNameOf(graph)).join('\n');
		assert.match(text, /Skyway/);
		assert.doesNotMatch(text, /Gopher Way/);
	});

	it('renames the built-in map text', () => {
		const labels = resolveLabels({ loadingMap: 'Loading the Gopher Way...' }, 'Skyway');
		assert.equal(labels.routeModes['gopher-way'], 'Skyway');
		assert.equal(labels.loadingMap, 'Loading the Skyway...');
		assert.equal(resolveLabels(undefined, 'Gopher Way'), resolveLabels());
		assert.equal(labels.floor('04'), resolveLabels().floor('04'));
	});
});

describe('display data properties', () => {
	const files = { buildings: 'buildings', hallways: 'hallways', routes: 'routes', differentLevel: 'different-level' };
	let display;
	before(async () => {
		display = {};
		for (const [key, file] of Object.entries(files)) display[key] = await readJson(new URL(`${file}.geojson`, DISPLAY));
	});
	const strip = (data, keys) =>
		Object.fromEntries(
			Object.entries(data).map(([key, collection]) => [
				key,
				{
					...collection,
					features: collection.features.map((f) => ({
						...f,
						properties: Object.fromEntries(Object.entries(f.properties).filter(([k]) => !keys.includes(k)))
					}))
				}
			])
		);
	// siteBuildingFloor is the raw source value: null when the source field is not there.
	const summary = (built) =>
		JSON.stringify({
			index: { ...built.index, segments: built.index.segments.map((s) => ({ ...s, siteBuildingFloor: undefined })) },
			segments: [...built.segmentFeatures.keys()]
		});
	const all = () => true;

	it('neutral properties and the UMN fields give the same index', () => {
		const neutralOnly = strip(display, ['SITE_BUILDING_FLOOR', 'BLDG_NAME_LABEL', 'OBJECTID']);
		const sourceOnly = strip(display, ['buildingId', 'floor', 'buildingName', 'featureId']);
		const full = summary(buildIndex(display, all));
		assert.equal(summary(buildIndex(neutralOnly, all)), full);
		assert.equal(summary(buildIndex(sourceOnly, all)), full);
	});

	it('floorName and floorOrder name and order the floors', () => {
		const area = (floor, extra) => ({
			type: 'Feature',
			geometry: { type: 'Polygon', coordinates: [[[0, 0], [0, 0.001], [0.001, 0.001], [0, 0]]] },
			properties: { buildingId: 'hall', floor, buildingName: 'Hall', ...extra }
		});
		const fc = (features) => ({ type: 'FeatureCollection', features });
		const built = buildIndex(
			{
				buildings: fc([area('UP', { floorName: 'Upper', floorOrder: 2 }), area('LO', { floorName: 'Lower', floorOrder: 1 })]),
				hallways: fc([]),
				routes: fc([]),
				differentLevel: fc([])
			},
			all
		);
		const hall = built.index.buildings.find((b) => b.id === 'hall');
		assert.equal(hall.name, 'Hall');
		assert.deepEqual(hall.floors.map((f) => [f.code, f.label]), [['LO', 'Lower'], ['UP', 'Upper']]);
	});
});

describe('schematic link limits', () => {
	it('can be set', () => {
		const data = parseRouteData(raw);
		const longest = Math.max(
			...data.edges.filter((e) => e.schematicGeometry && e.mode === 'outdoor-connection').map((e) => e.lengthMeters)
		);
		const report = validateRouteData(data, { maxSchematicLinkMeters: 1, maxSyntheticLinkMeters: 1 });
		assert.ok(longest > 1);
		assert.ok(report.errors.some((e) => e.check === 'schematic-outdoor'));
	});
});
