// task: write route steps, warnings, reasons and errors in any language from their data
import {
	formatRouteWarning,
	getRouteDirections,
	type PlannedRoute,
	type RouteDirection
} from 'umn-campus-map/routing';

const floor = (f?: string) => (f ? `Etage ${f}` : 'unbekannte Etage');

// One function per kind; formatRouteDirection(d) gives the English text.
function german(d: RouteDirection): string {
	switch (d.kind) {
		case 'follow-network':
			return `Folge dem ${d.networkName} durch ${d.buildingName ?? d.buildingId} (${floor(d.floor)}), ${Math.round(d.distanceMeters)} m.`;
		case 'take-elevator':
			return `Aufzug in ${d.buildingName}: ${floor(d.fromFloor)} → ${floor(d.toFloor)}.`;
		case 'walk-outdoors':
			return `${Math.round(d.distanceMeters)} m draußen${d.toLabel ? ` bis ${d.toLabel}` : ''}.`;
		case 'provider-text':
			return d.text;
		default:
			return d.kind;
	}
}

declare const route: PlannedRoute;
if (route.status === 'success') {
	for (const step of getRouteDirections(route, 'Gopher Way')) console.log(german(step));
	for (const w of route.warnings) console.log(w.code, w.params, formatRouteWarning(w) === w.message);
} else {
	for (const reason of route.reasonDetails ?? []) console.log(reason.kind);
	console.log(route.error?.code, route.error?.params);
}
