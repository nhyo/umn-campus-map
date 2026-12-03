<!--
	Svelte usage example: plan a hybrid route and draw it on CampusMap.
	Copy into a SvelteKit app that depends on umn-campus-map.
-->
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import {
		createFallbackRoutePlanner,
		matchPositionToRoute,
		type DevicePosition,
		type PlannedRoute,
		type RouteMatch
	} from 'umn-campus-map/routing';

	// One planner per app: it loads and caches the routing graph on first use.
	const planner = createFallbackRoutePlanner({
		preferences: { maxOutdoorDistanceMeters: 350 }
	});

	let route = $state.raw<PlannedRoute | null>(null);
	let position = $state.raw<DevicePosition | null>(null);
	let match = $state.raw<RouteMatch | null>(null);
	let activeEdges = $state<string[]>([]);

	async function plan() {
		// The Barn (no Gopher Way) -> Centennial Hall (no Gopher Way): the planner walks
		// to the nearest Gopher Way entrance, follows the Gopher Way, then walks out.
		route = await planner.plan({
			origin: { buildingId: '01-050' },
			destination: { buildingId: '01-068' }
		});
	}

	function watchPosition() {
		navigator.geolocation.watchPosition(async (event) => {
			position = {
				lat: event.coords.latitude,
				lng: event.coords.longitude,
				accuracyMeters: event.coords.accuracy
			};
			if (route?.status === 'success') {
				match = matchPositionToRoute(await planner.graph(), position, route);
				activeEdges = match.nearestEdgeId ? [match.nearestEdgeId] : [];
			}
		});
	}
</script>

<button onclick={plan}>Plan The Barn → Centennial Hall</button>
<button onclick={watchPosition}>Follow my position</button>
{#if match?.shouldReroute}<p>You left the route. <button onclick={plan}>Plan again</button></p>{/if}

<div style="height: 70vh">
	<CampusMap
		variant="fill"
		gopherWaySources={bundledGopherWaySources}
		gopherWayMode
		plannedRoute={route}
		currentPosition={position}
		activeRouteEdgeIds={activeEdges}
		showRouteInstructions
		onRouteEdgeClick={(edgeId, leg) => console.log('clicked', edgeId, leg.mode)}
		onRouteRendered={(drawn) => console.log('route drawn', drawn?.id)}
	/>
</div>
