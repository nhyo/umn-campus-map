---
title: 端点解析
description: 起点和终点的五种写法、解析顺序、楼层限制、EndpointError 代码和预检查。
sources:
  - src/lib/routing/endpoints.ts
  - src/lib/routing/hybrid-types.ts
---

# 端点解析

## 端点的写法 {#forms}

`planHybridRoute` 的 `origin`、`destination` 和 `waypoints` 接受 `HybridRouteEndpoint | string`。字符串等同于 `{ nodeId }`。

| 写法 | 示例 | 解析为 | 适合 |
|---|---|---|---|
| 节点 ID | `'entrance:official:288'` 或 `{ nodeId }` | 这个节点 | 调试、地图上点击了路线节点 |
| 访问点 | `{ accessPointId: 'entrance:Accessible_Exterior_Entrances:288' }` | `graphNodeId`，没有时 `connectedNodeId` | 用户选了某个入口 |
| 建筑 | `{ buildingId: '01-050' }` | Gopher Way 建筑：它的全部 Gopher Way 节点；否则：它的全部入口节点 | **最常用** |
| 建筑 + 楼层 | `{ buildingId: '01-165', floor: '04' }` | 该楼层的 Gopher Way 节点 | Gopher Way 建筑内指定楼层 |
| 坐标 | `{ lat: 44.9745, lng: -93.2327 }` | 75 m 内最近的**室外道路节点或入口节点** | 设备位置、地图上点选的位置 |

**解析顺序**：`nodeId` → `accessPointId` → `buildingId`（+ `floor`）→ `lat` / `lng`。对象中同时有多个字段时只用第一个存在的。例外：`buildingId` 与 `lat`/`lng` 同时存在时，仍按建筑解析，坐标只用来把离它最近的节点排在前面。

`label` 字段只用于路线说明和结果显示，不影响解析。

## resolveRouteEndpoint {#resolve}

```ts
import { loadRouteGraph, resolveRouteEndpoint } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const barn = resolveRouteEndpoint(graph, { buildingId: '01-050' });
console.log(barn.kind, barn.label, barn.onGopherWay, barn.nodeIds.length);
// building The Barn false 4（四个入口节点）

const point = resolveRouteEndpoint(graph, { lat: 44.9745, lng: -93.2327 });
console.log(point.kind, point.outdoorNodeId, point.snapDistanceMeters);
// point osm:1702073762 14.3
```

| | |
|---|---|
| 用途 | 在规划之前把端点解析成图中的节点，以便知道哪一侧有问题 |
| 导入 | `import { resolveRouteEndpoint } from 'umn-campus-map/routing'` |
| 参数 | `graph: RouteGraph`、`endpoint: HybridRouteEndpoint \| string`、`options?: { maxSnapMeters?: number }`（默认 75） |
| 返回 | `ResolvedRouteEndpoint`：`kind`（`node` / `access-point` / `building` / `point`）、`label`、`buildingId?`、`floor?`、`nodeIds`、`outdoorNodeId?`、`lat`、`lng`、`snapDistanceMeters?`、`onGopherWay` |
| 失败 | 抛出 `EndpointError`（见下文） |
| 什么时候调用 | 用户选完起点或终点之后；`planHybridRoute` 内部也会调用一次 |
| 是否封装 | 建议：封装成不抛错的 `checkEndpoint`（见下文） |

关于返回值：

- 坐标端点的 `nodeIds` 为空，`outdoorNodeId` 是吸附到的室外节点（如果最近的是入口节点，则 `nodeIds` 是该入口）。
- 坐标端点的 `lat` / `lng` 是**输入坐标本身**，`snapDistanceMeters` 是到吸附节点的直线距离（四舍五入到 0.1 m）。这段距离不在路线里，结果中会出现 `snap-distance` 警告（≥ 1 m 时；> 30 m 时严重级别为 `warning`）。
- 坐标**只吸附到室外节点和入口**，不会吸附到室内 Gopher Way 节点：GPS 不能确定楼层。

## 楼层 {#floors}

- 只有 **Gopher Way 建筑**可以指定 `floor`，而且只能是该建筑有 Gopher Way 节点的楼层。楼层编码是建筑本地编码（`02`、`0B`、`SB`……），不同建筑的同名编码不代表同一高度。
- 非 Gopher Way 建筑没有室内数据，楼层是未知的：传了 `floor` 也会被忽略，路线从它的入口开始。
- 查询某栋建筑可选的楼层（本站 `route-endpoints.ts`）：

```ts
import type { RouteGraph } from 'umn-campus-map/routing';

export function gopherWayFloors(graph: RouteGraph, buildingId: string): string[] {
	const floors = new Set<string>();
	for (const node of graph.nodes) {
		if (node.buildingId !== buildingId || !node.floor) continue;
		if (node.type === 'entrance' || node.type === 'outdoor') continue;
		if (!graph.adjacency.has(node.id)) continue;
		floors.add(node.floor);
	}
	return [...floors].sort();
}
```

显示楼层名时可以用根入口 `umn-campus-map` 的 `floorLabel(code)`：纯数字编码显示为 `Floor 4`，其他编码显示为 `Level 0B`（只有英文）。传给端点的始终是原编码。

## EndpointError {#endpoint-error}

`resolveRouteEndpoint` 不能解析时抛出 `EndpointError`，它有只读的 `code` 和 `message`。

| `code` | 触发条件 | 0.8.0 实际消息示例 | UI 提示 |
|---|---|---|---|
| `unknown-node` | 节点不存在或没有任何边 | `No connected route node node:bad.` | 重新选择位置 |
| `unknown-access-point` | 访问点 ID 不存在 | `No access point x.` | 重新选择入口 |
| `access-point-not-in-graph` | 访问点存在，但没有 `graphNodeId` / `connectedNodeId` | `Access point … is not linked to the route graph …` | 换一个入口或改选建筑 |
| `unknown-building` | 路线数据里没有这个建筑 | `No building nope in the routing data.` | 建筑不在覆盖范围 |
| `floor-not-in-network` | 该楼层没有 Gopher Way 节点 | `Floor 99 of Keller Hall has no Gopher Way nodes (floors in the network: 02, 04, ).` | 列出可选楼层 |
| `building-has-no-entrance` | 建筑存在但没有入口或路线节点 | `… has no entrance or route node in the data.` | 该建筑暂不能作为端点 |
| `point-off-network` | 坐标 75 m 内没有室外道路或入口 | `No outdoor way or entrance within 75 m of 45.5, -93.` | 位置不在校园路网附近 |
| `empty-endpoint` | 对象里四种字段都没有 | `The endpoint needs a nodeId, accessPointId, buildingId or lat / lng.` | 程序错误 |

> [!WARNING]
> 实际与类型的差异：
> - `EndpointError` 没有设置 `name`，所以 `error.name` 是 `'Error'`。判断类型请用 `instanceof EndpointError` 或检查 `code`。
> - `EndpointErrorCode` 联合类型**没有**从 `umn-campus-map/routing` 导出；需要时用 `EndpointError['code']`。
> - `floor-not-in-network` 的消息中楼层列表结尾可能有一个空项（如 `02, 04, `），因为该建筑有一个没有 `floor` 的 Gopher Way 节点。UI 应使用自己的楼层列表，不要解析这条消息。
> - 这些消息只有英文。

## 规划前预检查 {#check}

`planHybridRoute` 遇到无效端点时不会抛错，而是返回 `status: 'invalid-input'`，`error.code` 是上表的代码，`error.message` 前面加上 `origin: `、`destination: ` 或 `waypoint N: `。如果 UI 想直接把错误标在对应的输入框上，更简单的做法是先分别检查：

```ts
import {
	EndpointError,
	resolveRouteEndpoint,
	type HybridRouteEndpoint,
	type ResolvedRouteEndpoint,
	type RouteGraph
} from 'umn-campus-map/routing';

export type EndpointCheck =
	| { ok: true; resolved: ResolvedRouteEndpoint }
	| { ok: false; code: EndpointError['code'] | 'invalid-endpoint'; message: string };

export function checkEndpoint(graph: RouteGraph, endpoint: HybridRouteEndpoint | string): EndpointCheck {
	try {
		return { ok: true, resolved: resolveRouteEndpoint(graph, endpoint) };
	} catch (error) {
		if (error instanceof EndpointError) return { ok: false, code: error.code, message: error.message };
		return { ok: false, code: 'invalid-endpoint', message: (error as Error).message };
	}
}
```

本站的 `planRouteForUi` 用它得到 `origin-not-found` / `destination-not-found` 两类错误，见 [错误、警告和限制](errors#categories)。

## 坐标端点的注意事项 {#points}

- 默认吸附半径 75 m，`planHybridRoute` 的 `maxSnapMeters` 可以调整（同时影响起点、终点和途经点）。
- 设备在建筑内时 GPS 常常偏差几十米，坐标会吸附到建筑外的道路上。让用户选择“我在哪栋楼”，改用 `{ buildingId }` 作为起点更可靠，见 [设备定位和重新规划](device-navigation)。
- 坐标吸附到室外节点时，`nodeIds` 为空，规划会跳过阶段 1（纯 Gopher Way，`note: 'an endpoint is an outdoor point'`），见 [混合路线](hybrid-routing#stages)。
