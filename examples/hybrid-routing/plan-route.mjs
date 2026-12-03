// Hybrid route example: building A -> short walk -> Gopher Way entrance C -> Gopher Way
// -> exit D -> short walk -> building B.
//
// Run from the package folder after `npm run build`:
//
//   node examples/hybrid-routing/plan-route.mjs
//   node examples/hybrid-routing/plan-route.mjs 01-050 01-068
//
// In an app, import from 'umn-campus-map/routing' instead of '../../dist/routing.js'.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
	createFallbackOutdoorRoutingProvider,
	createLocalOutdoorRoutingProvider,
	createRemoteOutdoorRoutingProvider,
	getRouteInstructions,
	loadRouteGraph,
	planHybridRoute
} from '../../dist/routing.js';

// Node's fetch cannot read file:// URLs, so the host passes its own `fetch`. In a
// browser app the default `fetch` loads the bundled files.
const fileFetch = async (url) => {
	const text = await readFile(fileURLToPath(url), 'utf8');
	return new Response(text, { headers: { 'content-type': 'application/json' } });
};

const [origin = '01-050', destination = '01-068'] = process.argv.slice(2);
const graph = await loadRouteGraph({ fetch: fileFetch });

// Outdoor providers. The local one walks the bundled OpenStreetMap ways. A remote
// one is only added when the host app has an endpoint and key: the key comes from the
// environment of the app, never from this package.
const providers = [createLocalOutdoorRoutingProvider(graph)];
if (process.env.OUTDOOR_ROUTING_URL) {
	providers.unshift(
		createRemoteOutdoorRoutingProvider({
			providerId: 'my-routing-service',
			endpoint: process.env.OUTDOOR_ROUTING_URL,
			requestMapper: (request, endpoint) => ({
				url: endpoint,
				init: {
					method: 'POST',
					headers: {
						'content-type': 'application/json',
						authorization: `Bearer ${process.env.OUTDOOR_ROUTING_KEY ?? ''}`
					},
					body: JSON.stringify({
						from: [request.origin.lng, request.origin.lat],
						to: [request.destination.lng, request.destination.lat],
						profile: 'walking'
					})
				}
			}),
			// Map the service's answer onto { geometry, distanceMeters, durationSeconds }.
			responseMapper: (body) => ({
				geometry: body.geometry,
				distanceMeters: body.distance,
				durationSeconds: body.duration
			})
		})
	);
}

const route = await planHybridRoute({
	graph,
	origin: { buildingId: origin },
	destination: { buildingId: destination },
	preferences: { maxOutdoorDistanceMeters: 350 },
	providers: { outdoorRouting: createFallbackOutdoorRoutingProvider(providers) }
});

console.log(`Status:   ${route.status}`);
console.log(`Strategy: ${route.routeStrategy}`);
if (route.status === 'success') {
	console.log(
		`Distance: ${Math.round(route.distanceMeters)} m, about ${Math.round(route.estimatedSeconds / 60)} min, ` +
			`${Math.round(route.summary.gopherWayShare * 100)}% Gopher Way`
	);
	console.log('\nLegs:');
	for (const leg of route.legs) {
		console.log(`  ${leg.mode.padEnd(18)} ${String(Math.round(leg.distanceMeters)).padStart(5)} m  ${leg.source}/${leg.providerId}`);
	}
	console.log('\nWarnings:');
	for (const warning of route.warnings) console.log(`  [${warning.severity}] ${warning.message}`);
}
console.log('\nInstructions:');
for (const line of getRouteInstructions(route)) console.log(`  - ${line}`);
for (const reason of route.reasons ?? []) console.log(`  * ${reason}`);
