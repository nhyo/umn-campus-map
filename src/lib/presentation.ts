// Text and colours of CampusMap, so an app can translate the map and match its own brand.
//
// Defaults reproduce the original English text and the UMN maroon and gold. Hosts pass
// partial overrides (`labels`, `theme`); `resolveLabels` / `resolveTheme` fill in the rest.
import type {
	PlannedLegMode,
	PlannedRoute,
	RouteDirection,
	RouteErrorCode,
	RouteErrorParams,
	RouteFailureReason,
	RouteTransition
} from './routing/hybrid-types.js';
import { DEFAULT_NETWORK_NAME } from './routing/format.js';
import { formatRouteDirection, formatRouteError, formatRouteFailureReason } from './routing/text.js';

/** Text of each kind of route step, from its data (`PlannedRouteLeg.directions`). */
export type CampusMapDirectionLabels = {
	[K in RouteDirection['kind']]: (direction: Extract<RouteDirection, { kind: K }>, labels: CampusMapLabels) => string;
};

/** Text of each kind of reason why no route was found (`PlannedRoute.reasonDetails`). */
export type CampusMapFailureReasonLabels = {
	[K in RouteFailureReason['kind']]: (reason: Extract<RouteFailureReason, { kind: K }>, labels: CampusMapLabels) => string;
};

/** Text of each error code (`PlannedRoute.error`), without the endpoint in front. */
export type CampusMapRouteErrorLabels = Record<RouteErrorCode, (params: RouteErrorParams, labels: CampusMapLabels) => string>;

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
	/** Route steps. A leg without `directions` (from your own provider) shows its `instructions`. */
	directions: CampusMapDirectionLabels;
	/** Why no route was found. */
	failureReasons: CampusMapFailureReasonLabels;
	/** Errors of a route that could not be planned (shown when it has no reasons). */
	routeErrors: CampusMapRouteErrorLabels;
	/** Names of the endpoints, for an error about one of them. */
	endpointNames: { origin: string; destination: string; waypoint: (index: number) => string };
	/** An error about one endpoint, e.g. `origin: No building 99-999 in the routing data.` */
	errorAt: (endpoint: string, text: string) => string;
}

/** `labels` prop: any part of `CampusMapLabels`; the maps of names may be partial too. */
export type CampusMapLabelOverrides = Partial<
	Omit<CampusMapLabels, 'routeModes' | 'transitions' | 'directions' | 'failureReasons' | 'routeErrors' | 'endpointNames'>
> & {
	routeModes?: Partial<CampusMapLabels['routeModes']>;
	transitions?: Partial<CampusMapLabels['transitions']>;
	directions?: Partial<CampusMapDirectionLabels>;
	failureReasons?: Partial<CampusMapFailureReasonLabels>;
	routeErrors?: Partial<CampusMapRouteErrorLabels>;
	endpointNames?: Partial<CampusMapLabels['endpointNames']>;
};

const DIRECTION_KINDS: RouteDirection['kind'][] = [
	'follow-network',
	'walk-indoors',
	'take-elevator',
	'take-stairs',
	'floor-name-change',
	'change-floor-in-building',
	'change-floor-unverified',
	'enter-building',
	'exit-building',
	'walk-outdoors',
	'provider-text',
	'not-using-network'
];
const REASON_KINDS: RouteFailureReason['kind'][] = [
	'no-entrance-in-reach',
	'connectors-not-allowed',
	'full-fallback-not-allowed',
	'route-if-relaxed'
];
const ERROR_CODES: RouteErrorCode[] = [
	'unknown-node',
	'unknown-access-point',
	'access-point-not-in-graph',
	'unknown-building',
	'floor-not-in-network',
	'building-has-no-entrance',
	'point-off-network',
	'empty-endpoint',
	'invalid-endpoint',
	'no-route',
	'provider-error'
];

// The English defaults are the planner's own text, so they always match `instructions`,
// `reasons` and `error.message`.
const englishDirections = Object.fromEntries(
	DIRECTION_KINDS.map((kind) => [kind, (d: RouteDirection) => formatRouteDirection(d)])
) as unknown as CampusMapDirectionLabels;
const englishReasons = Object.fromEntries(
	REASON_KINDS.map((kind) => [kind, (r: RouteFailureReason) => formatRouteFailureReason(r)])
) as unknown as CampusMapFailureReasonLabels;
const englishErrors = Object.fromEntries(
	ERROR_CODES.map((code) => [code, (p: RouteErrorParams) => formatRouteError(code, { ...p, endpoint: undefined })])
) as unknown as CampusMapRouteErrorLabels;

/** The text of one route step in `labels`. */
export function directionText(labels: CampusMapLabels, direction: RouteDirection): string {
	const format = labels.directions[direction.kind] as (d: RouteDirection, l: CampusMapLabels) => string;
	return format(direction, labels);
}

/** The text of one reason why no route was found, in `labels`. */
export function failureReasonText(labels: CampusMapLabels, reason: RouteFailureReason): string {
	const format = labels.failureReasons[reason.kind] as (r: RouteFailureReason, l: CampusMapLabels) => string;
	return format(reason, labels);
}

/** The text of a route error in `labels`; its English `message` when it has no `params` or an unknown code. */
export function routeErrorText(labels: CampusMapLabels, error: NonNullable<PlannedRoute['error']>): string {
	const format = labels.routeErrors[error.code as RouteErrorCode];
	if (!error.params || !format) return error.message;
	const text = format(error.params, labels);
	const { endpoint, waypointIndex } = error.params;
	if (!endpoint) return text;
	const name = endpoint === 'waypoint' ? labels.endpointNames.waypoint(waypointIndex ?? 0) : labels.endpointNames[endpoint];
	return labels.errorAt(name, text);
}

/** The lines CampusMap shows for a route that was not found. */
export function failedRouteLines(labels: CampusMapLabels, route: PlannedRoute): string[] {
	if (route.reasonDetails) return route.reasonDetails.map((reason) => failureReasonText(labels, reason));
	if (route.error?.params) return [routeErrorText(labels, route.error)];
	return route.reasons ?? [route.error?.message ?? labels.noRouteFound];
}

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
	floorUnknown: 'floor unknown',
	directions: englishDirections,
	failureReasons: englishReasons,
	routeErrors: englishErrors,
	endpointNames: { origin: 'origin', destination: 'destination', waypoint: (index) => `waypoint ${index}` },
	errorAt: (endpoint, text) => `${endpoint}: ${text}`
};

const zhFloor = (labels: CampusMapLabels, floor?: string) => (floor ? labels.floor(floor) : labels.floorUnknown);
const zhPlace = (d: { buildingId?: string; buildingName?: string }) => d.buildingName ?? d.buildingId ?? '这栋楼';
const zhMeters = (m: number) => `${Math.round(m)} 米`;
const ZH_RELAXATIONS: Record<Extract<RouteFailureReason, { kind: 'route-if-relaxed' }>['relaxation'], string> = {
	'allow-unknown-accessibility': '允许无障碍信息未知的路段',
	'drop-accessibility': '取消无障碍要求',
	'allow-closed': '允许关闭或部分关闭的路段',
	'allow-placeholder-connections': '允许待核实的占位连接',
	'allow-stairs': '允许走楼梯',
	'allow-elevators': '允许乘电梯',
	'longer-outdoor-walks': '允许室外步行最长 {m} 米',
	'allow-outdoor-connectors': '允许短距离室外连接段'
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
	floorUnknown: '楼层未知',
	directions: {
		'follow-network': (d, l) => `沿 ${d.networkName} 穿过${zhPlace(d)}（${zhFloor(l, d.floor)}），走 ${zhMeters(d.distanceMeters)}。`,
		'walk-indoors': (d, l) => `在${zhPlace(d)}内（${zhFloor(l, d.floor)}）步行约 ${zhMeters(d.distanceMeters)}；数据中没有具体路径。`,
		'take-elevator': (d, l) => `在${zhPlace(d)}乘电梯，从 ${zhFloor(l, d.fromFloor)} 到 ${zhFloor(l, d.toFloor)}。`,
		'take-stairs': (d, l) => `在${zhPlace(d)}走楼梯，从 ${zhFloor(l, d.fromFloor)} 到 ${zhFloor(l, d.toFloor)}。`,
		'floor-name-change': (d) => `在同一层继续走；楼层名称从 ${d.fromFloor ?? '?'} 变为 ${d.toFloor ?? '?'}。`,
		'change-floor-in-building': (d, l) =>
			`在${zhPlace(d)}内从 ${zhFloor(l, d.fromFloor)} 到 ${zhFloor(l, d.toFloor)}；数据中没有说明走楼梯还是乘电梯。`,
		'change-floor-unverified': (d) => `楼层在这里从 ${d.fromFloor ?? '?'} 变为 ${d.toFloor ?? '?'}（连接未核实）。`,
		'enter-building': (d, l) => `从${d.entranceName ?? '入口'}进入${zhPlace(d)}，前往 ${d.networkName}（${zhFloor(l, d.floor)}）。`,
		'exit-building': (d) => `离开 ${d.networkName}，从${d.entranceName ?? '入口'}走出${zhPlace(d)}。`,
		'walk-outdoors': (d) =>
			`在室外步行 ${zhMeters(d.distanceMeters)}${d.toLabel ? `，到${d.toLabel}` : ''}${d.external ? `（路线来自 ${d.providerId}）` : ''}。`,
		'provider-text': (d) => d.text,
		'not-using-network': (d) => `这条路线没有经过 ${d.networkName} 室内通道。`
	},
	failureReasons: {
		'no-entrance-in-reach': (r, l) =>
			`从${l.endpointNames[r.endpoint]}出发，室外步行 ${r.maxOutdoorMeters} 米内到不了可用的 ${r.networkName} 入口。`,
		'connectors-not-allowed': () => '不允许室外连接段（allowOutdoorFallback: false）。',
		'full-fallback-not-allowed': () => '不允许整条路线走室外（allowFullExternalFallback: false）。',
		'route-if-relaxed': (r) => `如果${ZH_RELAXATIONS[r.relaxation].replace('{m}', String(r.maxOutdoorMeters))}，就有路线。`
	},
	routeErrors: {
		'unknown-node': (p) => `没有已连通的路线节点 ${p.nodeId}。`,
		'unknown-access-point': (p) => `没有出入口 ${p.accessPointId}。`,
		'access-point-not-in-graph': (p) => `出入口 ${p.accessPointId} 没有连到路线图上（阈值内没有入口节点或路线节点）。`,
		'unknown-building': (p) => `路线数据中没有建筑 ${p.buildingId}。`,
		'floor-not-in-network': (p) =>
			`${p.buildingName ?? p.buildingId} 的 ${p.floor} 层没有 ${p.networkName} 节点（网络中有的楼层：${(p.floors ?? []).join('、')}）。`,
		'building-has-no-entrance': (p) => `数据中 ${p.buildingName ?? p.buildingId} 没有入口或路线节点。`,
		'point-off-network': (p) => `${p.lat}, ${p.lng} 周围 ${p.maxSnapMeters} 米内没有室外道路或入口。`,
		'empty-endpoint': () => '端点需要 nodeId、accessPointId、buildingId 或 lat / lng。',
		'invalid-endpoint': (p) => p.detail ?? '端点无效。',
		'no-route': (p) =>
			p.variant === 'network-only'
				? `只靠 ${p.networkName}，在这些偏好下连不通起点和终点。`
				: '在这些偏好下，没有连通起点和终点的路线。',
		'provider-error': (p) => `没有路线：${p.networkName} 加上短距离室外连接段连不通起点和终点，所有室外路线服务也都失败了。`
	},
	endpointNames: { origin: '起点', destination: '终点', waypoint: (index) => `途经点 ${index}` },
	errorAt: (endpoint, text) => `${endpoint}：${text}`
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
				transitions: { ...DEFAULT_LABELS.transitions, ...overrides.transitions },
				directions: { ...DEFAULT_LABELS.directions, ...overrides.directions },
				failureReasons: { ...DEFAULT_LABELS.failureReasons, ...overrides.failureReasons },
				routeErrors: { ...DEFAULT_LABELS.routeErrors, ...overrides.routeErrors },
				endpointNames: { ...DEFAULT_LABELS.endpointNames, ...overrides.endpointNames }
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
