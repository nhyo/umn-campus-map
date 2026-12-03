// Validates src/lib/data/routing/ with the same checks the package exports
// (src/lib/routing/validate.ts), plus the segment ids of the bundled Gopher Way
// GeoJSON. Exits with status 1 when any check fails.
//
// Usage: node scripts/validate-routing-data.mjs [--verbose]
// Needs Node 22.18+ / 23.6+ (runs the TypeScript sources directly).

import { readFile } from 'node:fs/promises';
import { parseRouteData } from '../src/lib/routing/parse.ts';
import { validateRouteData } from '../src/lib/routing/validate.ts';

const ROOT = new URL('../', import.meta.url);
const DATA = new URL('src/lib/data/routing/', ROOT);
const GW = new URL('src/lib/data/gopher-way/', ROOT);
const verbose = process.argv.includes('--verbose');

const read = async (url) => JSON.parse(await readFile(url, 'utf8'));
const manifest = await read(new URL('manifest.json', DATA));
const raw = { manifest };
for (const [key, file] of Object.entries(manifest.files)) raw[key] = await read(new URL(file, DATA));

const knownSegmentIds = [];
for (const [layer, file] of [
	['routes', 'routes.geojson'],
	['differentLevel', 'different-level.geojson']
]) {
	for (const feature of (await read(new URL(file, GW))).features) {
		knownSegmentIds.push(`${layer}:${feature.properties.OBJECTID}`);
	}
}

const data = parseRouteData(raw);
const report = validateRouteData(data, { knownSegmentIds });

console.log(`routing data ${manifest.version}, generated ${manifest.generatedAt}`);
console.log(
	`nodes ${data.nodes.length}, edges ${data.edges.length}, access points ${data.accessPoints.length}, ` +
		`vertical connectors ${data.verticalConnectors.length}, segments ${data.segmentAttributes.length}, ` +
		`status records ${data.routeStatus.length}`
);
console.log('\nchecks:');
for (const [check, n] of Object.entries(report.checked)) {
	const failed = report.errors.filter((e) => e.check === check).length;
	console.log(`  ${failed ? 'FAIL' : 'ok  '} ${check.padEnd(26)} ${String(n).padStart(6)} checked${failed ? `, ${failed} errors` : ''}`);
}

const group = (issues) =>
	issues.reduce((acc, issue) => {
		(acc[issue.check] ??= []).push(issue);
		return acc;
	}, {});

if (report.warnings.length) {
	console.log(`\nwarnings (${report.warnings.length}):`);
	for (const [check, issues] of Object.entries(group(report.warnings))) {
		console.log(`  ${check}: ${issues.length}`);
		for (const issue of issues.slice(0, verbose ? issues.length : 3)) {
			console.log(`    - ${issue.id ? `${issue.id}: ` : ''}${issue.message}`);
		}
	}
}

if (report.errors.length) {
	console.log(`\nerrors (${report.errors.length}):`);
	for (const issue of report.errors.slice(0, verbose ? report.errors.length : 50)) {
		console.log(`  [${issue.check}] ${issue.id ? `${issue.id}: ` : ''}${issue.message}`);
	}
	process.exitCode = 1;
} else {
	console.log('\nall checks passed');
}
