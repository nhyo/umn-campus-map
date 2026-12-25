// Picking places on the map: a click gives the point, and the building footprint under
// it when there is one. Works on any CampusMap through its `onMapReady` prop, whatever
// layers are shown. The site template of campus-map-builder has a JavaScript copy
// (templates/site/src/lib/map-picker.js): keep the two in step.

import type { FeatureCollection, Position } from 'geojson';
import type { LayerGroup } from 'leaflet';
import type { CampusMapReadyContext } from '#lib';

export interface MapPoint {
	lat: number;
	lng: number;
}

export interface MapPins {
	origin?: MapPoint | null;
	destination?: MapPoint | null;
}

export type MapPicker = ReturnType<typeof createMapPicker>;

/** A pointer that moved further than this (px) was dragging the map, not clicking it. */
const DRAG_TOLERANCE = 5;

/** `attach` goes to CampusMap's `onMapReady`. The rest can be called before the map exists. */
export function createMapPicker(color = '#7a0019') {
	let context: Pick<CampusMapReadyContext, 'map' | 'leaflet'> | null = null;
	let layer: LayerGroup | null = null;
	let handler: ((point: MapPoint) => void) | null = null;
	let pins: MapPins = {};

	function update() {
		if (!context || !layer) return;
		context.map.getContainer().style.cursor = handler ? 'crosshair' : '';
		layer.clearLayers();
		for (const [point, letter] of [[pins.origin, 'A'], [pins.destination, 'B']] as const) {
			if (!point) continue;
			context.leaflet
				.marker([point.lat, point.lng], {
					interactive: false,
					keyboard: false,
					icon: context.leaflet.divIcon({
						className: '',
						html: `<span style="display:grid;place-items:center;box-sizing:border-box;width:28px;height:28px;border:2px solid #fff;border-radius:50%;background:${color};color:#fff;font:700 14px system-ui,sans-serif;box-shadow:0 1px 5px rgb(0 0 0 / 45%)">${letter}</span>`,
						iconSize: [28, 28],
						iconAnchor: [14, 14]
					})
				})
				.addTo(layer);
		}
	}

	return {
		attach({ map, leaflet }: Pick<CampusMapReadyContext, 'map' | 'leaflet'>) {
			const container = map.getContainer();
			let downX = 0;
			let downY = 0;
			const onDown = (event: PointerEvent) => {
				downX = event.clientX;
				downY = event.clientY;
			};
			const onClick = (event: MouseEvent) => {
				if (!handler) return;
				// Links such as the map credit keep working.
				if (event.target instanceof Element && event.target.closest('.leaflet-control-container')) return;
				// Capture phase: Leaflet and the shapes on the map never see this click, so
				// picking a place does not also select the building or route under it.
				event.stopPropagation();
				// The second click of a double click must not pick the other end as well.
				if (event.detail !== 1) return;
				if (Math.hypot(event.clientX - downX, event.clientY - downY) > DRAG_TOLERANCE) return;
				const { lat, lng } = map.mouseEventToLatLng(event);
				handler({ lat, lng });
			};
			container.addEventListener('pointerdown', onDown, true);
			container.addEventListener('click', onClick, true);
			context = { map, leaflet };
			layer = leaflet.layerGroup().addTo(map);
			update();
			return () => {
				container.removeEventListener('pointerdown', onDown, true);
				container.removeEventListener('click', onClick, true);
				context = null;
				layer = null;
			};
		},
		/** Sends clicks to `next` instead of the map; null gives them back to the map. */
		listen(next: ((point: MapPoint) => void) | null) {
			handler = next;
			update();
		},
		/** Shows the picked places as A and B. */
		showPins(next: MapPins) {
			pins = next;
			update();
		}
	};
}

/** Whether a ring goes around the point (even-odd). */
function inRing(ring: Position[], { lat, lng }: MapPoint): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i];
		const [xj, yj] = ring[j];
		if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

/** Rough size, only for ordering overlapping footprints. */
function extent(ring: Position[]): number {
	const xs = ring.map((p) => p[0]);
	const ys = ring.map((p) => p[1]);
	return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
}

/** Ids of the buildings whose footprint (display file `buildings.geojson`) contains the point, smallest first. */
export function buildingsAt(data: FeatureCollection | null, point: MapPoint): string[] {
	const hits: { id: string; size: number }[] = [];
	for (const feature of data?.features ?? []) {
		const id = feature.properties?.buildingId;
		const geometry = feature.geometry;
		if (!id || !geometry) continue;
		const polygons = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.type === 'MultiPolygon' ? geometry.coordinates : [];
		// Outer ring only: a courtyard counts as its building.
		for (const [outer] of polygons) if (outer && inRing(outer, point)) hits.push({ id, size: extent(outer) });
	}
	return [...new Set(hits.sort((a, b) => a.size - b.size).map((hit) => hit.id))];
}
