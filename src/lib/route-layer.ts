// Drawing of planned routes on the Leaflet map of CampusMap.
//
// Kept apart from the component: CampusMap only creates the panes and layer groups and
// calls these functions when the route props change. Leaflet is passed in, because it is
// only imported in the browser.
import type { LatLngBounds, Layer, LayerGroup, PathOptions } from 'leaflet';
import type {
	DevicePosition,
	PlannedLegMode,
	PlannedRoute,
	PlannedRouteLeg,
	RouteTransition
} from './routing/hybrid-types.js';
import {
	DEFAULT_LABELS,
	DEFAULT_THEME,
	escapeHtml,
	type CampusMapLabels,
	type CampusMapTheme
} from './presentation.js';

type Leaflet = typeof import('leaflet');

/** Default line colour per leg mode. Outdoor legs are blue, indoor legs maroon / purple. */
export const ROUTE_MODE_COLORS: Record<PlannedLegMode, string> = DEFAULT_THEME.routeModes;

/** Default (English) short labels used by the legend and the instruction box. */
export const ROUTE_MODE_LABELS: Record<PlannedLegMode, string> = DEFAULT_LABELS.routeModes;

const CLOSED_COLOR = '#d1001f';
const RESTRICTED_COLOR = '#e07800';
const ALTERNATIVE_COLOR = '#6b6567';

/** Text and colours the route is drawn with. */
export interface RouteLayerLook {
	labels: CampusMapLabels;
	theme: CampusMapTheme;
}

const DEFAULT_LOOK: RouteLayerLook = { labels: DEFAULT_LABELS, theme: DEFAULT_THEME };

export interface RouteLayerHandlers {
	onEdgeClick?: (edgeId: string, leg: PlannedRouteLeg, legIndex: number) => void;
	onNodeClick?: (nodeId: string) => void;
}

function legStyle(leg: PlannedRouteLeg, theme: CampusMapTheme): PathOptions {
	const color = theme.routeModes[leg.mode];
	const outdoor = leg.mode === 'outdoor-connector' || leg.mode === 'outdoor-walk';
	return {
		color,
		weight: leg.mode === 'gopher-way' ? 7 : outdoor ? 6 : 5,
		opacity: 0.95,
		lineCap: 'round',
		lineJoin: 'round',
		// External legs are dashed: they come from another routing service.
		dashArray: leg.source === 'external' ? '10 8' : outdoor ? '1 10' : undefined
	};
}

function markerIcon(L: Leaflet, text: string, className: string, title: string) {
	return L.divIcon({
		className: `campus-route-marker ${className}`,
		html: `<span aria-hidden="true">${text}</span><span class="campus-route-sr">${escapeHtml(title)}</span>`,
		iconSize: [28, 28],
		iconAnchor: [14, 14]
	});
}

function transitionIcon(L: Leaflet, transition: RouteTransition, labels: CampusMapLabels) {
	const name = labels.transitions;
	switch (transition.type) {
		case 'elevator':
			return markerIcon(L, '⇅', 'campus-route-transition', name.elevator);
		case 'stairs':
			return markerIcon(L, '▟', 'campus-route-transition', name.stairs);
		case 'enter-building':
			return markerIcon(L, '→', 'campus-route-door', name['enter-building']);
		case 'exit-building':
			return markerIcon(L, '←', 'campus-route-door', name['exit-building']);
		default:
			return markerIcon(L, '↕', 'campus-route-transition', name.unknown);
	}
}

function transitionTitle(transition: RouteTransition, labels: CampusMapLabels): string {
	const floors =
		transition.fromFloor && transition.toFloor && transition.fromFloor !== transition.toFloor
			? labels.floorChange(transition.fromFloor, transition.toFloor)
			: '';
	return labels.transitions[transition.type] + floors;
}

/** Draws other route options under the main route. */
export function drawRouteAlternatives(L: Leaflet, group: LayerGroup, routes: PlannedRoute[]) {
	group.clearLayers();
	for (const route of routes) {
		if (route.status !== 'success') continue;
		L.geoJSON(route.geometry, {
			pane: 'campusRouteAlternatives',
			interactive: false,
			style: { color: ALTERNATIVE_COLOR, weight: 5, opacity: 0.55, dashArray: '8 10', lineCap: 'round' }
		}).addTo(group);
	}
}

/**
 * Draws a planned route: a white casing, one line per leg in the colour of its mode,
 * closed / restricted segments on top, the active edges, transition icons and A / B
 * markers. Returns the bounds of the route, or null when nothing was drawn.
 */
export function drawPlannedRoute(
	L: Leaflet,
	group: LayerGroup,
	route: PlannedRoute | null | undefined,
	activeEdgeIds: Iterable<string> | null | undefined,
	handlers: RouteLayerHandlers,
	look: RouteLayerLook = DEFAULT_LOOK
): LatLngBounds | null {
	const { labels, theme } = look;
	group.clearLayers();
	if (!route || route.status !== 'success' || !route.legs.length) return null;

	const pane = 'campusRoute';
	const bounds = L.latLngBounds([]);
	const active = new Set(activeEdgeIds ?? []);
	const add = (layer: Layer & { getBounds?: () => LatLngBounds }) => {
		layer.addTo(group);
		const b = layer.getBounds?.();
		if (b?.isValid()) bounds.extend(b);
	};

	// Casing so the route stays readable over the base map and the Gopher Way layer.
	add(
		L.geoJSON(route.geometry, {
			pane,
			interactive: false,
			style: { color: '#ffffff', weight: 11, opacity: 0.9, lineCap: 'round', lineJoin: 'round' }
		})
	);

	route.legs.forEach((leg, legIndex) => {
		const parts = leg.segments.length ? leg.segments : [{ edgeId: '', geometry: leg.geometry, status: leg.status }];
		const style = legStyle(leg, theme);
		for (const part of parts) {
			if (part.edgeId && active.has(part.edgeId)) {
				add(
					L.geoJSON(part.geometry, {
						pane,
						interactive: false,
						style: { color: theme.accent, weight: 15, opacity: 0.95, lineCap: 'round' }
					})
				);
			}
			const line = L.geoJSON(part.geometry, { pane, style, interactive: !!(part.edgeId && handlers.onEdgeClick) });
			if (part.edgeId && handlers.onEdgeClick) {
				const edgeId = part.edgeId;
				line.on('click', (event) => {
					L.DomEvent.stop(event);
					handlers.onEdgeClick?.(edgeId, leg, legIndex);
				});
			}
			const status =
				part.status === 'closed' ? labels.closed : part.status === 'restricted' ? labels.restricted : '';
			// Tooltip strings are HTML in Leaflet: escape them.
			line.bindTooltip(
				escapeHtml(
					`${labels.routeModes[leg.mode]}${leg.source === 'external' ? ` (${leg.providerId})` : ''}${status ? ` · ${status}` : ''}`
				),
				{ sticky: true }
			);
			add(line);
			if (part.status === 'closed' || part.status === 'restricted') {
				add(
					L.geoJSON(part.geometry, {
						pane,
						interactive: false,
						style: {
							color: part.status === 'closed' ? CLOSED_COLOR : RESTRICTED_COLOR,
							weight: 4,
							opacity: 1,
							dashArray: '4 6'
						}
					})
				);
			}
		}
	});

	for (const transition of route.transitions) {
		if (transition.type === 'same-building' || transition.type === 'floor-name-change') continue;
		const marker = L.marker([transition.lat, transition.lng], {
			icon: transitionIcon(L, transition, labels),
			title: transitionTitle(transition, labels),
			keyboard: false,
			interactive: true
		});
		marker.bindTooltip(escapeHtml(transitionTitle(transition, labels)));
		if (transition.nodeId && handlers.onNodeClick) {
			const nodeId = transition.nodeId;
			marker.on('click', (event) => {
				L.DomEvent.stop(event);
				handlers.onNodeClick?.(nodeId);
			});
		}
		marker.addTo(group);
	}

	const first = route.legs[0].from;
	const last = route.legs[route.legs.length - 1].to;
	for (const [point, text, className, title] of [
		[first, 'A', 'campus-route-start', labels.start(first.label ?? '')],
		[last, 'B', 'campus-route-end', labels.destination(last.label ?? '')]
	] as const) {
		const marker = L.marker([point.lat, point.lng], {
			icon: markerIcon(L, text, className, title),
			title,
			zIndexOffset: 1000
		});
		if (point.nodeId && handlers.onNodeClick) {
			const nodeId = point.nodeId;
			marker.on('click', (event) => {
				L.DomEvent.stop(event);
				handlers.onNodeClick?.(nodeId);
			});
		}
		marker.addTo(group);
		bounds.extend([point.lat, point.lng]);
	}

	return bounds.isValid() ? bounds : null;
}

/** Device position: a dot, plus the accuracy circle when the accuracy is known. */
export function drawDevicePosition(
	L: Leaflet,
	group: LayerGroup,
	position: DevicePosition | null | undefined,
	labels: CampusMapLabels = DEFAULT_LABELS
) {
	group.clearLayers();
	if (!position || !Number.isFinite(position.lat) || !Number.isFinite(position.lng)) return;
	const center: [number, number] = [position.lat, position.lng];
	if (position.accuracyMeters && position.accuracyMeters > 0) {
		L.circle(center, {
			pane: 'campusPosition',
			radius: position.accuracyMeters,
			interactive: false,
			color: '#1d64d8',
			weight: 1,
			fillColor: '#1d64d8',
			fillOpacity: 0.12
		}).addTo(group);
	}
	const label = [
		labels.yourPosition,
		position.floor ? labels.floor(position.floor) : labels.floorUnknown,
		position.accuracyMeters ? `±${Math.round(position.accuracyMeters)} m` : ''
	]
		.filter(Boolean)
		.join(' · ');
	L.circleMarker(center, {
		pane: 'campusPosition',
		radius: 8,
		color: '#ffffff',
		weight: 3,
		fillColor: '#1d64d8',
		fillOpacity: 1
	})
		.bindTooltip(escapeHtml(label))
		.addTo(group);
}
