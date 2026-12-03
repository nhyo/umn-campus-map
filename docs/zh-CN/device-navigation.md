---
title: 设备定位和重新规划
description: watchPosition、DevicePosition、matchPositionToRoute、findNearestRouteNode、节流、偏离判定、手动楼层和重新规划。
sources:
  - src/lib/routing/matcher.ts
  - src/lib/routing/hybrid-types.ts
---

# 设备定位和重新规划

## 限制先说清楚 {#limits}

> [!WARNING]
> - GPS **无法判断楼层**。在室内，GPS 常常偏差几十米，甚至停在上一次的室外位置。
> - 地图库不会根据 GPS 设置 `floor`。楼层只能来自用户选择或可信的室内定位系统（`DevicePosition.floor`）。
> - 室内匹配在没有楼层时最多是 `low` 置信度，并且**不会**触发重新规划。
> - 浏览器只在 HTTPS（或 `localhost`）下提供定位，并且需要用户授权；页面在后台时浏览器可能暂停 `watchPosition`。

## 流程 {#flow}

```mermaid
flowchart LR
  W[watchPosition] --> T{节流<br/>≥3 s 或移动 ≥5 m}
  T -- 跳过 --> W
  T --> F[合并手动选择的<br/>建筑 / 楼层]
  F --> M[matchPositionToRoute]
  M --> U[更新地图位置、<br/>高亮当前路线段]
  M --> O{shouldReroute?}
  O -- 否 --> W
  O -- 是 --> D{持续偏离 ≥10 s<br/>且距上次重规划 ≥30 s?}
  D -- 否 --> W
  D -- 是 --> R[从当前位置重新规划]
```

## DevicePosition {#device-position}

| 字段 | 说明 |
|---|---|
| `lat`、`lng` | 必需 |
| `accuracyMeters` | `GeolocationCoordinates.accuracy`；决定置信度 |
| `heading`、`speedMetersPerSecond` | 可选；地图库目前不使用 |
| `floor` | 用户或室内定位系统给出的楼层；**GPS 永远不设置** |
| `buildingId` | 用户选择的建筑 |
| `updatedAt` | ISO 时间 |

## matchPositionToRoute {#match}

```ts
import { loadRouteGraph, matchPositionToRoute, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });

// 在第一段室外路上，精度 8 m
const outdoor = matchPositionToRoute(graph, { lat: 44.97615, lng: -93.22836, accuracyMeters: 8 }, route);
console.log(outdoor.onRoute, outdoor.confidence, outdoor.legIndex);

// 在 Graduate Hotel 室内，用户选择了 02 层
const indoor = matchPositionToRoute(
	graph,
	{ lat: 44.97438, lng: -93.23005, accuracyMeters: 8, buildingId: 'name:Graduate Hotel', floor: '02' },
	route
);
console.log(indoor.floor, indoor.floorSource, indoor.confidence); // '02' 'device' 'high'
```

| | |
|---|---|
| 参数 | `graph`、`position: DevicePosition`、`route: PlannedRoute`、`options?: { onRouteMeters?: number }`（默认 25） |
| 返回 | `RouteMatch` |
| 抛错 | 不抛错 |
| 调用频率 | 每个**被采用**的定位（节流之后），不是每个原始定位 |

`RouteMatch`：

| 字段 | 说明 |
|---|---|
| `onRoute` | 到路线的距离 ≤ `onRouteMeters + min(accuracyMeters, 25)` |
| `nearestEdgeId`、`nearestNodeId`、`legIndex` | 最近的路线边、它较近的端点、所在路线段；用 `legIndex` 高亮当前步骤 |
| `distanceToRouteMeters` | 到路线的距离（0.1 m）；路线没有几何时为 `Infinity`（JSON 序列化为 `null`） |
| `buildingId`、`floor` | 位置所在建筑 / 楼层：优先用 `position` 中的值，否则室内段取路线边的值，室外为 `undefined` |
| `floorSource` | `device`（来自 `position.floor`）、`route`（来自匹配到的路线边）、`unknown` |
| `confidence` | 精度 ≤ 10 m `high`；≤ 30 m `medium`；> 30 m `low`；没有精度 `unknown`。在室内段上且没有 `position.floor` 时，`high` / `medium` 降为 `low` |
| `shouldReroute` | `!onRoute` 且置信度为 `high` 或 `medium` |
| `notes` | 英文说明，例如 `Indoors: GPS cannot tell the floor; choose the building and floor to confirm the position.` |

0.8.0 实测：

| 位置 | 结果 |
|---|---|
| 室外段上，精度 8 m | `onRoute: true`，`confidence: 'high'` |
| 室内段上，没有楼层 | `onRoute: true`，`confidence: 'low'`，`floorSource: 'unknown'`，有室内提示 |
| 室内段上，选了楼层 `02` | `floor: '02'`，`floorSource: 'device'`，`confidence: 'high'` |
| 偏离 117.8 m，精度 8 m | `onRoute: false`，`shouldReroute: true` |
| 偏离，精度 60 m | `confidence: 'low'`，`shouldReroute: false` |

如果设置了 `position.floor`，匹配时会跳过其他楼层的室内边。

## findNearestRouteNode {#nearest}

`findNearestRouteNode(graph, position, { maxDistanceMeters? })` 返回最近的有边节点，或 `null`。有 `position.floor` / `buildingId` 时，室内节点只考虑该楼层 / 建筑，室外节点和入口始终参与。默认**没有距离上限**，请传 `maxDistanceMeters`。

## 节流和重新规划（project 负责） {#throttle}

地图库只判断“是否应该重新规划”，不决定何时重新规划。本站 `src/site/map/location-tracker.ts` 的规则：

| 规则 | 默认 | 原因 |
|---|---|---|
| 两次采用的定位至少间隔 | 3 000 ms（移动 ≥ 5 m 时不受限） | GPS 每秒多次更新，没必要每次匹配 |
| 忽略小于此距离的移动 | 5 m | 抖动 |
| 持续偏离多久才重新规划 | 10 000 ms | 单次跳点不触发 |
| 两次重新规划至少间隔 | 30 000 ms | 防止来回重规划 |
| 手动楼层 | `getManualFloor()` | 每个定位都合并用户选择的建筑和楼层 |

```ts
import { matchPositionToRoute, type DevicePosition, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

export function startLocationTracking(options: {
	graph: RouteGraph;
	getRoute: () => PlannedRoute | null;
	getManualFloor: () => { buildingId?: string; floor?: string } | null;
	onReroute: (position: DevicePosition) => void;
	onError: (error: GeolocationPositionError) => void;
}): () => void {
	let lastAt = 0;
	let offSince: number | null = null;
	let lastReroute = -Infinity;
	const id = navigator.geolocation.watchPosition(
		(event) => {
			const now = Date.now();
			if (now - lastAt < 3000) return;
			lastAt = now;
			const position: DevicePosition = {
				lat: event.coords.latitude,
				lng: event.coords.longitude,
				accuracyMeters: event.coords.accuracy,
				updatedAt: new Date(event.timestamp).toISOString(),
				...(options.getManualFloor() ?? {})
			};
			const route = options.getRoute();
			if (!route || route.status !== 'success') return;
			const match = matchPositionToRoute(options.graph, position, route);
			if (!match.shouldReroute) {
				offSince = null;
				return;
			}
			offSince ??= now;
			if (now - offSince >= 10_000 && now - lastReroute >= 30_000) {
				lastReroute = now;
				offSince = null;
				options.onReroute(position);
			}
		},
		options.onError,
		{ enableHighAccuracy: true, maximumAge: 5000, timeout: 20_000 }
	);
	return () => navigator.geolocation.clearWatch(id);
}
```

本站的完整版本还有“移动 ≥ 5 m 时不受时间间隔限制”、`onMatch` 回调，并把判定逻辑拆成不依赖浏览器的 `createRouteFollower`，便于单元测试和 Demo 的模拟定位。

## 从当前位置重新规划 {#reroute}

```ts
import { planHybridRoute, type DevicePosition, type HybridRouteEndpoint, type RouteGraph } from 'umn-campus-map/routing';

export async function rerouteFrom(graph: RouteGraph, position: DevicePosition, destination: HybridRouteEndpoint) {
	// 用户选了所在建筑时，从建筑（或建筑 + 楼层）开始；否则用坐标。
	const origin: HybridRouteEndpoint = position.buildingId
		? { buildingId: position.buildingId, floor: position.floor, lat: position.lat, lng: position.lng, label: 'Current location' }
		: { lat: position.lat, lng: position.lng, label: 'Current location' };
	return planHybridRoute({ graph, origin, destination });
}
```

- 坐标起点 75 m 内必须有室外道路或入口，否则是 `invalid-input`（`point-off-network`）。
- 坐标起点会出现 `snap-distance` 警告。
- 重新规划时保留原来的偏好和 `allowFullExternalFallback` 选择。
- 新路线到达后，`CampusMap` 会自动缩放到新路线（`route.id` 变了）。

## UI 建议 {#ui}

- “开始导航”按钮由用户点击后才请求定位权限；被拒绝时说明可以手动选择所在建筑。
- 显示定位精度（例如“精度约 25 m”）；`confidence` 为 `low` / `unknown` 时提示“位置不准确”。
- 在室内时提供“我在：建筑 + 楼层”选择器，把选择写进 `DevicePosition`。
- 偏离时先提示“你似乎偏离了路线”，带“重新规划”按钮；自动重新规划也要有提示。
- 停止导航或离开页面时调用 `clearWatch`。
- 把位置画到地图：`<CampusMap currentPosition={position} />`（显示圆点和精度圈）。
