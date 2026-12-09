// The JSON Schemas of the data format (src/lib/schemas/) against the bundled data.
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';
import Ajv2020 from 'ajv/dist/2020.js';
import { validateRouteData } from '../src/lib/routing/validate.ts';
import { DATA_FORMAT_VERSION } from '../src/lib/routing/format.ts';

const SCHEMAS = new URL('../src/lib/schemas/', import.meta.url);
const DISPLAY = new URL('../src/lib/data/gopher-way/', import.meta.url);
const ROUTING = new URL('../src/lib/data/routing/', import.meta.url);
const BASE = 'https://github.com/nhyo/umn-campus-map/schemas/2/';

const readJson = async (url) => JSON.parse(await readFile(url, 'utf8'));

// strictTuples off: a position may carry an optional altitude after [lng, lat].
const ajv = new Ajv2020({ strict: true, strictTuples: false, allErrors: true, allowUnionTypes: true });
for (const name of await readdir(SCHEMAS)) {
	if (name.endsWith('.schema.json')) ajv.addSchema(await readJson(new URL(name, SCHEMAS)));
}

function check(schemaName, data) {
	const validate = ajv.getSchema(BASE + schemaName);
	assert.ok(validate, `schema ${schemaName} is registered`);
	const ok = validate(data);
	return { ok, errors: (validate.errors ?? []).slice(0, 5) };
}

const display = [
	['buildings.geojson', 'display-areas.schema.json'],
	['hallways.geojson', 'display-areas.schema.json'],
	['routes.geojson', 'display-lines.schema.json'],
	['different-level.geojson', 'display-lines.schema.json']
];

const manifest = await readJson(new URL('manifest.json', ROUTING));
const routing = {
	nodes: 'nodes.schema.json',
	edges: 'edges.schema.json',
	accessPoints: 'access-points.schema.json',
	verticalConnectors: 'vertical-connectors.schema.json',
	segmentAttributes: 'segment-attributes.schema.json',
	routeStatus: 'route-status.schema.json',
	outdoorNetwork: 'outdoor-network.schema.json',
	buildings: 'buildings.schema.json'
};

describe('data format schemas', () => {
	it('compile in strict mode, with one $id each', () => {
		assert.equal(Object.keys(ajv.schemas).filter((id) => id.startsWith(BASE)).length, 12);
	});

	for (const [file, schemaName] of display) {
		it(`accept the bundled ${file}`, async () => {
			const result = check(schemaName, await readJson(new URL(file, DISPLAY)));
			assert.ok(result.ok, JSON.stringify(result.errors, null, 1));
		});
	}

	it('accept the bundled manifest.json', () => {
		const result = check('manifest.schema.json', manifest);
		assert.ok(result.ok, JSON.stringify(result.errors, null, 1));
	});

	for (const [part, schemaName] of Object.entries(routing)) {
		it(`accept the bundled ${part} file`, async () => {
			const result = check(schemaName, await readJson(new URL(manifest.files[part], ROUTING)));
			assert.ok(result.ok, JSON.stringify(result.errors, null, 1));
		});
	}

	it('reject records that break the format', () => {
		const tristate = (value) =>
			check('route-status.schema.json', [
				{ targetType: 'segment', targetId: 'routes:1', status: 'open', source: 'x', updatedAt: '2026-12-01T00:00:00Z', accessible: value }
			]).ok;
		assert.equal(tristate('unknown'), true);
		assert.equal(tristate('yes'), false);

		const line = (properties, coordinates = [[-93.23, 44.97], [-93.231, 44.971]]) =>
			check('display-lines.schema.json', {
				type: 'FeatureCollection',
				features: [{ type: 'Feature', geometry: { type: 'LineString', coordinates }, properties }]
			}).ok;
		const place = { buildingId: 'hall', floor: '1' };
		assert.equal(line({ ...place, featureId: 1 }), true);
		assert.equal(line({ ...place, featureId: 'a-7', floorName: 'Ground', floorOrder: 0 }), true);
		assert.equal(line(place), false, 'featureId is required on lines');
		assert.equal(line({ featureId: 1, floor: '1' }), false, 'a line needs a building');
		assert.equal(line({ featureId: 1, buildingId: 'hall' }), false, 'a line needs a floor');
		assert.equal(line({ OBJECTID: 1, SITE_BUILDING_FLOOR: '01-165-04' }), false, 'source fields alone are not 2.x');
		assert.equal(line({ ...place, featureId: 1 }, [[-93.23, 44.97]]), false, 'a line has two points');
		assert.equal(line({ ...place, featureId: 1 }, [[44.97, -193.23], [44.97, -93.2]]), false, '[lng, lat] order');

		assert.equal(check('manifest.schema.json', { ...manifest, version: '1.0.0' }).ok, false);
		assert.equal(check('manifest.schema.json', { ...manifest, version: '3.0.0' }).ok, false);
		const { network, snapshotCheck, ...rest } = manifest;
		assert.equal(check('manifest.schema.json', rest).ok, false, 'network is required');
		assert.equal(check('manifest.schema.json', { ...rest, network }).ok, true, 'snapshotCheck is optional');
		assert.equal(check('manifest.schema.json', { ...rest, network: { name: '' } }).ok, false);
		assert.equal(check('manifest.schema.json', { ...manifest, generatedAt: '2026-12-03' }).ok, false);
	});
});

describe('validateRouteData: format version and bounds', () => {
	const empty = (version) => ({
		manifest: { ...manifest, version },
		nodes: [],
		edges: [],
		accessPoints: [],
		verticalConnectors: [],
		segmentAttributes: [],
		routeStatus: []
	});
	const issues = (report, check) => [...report.errors, ...report.warnings].filter((i) => i.check === check);

	it('reads the bundled version', () => {
		assert.equal(manifest.version, DATA_FORMAT_VERSION);
		assert.deepEqual(issues(validateRouteData(empty(DATA_FORMAT_VERSION)), 'format-version'), []);
	});

	it('reads 1.x and 2.x, rejects other majors, warns on a newer minor one', () => {
		assert.deepEqual(issues(validateRouteData(empty('1.0.0')), 'format-version'), []);
		assert.deepEqual(issues(validateRouteData(empty('1.9.0')), 'format-version'), []);
		assert.equal(validateRouteData(empty('3.0.0')).errors[0]?.check, 'format-version');
		assert.equal(validateRouteData(empty('0.9.0')).errors[0]?.check, 'format-version');
		assert.equal(validateRouteData(empty('banana')).errors[0]?.check, 'format-version');
		const newer = validateRouteData(empty('2.9.0'));
		assert.equal(newer.ok, true);
		assert.equal(newer.warnings[0]?.check, 'format-version');
	});

	it('checks coordinates against the given bounds', () => {
		const data = empty(DATA_FORMAT_VERSION);
		data.nodes = [{ id: 'n1', type: 'junction', source: 'test', lat: 40.0, lng: -88.2 }];
		assert.equal(issues(validateRouteData(data), 'coordinates').length, 1);
		const bounds = { south: 39.9, west: -88.4, north: 40.2, east: -88.0 };
		assert.equal(issues(validateRouteData(data, { bounds }), 'coordinates').length, 0);
	});
});
