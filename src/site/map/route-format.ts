// Project module: turns route data into text for the UI, in zh-CN or en-US.
//
// The library's `leg.instructions`, `getRouteInstructions()` and `warning.message` are
// English only. A Chinese UI builds its text from the structured fields instead
// (leg.mode, fromFloor, toFloor, buildingId, distanceMeters, warning.code), as here.
import type {
	PlannedRoute,
	PlannedRouteLeg,
	RouteStageResult,
	RouteStrategy,
	RouteTransition,
	RouteWarning
} from '#lib/routing.js';
import type { RouteErrorCategory, RouteNoticeCategory } from './route-planner.js';

export type UiLang = 'zh-CN' | 'en-US';

export function formatDistance(meters: number, lang: UiLang): string {
	if (!Number.isFinite(meters)) return '—';
	if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
	return lang === 'zh-CN' ? `${Math.round(meters)} 米` : `${Math.round(meters)} m`;
}

/** Times are project estimates: always shown as approximate. */
export function formatDuration(seconds: number, lang: UiLang): string {
	const minutes = Math.max(1, Math.round(seconds / 60));
	return lang === 'zh-CN' ? `约 ${minutes} 分钟` : `about ${minutes} min`;
}

export const STRATEGY_LABELS: Record<UiLang, Record<RouteStrategy | 'none', string>> = {
	'zh-CN': {
		'gopher-way-only': '只走 Gopher Way',
		'gopher-way-with-outdoor-connector': 'Gopher Way + 短距离室外连接',
		'outdoor-only': '只有室外步行（未使用 Gopher Way）',
		'full-external-fallback': '完整室外路线（最终 fallback，未使用 Gopher Way）',
		none: '没有路线'
	},
	'en-US': {
		'gopher-way-only': 'Gopher Way only',
		'gopher-way-with-outdoor-connector': 'Gopher Way + short outdoor connectors',
		'outdoor-only': 'Outdoor walk only (no Gopher Way)',
		'full-external-fallback': 'Full outdoor route (last-resort fallback, no Gopher Way)',
		none: 'No route'
	}
};

export const LEG_LABELS: Record<UiLang, Record<PlannedRouteLeg['mode'], string>> = {
	'zh-CN': {
		'gopher-way': 'Gopher Way',
		'indoor-hallway': '建筑内部连接',
		entrance: '建筑入口',
		'outdoor-connector': '短距离室外连接',
		'outdoor-walk': '室外步行',
		stairs: '楼梯',
		elevator: '电梯',
		'floor-transition': '楼层转换'
	},
	'en-US': {
		'gopher-way': 'Gopher Way',
		'indoor-hallway': 'Inside a building',
		entrance: 'Building entrance',
		'outdoor-connector': 'Short outdoor connector',
		'outdoor-walk': 'Outdoor walk',
		stairs: 'Stairs',
		elevator: 'Elevator',
		'floor-transition': 'Floor change'
	}
};

export const STAGE_LABELS: Record<UiLang, Record<RouteStageResult['stage'] | RouteStageResult['outcome'], string>> = {
	'zh-CN': {
		'gopher-way-only': '阶段 1：只走 Gopher Way',
		'hybrid-local': '阶段 2：Gopher Way + 本地室外连接',
		'hybrid-provider': '阶段 3：Gopher Way + Provider 室外连接',
		'full-external-fallback': '阶段 4：完整外部路线',
		found: '找到',
		'no-path': '无路径',
		skipped: '跳过',
		error: '出错'
	},
	'en-US': {
		'gopher-way-only': 'Stage 1: Gopher Way only',
		'hybrid-local': 'Stage 2: Gopher Way + local outdoor connectors',
		'hybrid-provider': 'Stage 3: Gopher Way + provider outdoor connectors',
		'full-external-fallback': 'Stage 4: full external route',
		found: 'found',
		'no-path': 'no path',
		skipped: 'skipped',
		error: 'error'
	}
};

export const TRANSITION_LABELS: Record<UiLang, Record<RouteTransition['type'], string>> = {
	'zh-CN': {
		elevator: '电梯',
		stairs: '楼梯',
		'floor-name-change': '楼层名称变化（同一高度）',
		'same-building': '同楼换层（方式未知）',
		unknown: '未核实的楼层变化',
		'enter-building': '进入建筑',
		'exit-building': '离开建筑'
	},
	'en-US': {
		elevator: 'Elevator',
		stairs: 'Stairs',
		'floor-name-change': 'Floor name changes (same level)',
		'same-building': 'Floor change in the building (how is unknown)',
		unknown: 'Unverified floor change',
		'enter-building': 'Enter building',
		'exit-building': 'Exit building'
	}
};

/** What the UI should tell the user for each warning code. */
export const WARNING_ADVICE: Record<UiLang, Record<RouteWarning['code'], string>> = {
	'zh-CN': {
		'estimated-times': '时间是项目估算值，不是官方步行时间。',
		'status-unknown': '部分路段开放状态未知，不能视为开放。',
		restricted: '路线经过部分关闭（受限）的路段，出发前请确认。',
		closed: '路线经过已关闭的路段：只有在允许使用关闭路段时才会出现，应提示用户改线。',
		'inferred-connections': '部分连接是根据数据推断的，不是官方说明的通道。',
		'unknown-connections': '路线使用了需要人工复核的占位连接，可能实际不可通行。',
		'unknown-accessibility': '部分路段无障碍情况未知：不能描述为无障碍路线。',
		'same-building-assumption': '假设同一建筑内各部分互通；具体走法（及是否有楼梯/电梯）数据中没有。',
		'outdoor-rule': '室外道路来自 OpenStreetMap，不考虑天气、施工和交通。',
		'schematic-geometry': '部分线段只是两点间直线示意，不是实际走法。',
		'external-provider': '这段室外路线来自外部服务，不属于包内数据。',
		'no-gopher-way': '这条路线没有使用 Gopher Way 室内网络。',
		'snap-distance': '起点或终点离最近的道路/入口有一段距离，这段没有规划。',
		'card-access-unknown': '门禁（U Card）要求未知：不能描述为不需要门禁。',
		'direction-unknown': '通道的通行方向规则未知。',
		'outdoor-stairs': '室外路段包含台阶。',
		'provider-error': '外部服务调用失败，已回退到其他数据来源。',
		'stale-status': '状态数据不是最新的（或实时状态不可用），只能作参考。',
		'assumed-open': '按项目规则视为开放、双向通行；没有使用实时状态。',
		'synthetic-entrance': '该建筑没有标注入口，路线使用离道路最近的建筑边缘点代替。'
	},
	'en-US': {
		'estimated-times': 'Times are project estimates, not official walking times.',
		'status-unknown': 'Some segments have an unknown open / closed status: do not present them as open.',
		restricted: 'The route uses partly closed (restricted) segments; check before you go.',
		closed: 'The route uses closed segments (only when closed segments are allowed); offer another route.',
		'inferred-connections': 'Some connections are inferred from the data, not stated by an official source.',
		'unknown-connections': 'The route uses placeholder connections that need manual review and may not exist.',
		'unknown-accessibility': 'Accessibility of some segments is unknown: do not call the route accessible.',
		'same-building-assumption': 'Assumes the parts of one building connect; the exact way (and any stairs or elevator) is not in the data.',
		'outdoor-rule': 'Outdoor ways come from OpenStreetMap; weather, construction and traffic are not considered.',
		'schematic-geometry': 'Some lines are straight sketches between two points, not the walked path.',
		'external-provider': 'This outdoor walk comes from an external service, not from the bundled data.',
		'no-gopher-way': 'This route does not use the Gopher Way indoor network.',
		'snap-distance': 'The start or end point is some distance from the nearest way or entrance; that part is not routed.',
		'card-access-unknown': 'U Card / door access is unknown: do not say that no card is needed.',
		'direction-unknown': 'Walking direction rules of these corridors are unknown.',
		'outdoor-stairs': 'The outdoor part has steps.',
		'provider-error': 'An external service failed; another source was used.',
		'stale-status': 'Status data is not current (or live status is unavailable); treat it as a hint only.',
		'assumed-open': 'Treated as open in both directions by project rule; no live status is used.',
		'synthetic-entrance': 'The building has no mapped entrance; the route uses its point closest to an outdoor way.'
	}
};

export const ERROR_TEXT: Record<UiLang, Record<RouteErrorCategory, string>> = {
	'zh-CN': {
		'invalid-input': '输入无效：请检查起点和终点。',
		'origin-not-found': '找不到起点：所选建筑、楼层或入口不在路线数据中。',
		'destination-not-found': '找不到终点：所选建筑、楼层或入口不在路线数据中。',
		'no-path': '在当前偏好下没有路线。可以尝试下面列出的放宽方式。',
		'provider-error': '所有外部路线服务都失败了，没有得到路线。',
		'data-load-error': '路线数据加载失败。请检查网络后重试。'
	},
	'en-US': {
		'invalid-input': 'Invalid input: check the start and destination.',
		'origin-not-found': 'Start not found: the building, floor or entrance is not in the routing data.',
		'destination-not-found': 'Destination not found: the building, floor or entrance is not in the routing data.',
		'no-path': 'No route under these preferences. Try one of the relaxations listed below.',
		'provider-error': 'Every external routing service failed; no route.',
		'data-load-error': 'The routing data could not be loaded. Check the connection and try again.'
	}
};

export const NOTICE_TEXT: Record<UiLang, Record<RouteNoticeCategory, string>> = {
	'zh-CN': {
		'stale-status': '状态数据可能过期',
		'unknown-accessibility': '无障碍情况未知',
		'unknown-connections': '包含未核实的连接',
		'synthetic-entrance': '使用推定的建筑入口',
		'provider-error': '外部服务失败（已回退）',
		'long-outdoor': '室外步行较长',
		'non-gopher-way': '未使用 Gopher Way'
	},
	'en-US': {
		'stale-status': 'Status may be out of date',
		'unknown-accessibility': 'Accessibility unknown',
		'unknown-connections': 'Unverified connections',
		'synthetic-entrance': 'Assumed building entrance',
		'provider-error': 'External service failed (fell back)',
		'long-outdoor': 'Long outdoor walk',
		'non-gopher-way': 'Does not use the Gopher Way'
	}
};

const floorText = (floor: string | undefined, lang: UiLang) =>
	floor ? (lang === 'zh-CN' ? `${floor} 层` : `floor ${floor}`) : lang === 'zh-CN' ? '未知楼层' : 'an unknown floor';

/** One instruction line per leg, in the UI language, from the leg's structured fields. */
export function legInstruction(leg: PlannedRouteLeg, lang: UiLang, buildingName: (id: string) => string): string {
	if (lang === 'en-US') return leg.instructions.join(' ');
	const building = leg.buildingId ? buildingName(leg.buildingId) : '建筑';
	const distance = formatDistance(leg.distanceMeters, lang);
	switch (leg.mode) {
		case 'gopher-way':
			return `沿 Gopher Way 穿过 ${building}（${floorText(leg.toFloor, lang)}），约 ${distance}。`;
		case 'indoor-hallway':
			return `在 ${building} 内步行约 ${distance}（${floorText(leg.toFloor, lang)}）；具体走法数据中没有。`;
		case 'elevator':
			return `在 ${building} 乘电梯从 ${floorText(leg.fromFloor, lang)} 到 ${floorText(leg.toFloor, lang)}。`;
		case 'stairs':
			return `在 ${building} 走楼梯从 ${floorText(leg.fromFloor, lang)} 到 ${floorText(leg.toFloor, lang)}。`;
		case 'floor-transition':
			return `楼层由 ${leg.fromFloor ?? '?'} 变为 ${leg.toFloor ?? '?'}（${building}）。`;
		case 'entrance':
			return leg.from.nodeId?.startsWith('entrance:')
				? `从入口进入 ${building}，前往 Gopher Way（${floorText(leg.toFloor, lang)}）。`
				: `离开 Gopher Way，从入口走出 ${building}。`;
		case 'outdoor-connector':
		case 'outdoor-walk': {
			const target = leg.to.label ? `，到 ${leg.to.label}` : '';
			const by = leg.source === 'external' ? `（来自 ${leg.providerId}）` : '';
			return `在室外步行 ${distance}${target}${by}。`;
		}
	}
}

/** Name lookup from the route graph's buildings (pass `graph.buildings`). */
export function buildingNamer(buildings: { id: string; name: string }[] | undefined) {
	const names = new Map((buildings ?? []).map((b) => [b.id, b.name]));
	return (id: string) => names.get(id) ?? id;
}

/** Share of the route on Gopher Way lines, as a percentage string. */
export const gopherWayPercent = (route: PlannedRoute) => `${Math.round(route.summary.gopherWayShare * 100)}%`;
