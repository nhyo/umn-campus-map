<!-- task: Chinese UI - map text, route steps, warnings and failure reasons in Chinese -->
<script lang="ts">
	import { CAMPUS_MAP_LABELS_ZH_CN, CampusMap, directionText, failedRouteLines } from 'umn-campus-map';
	import type { PlannedRoute, RouteWarning } from 'umn-campus-map/routing';

	let { route }: { route: PlannedRoute } = $props();
	const labels = CAMPUS_MAP_LABELS_ZH_CN;

	// Warnings have no labels in CampusMap: write them per code (params hold the values).
	const warningText = (w: RouteWarning): string => {
		switch (w.code) {
			case 'snap-distance':
				return `有 ${Math.round(w.params?.distanceMeters ?? 0)} 米未规划`;
			case 'no-gopher-way':
				return `这条路线不经过 ${w.params?.networkName}`;
			default:
				return w.code;
		}
	};
	const steps = $derived(
		route.status === 'success'
			? route.legs.flatMap((leg) => leg.directions?.map((d) => directionText(labels, d)) ?? leg.instructions)
			: failedRouteLines(labels, route)
	);
</script>

<ol>{#each steps as step, i (i)}<li>{step}</li>{/each}</ol>
<ul>{#each route.warnings as w (w.code)}<li>{warningText(w)}</li>{/each}</ul>
<div style="height: 60vh">
	<CampusMap variant="fill" {labels} plannedRoute={route.status === 'success' ? route : null} showRouteInstructions />
</div>
