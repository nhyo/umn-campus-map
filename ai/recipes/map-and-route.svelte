<!-- task: SvelteKit page with the campus map, the Gopher Way layer and a Gopher Way-first route -->
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import { loadRouteGraph, planHybridRoute, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

	// Load the graph once per page session; clear the cache when loading fails.
	let graphPromise: Promise<RouteGraph> | null = null;
	const getGraph = () =>
		(graphPromise ??= loadRouteGraph().catch((error: unknown) => {
			graphPromise = null;
			throw error;
		}));

	let route = $state<PlannedRoute | null>(null);
	let problem = $state('');

	async function plan() {
		const graph = await getGraph();
		const result = await planHybridRoute({
			graph,
			origin: { buildingId: '01-050' }, // The Barn
			destination: { buildingId: '01-068' } // Centennial Hall
		});
		route = result.status === 'success' ? result : null;
		problem = result.status === 'success' ? '' : (result.reasons ?? [result.error?.message]).join(' ');
	}
</script>

<button onclick={plan}>Plan</button>
{#if problem}<p>{problem}</p>{/if}
{#if route}
	<ul>
		{#each route.warnings as warning (warning.code)}<li>{warning.message}</li>{/each}
	</ul>
{/if}
<div style="height: 70vh">
	<CampusMap variant="fill" gopherWaySources={bundledGopherWaySources} plannedRoute={route} showRouteInstructions />
</div>
