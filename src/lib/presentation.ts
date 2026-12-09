// Text and colours of CampusMap, so an app can translate the map and match its own brand.
//
// Defaults reproduce the original English text and the UMN maroon and gold. Hosts pass
// partial overrides (`labels`, `theme`); `resolveLabels` / `resolveTheme` fill in the rest.
import type { PlannedLegMode, RouteTransition } from './routing/hybrid-types.js';
import { DEFAULT_NETWORK_NAME } from './routing/format.js';

/** Every piece of text CampusMap shows or reads out. */
export interface CampusMapLabels {
	/** Shown while the base map loads. */
	loadingMap: string;
	/** Accessible name of the zoom buttons group. */
	zoomControls: string;
	zoomIn: string;
	zoomOut: string;
	/** Accessible name of the map mode button group. */
	mapMode: string;
	/** Mode button, while the campus map is shown. */
	showGopherWay: string;
	/** Mode button, while the Gopher Way map is shown. */
	showCampusMap: string;
	/** Mode button tooltip when no Gopher Way data is configured. */
	gopherWayUnavailable: string;
	/** Badge shown in Gopher Way mode. */
	gopherWayMode: string;
	gopherWayLoading: string;
	gopherWayError: string;
	/** Accessible name of the legend. */
	legend: string;
	legendBuildings: string;
	legendHallways: string;
	legendRoute: string;
	legendDifferentFloor: string;
	/** Accessible name of the route step list. */
	routeDirections: string;
	/** Total of a route, e.g. `988 m · about 12 min`. */
	routeSummary: (meters: number, minutes: number) => string;
	/** Length of one step; `external` when another routing service planned it. */
	stepLength: (meters: number, external: boolean) => string;
	/** Banner for a route that does not use the Gopher Way at all. */
	externalOnlyRoute: string;
	noRoute: string;
	noRouteFound: string;
	/** Name of each kind of route leg. */
	routeModes: Record<PlannedLegMode, string>;
	/** Name of each kind of floor change or door on a route. */
	transitions: Record<RouteTransition['type'], string>;
	/** Added to a transition name when the floor changes, e.g. ` (floor 1 → 3)`. */
	floorChange: (from: string, to: string) => string;
	closed: string;
	restricted: string;
	/** Start marker title; `name` may be empty. */
	start: (name: string) => string;
	/** Destination marker title; `name` may be empty. */
	destination: (name: string) => string;
	/** Device position tooltip parts. */
	yourPosition: string;
	floor: (floor: string) => string;
	floorUnknown: string;
}

/** `labels` prop: any part of `CampusMapLabels`; the maps of names may be partial too. */
export type CampusMapLabelOverrides = Partial<
	Omit<CampusMapLabels, 'routeModes' | 'transitions'>
> & {
	routeModes?: Partial<CampusMapLabels['routeModes']>;
	transitions?: Partial<CampusMapLabels['transitions']>;
};

/** The original English text. */
export const DEFAULT_LABELS: CampusMapLabels = {
	loadingMap: 'Loading campus map...',
	zoomControls: 'Map zoom controls',
	zoomIn: 'Zoom in',
	zoomOut: 'Zoom out',
	mapMode: 'Map mode',
	showGopherWay: 'Show Gopher Way map',
	showCampusMap: 'Show campus map',
	gopherWayUnavailable: 'Gopher Way data is not configured',
	gopherWayMode: 'Gopher Way mode',
	gopherWayLoading: 'Loading Gopher Way map...',
	gopherWayError: 'The Gopher Way map could not be loaded.',
	legend: 'Gopher Way map legend',
	legendBuildings: 'Connected buildings',
	legendHallways: 'Indoor hallways',
	legendRoute: 'Gopher Way route',
	legendDifferentFloor: 'Different floor',
	routeDirections: 'Route directions',
	routeSummary: (meters, minutes) => `${meters} m · about ${minutes} min`,
	stepLength: (meters, external) => `${meters} m${external ? ' · external' : ''}`,
	externalOnlyRoute: 'This route does not use the Gopher Way indoor network.',
	noRoute: 'No route',
	noRouteFound: 'No route was found.',
	routeModes: {
		'gopher-way': 'Gopher Way',
		'indoor-hallway': 'Indoor hallway',
		entrance: 'Building entrance',
		'outdoor-connector': 'Short outdoor walk',
		'outdoor-walk': 'Outdoor walk',
		stairs: 'Stairs',
		elevator: 'Elevator',
		'floor-transition': 'Floor change'
	},
	transitions: {
		elevator: 'Elevator',
		stairs: 'Stairs',
		'floor-name-change': 'Floor name change',
		'same-building': 'Same-building connection',
		unknown: 'Floor change',
		'enter-building': 'Enter building',
		'exit-building': 'Leave building'
	},
	floorChange: (from, to) => ` (floor ${from} → ${to})`,
	closed: 'Closed',
	restricted: 'Restricted',
	start: (name) => `Start: ${name}`,
	destination: (name) => `Destination: ${name}`,
	yourPosition: 'Your position',
	floor: (floor) => `floor ${floor}`,
	floorUnknown: 'floor unknown'
};

/** Simplified Chinese text, ready to pass as `labels`. */
export const CAMPUS_MAP_LABELS_ZH_CN: CampusMapLabels = {
	loadingMap: '正在加载校园地图…',
	zoomControls: '地图缩放',
	zoomIn: '放大',
	zoomOut: '缩小',
	mapMode: '地图模式',
	showGopherWay: '显示 Gopher Way 地图',
	showCampusMap: '显示校园地图',
	gopherWayUnavailable: '没有配置 Gopher Way 数据',
	gopherWayMode: 'Gopher Way 模式',
	gopherWayLoading: '正在加载 Gopher Way 地图…',
	gopherWayError: 'Gopher Way 地图加载失败。',
	legend: 'Gopher Way 地图图例',
	legendBuildings: '相连建筑',
	legendHallways: '室内走廊',
	legendRoute: 'Gopher Way 路线',
	legendDifferentFloor: '跨楼层',
	routeDirections: '路线步骤',
	routeSummary: (meters, minutes) => `${meters} 米 · 约 ${minutes} 分钟`,
	stepLength: (meters, external) => `${meters} 米${external ? ' · 外部服务' : ''}`,
	externalOnlyRoute: '这条路线没有经过 Gopher Way 室内通道。',
	noRoute: '没有路线',
	noRouteFound: '没有找到路线。',
	routeModes: {
		'gopher-way': 'Gopher Way',
		'indoor-hallway': '室内走廊',
		entrance: '建筑入口',
		'outdoor-connector': '短距离室外步行',
		'outdoor-walk': '室外步行',
		stairs: '楼梯',
		elevator: '电梯',
		'floor-transition': '换楼层'
	},
	transitions: {
		elevator: '电梯',
		stairs: '楼梯',
		'floor-name-change': '楼层名称变化',
		'same-building': '同一建筑内连接',
		unknown: '换楼层',
		'enter-building': '进入建筑',
		'exit-building': '离开建筑'
	},
	floorChange: (from, to) => `（${from} 层 → ${to} 层）`,
	closed: '关闭',
	restricted: '限制通行',
	start: (name) => `起点：${name}`,
	destination: (name) => `终点：${name}`,
	yourPosition: '你的位置',
	floor: (floor) => `${floor} 层`,
	floorUnknown: '楼层未知'
};

/** Puts `name` in place of "Gopher Way" in every piece of text (not in the functions). */
function renameNetwork<T extends object>(labels: T, name: string): T {
	const out: Record<string, unknown> = {};
	for (const [key, value] of Object.entries(labels)) {
		if (typeof value === 'string') out[key] = value.replaceAll(DEFAULT_NETWORK_NAME, name);
		else if (value && typeof value === 'object') out[key] = renameNetwork(value, name);
		else out[key] = value;
	}
	return out as T;
}

/**
 * Fills a partial `labels` prop in with the English defaults. With `networkName`, the
 * text says that name wherever it says "Gopher Way", your own text included.
 */
export function resolveLabels(
	overrides?: CampusMapLabelOverrides | null,
	networkName?: string | null
): CampusMapLabels {
	const merged = overrides
		? {
				...DEFAULT_LABELS,
				...overrides,
				routeModes: { ...DEFAULT_LABELS.routeModes, ...overrides.routeModes },
				transitions: { ...DEFAULT_LABELS.transitions, ...overrides.transitions }
			}
		: DEFAULT_LABELS;
	const name = networkName?.trim();
	return name && name !== DEFAULT_NETWORK_NAME ? renameNetwork(merged, name) : merged;
}

/** Colours of the map shapes and the controls. Any CSS colour works. */
export interface CampusMapTheme {
	/** Buttons, mode badge, Gopher Way routes, selection outline. Default UMN maroon. */
	primary: string;
	/** Text and icons drawn on `primary`. Default white. */
	onPrimary: string;
	/** Connected buildings and the selection highlight. Default UMN gold. */
	accent: string;
	/** Outline of connected buildings. */
	buildingOutline: string;
	/** Fill of indoor hallways. */
	hallwayFill: string;
	/** Outline of indoor hallways. */
	hallwayOutline: string;
	/** Line colour of each kind of route leg. */
	routeModes: Record<PlannedLegMode, string>;
}

/** `theme` prop: any part of `CampusMapTheme`; `routeModes` may be partial too. */
export type CampusMapThemeOverrides = Partial<Omit<CampusMapTheme, 'routeModes'>> & {
	routeModes?: Partial<CampusMapTheme['routeModes']>;
};

/** UMN maroon and gold, as before. */
export const DEFAULT_THEME: CampusMapTheme = {
	primary: '#7a0019',
	onPrimary: '#ffffff',
	accent: '#ffcc33',
	buildingOutline: '#f5a800',
	hallwayFill: '#ffffff',
	hallwayOutline: '#8f8587',
	routeModes: {
		'gopher-way': '#7a0019',
		'indoor-hallway': '#a23b5c',
		entrance: '#6b4fa0',
		'outdoor-connector': '#1d64d8',
		'outdoor-walk': '#1d64d8',
		stairs: '#b45309',
		elevator: '#b45309',
		'floor-transition': '#b45309'
	}
};

/**
 * Fills a partial `theme` prop in with the defaults. A new `primary` also becomes the
 * Gopher Way route colour, unless `routeModes['gopher-way']` is given.
 */
export function resolveTheme(overrides?: CampusMapThemeOverrides | null): CampusMapTheme {
	if (!overrides) return DEFAULT_THEME;
	const primary = overrides.primary ?? DEFAULT_THEME.primary;
	return {
		...DEFAULT_THEME,
		...overrides,
		primary,
		routeModes: {
			...DEFAULT_THEME.routeModes,
			'gopher-way': overrides.primary ?? DEFAULT_THEME.routeModes['gopher-way'],
			...overrides.routeModes
		}
	};
}

/** Escapes text for HTML: Leaflet puts marker and tooltip strings in as HTML. */
export function escapeHtml(text: string): string {
	return text
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}
