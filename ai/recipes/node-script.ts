// task: plan in Node (a script, a test or a server), reading the bundled files from disk
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { getRouteInstructions, loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

// Bundled sources are file:// URLs in Node; Node's fetch cannot read them.
const fileFetch: typeof fetch = async (input) => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	return new Response(await readFile(fileURLToPath(url), 'utf8'), { headers: { 'content-type': 'application/json' } });
};

// Load once at start-up, never per request.
const graph = await loadRouteGraph({ fetch: fileFetch });
const route = await planHybridRoute({ graph, origin: { buildingId: '01-165', floor: '04' }, destination: { buildingId: '01-165', floor: '02' } });
console.log(getRouteInstructions(route)); // [ 'Take the elevator in Keller Hall from floor 04 to floor 02.' ]
