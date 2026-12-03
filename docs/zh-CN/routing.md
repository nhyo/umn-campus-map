---
title: 路线图和底层规划
description: RouteGraph 结构、planRoute、checkEdge、neighbors、nearestNode、reachableFrom、isOutdoorEdge，以及它们和 planHybridRoute 的区别。
sources:
  - src/lib/routing/graph.ts
  - src/lib/routing/planner.ts
---

# 路线图和底层规划

project 的路线功能应使用 [`planHybridRoute`](hybrid-routing)。本页的函数是它下面的一层：适合做数据检查、调试工具、可达性分析，或者实现地图库没有提供的功能。

## RouteGraph {#route-graph}

`RouteGraph` 继承 `RouteData`（`manifest`、`nodes`、`edges`、`accessPoints`、`verticalConnectors`、`segmentAttributes`、`routeStatus`、`buildings?`），另外有这些索引：

| 字段 | 类型 | 内容 |
|---|---|---|
| `nodeById` | `Map<string, RouteNode>` | 节点 ID → 节点 |
| `edgeById` | `Map<string, RouteEdge>` | 边 ID → 边 |
| `adjacency` | `Map<string, RouteStep[]>` | 节点 ID → 可走的出边；没有边的节点**不在**这个 Map 中 |
| `attributesBySegment` | `Map<string, SegmentAttributes>` | 线段 ID → 线段属性 |
| `statusByTarget` | `Map<string, RouteStatus>` | 状态目标 ID → 状态 |
| `connectorById` | `Map<string, VerticalConnector>` | 垂直连接 ID → 要素 |
| `accessPointById` | `Map<string, AccessPoint>` | 访问点 ID → 要素 |

`RouteStep` 是 `{ edge, to, reverse, directionKnown }`：`reverse` 表示沿边的反方向走；`direction: 'unknown'` 的边两个方向都会出现，`directionKnown` 为 `false`。

> [!TIP]
> `RouteGraph` 应视为**只读**。要改状态，用 `applyRouteStatuses()` 得到一张新图（见 [路线状态](route-status)）；要改边，修改 `RouteData` 后用 `buildRouteGraph()` 重建。

## checkEdge {#check-edge}

```ts
import { checkEdge, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const edge = graph.edges.find((e) => e.mode === 'stairs');
if (edge) {
	console.log(checkEdge(edge));
	// { usable: true, reasons: [...] } 中的 reasons 是不阻止使用的“注意事项”
	console.log(checkEdge(edge, { accessibleOnly: true }));
	// { usable: false, reasons: ['stairs', …] } 中的 reasons 是阻止使用的原因
}
```

| | |
|---|---|
| 用途 | 判断一条边在某组偏好下能否使用，以及为什么 |
| 参数 | `edge: RouteEdge`、`preferences?: RoutePreferences` |
| 返回 | `EdgeCheck`：`{ usable: boolean; reasons: string[] }`。`usable` 为假时 `reasons` 是阻止原因，否则是注意事项 |
| 抛错 | 不抛错 |

`RoutePreferences`（底层偏好，**不是** `HybridRoutePreferences`）：

| 字段 | 默认 | 含义 |
|---|---|---|
| `accessibleOnly` | `false` | 只用无障碍的边：排除楼梯和 `accessible: false` |
| `allowUnknownAccessibility` | `true` | 配合 `accessibleOnly`：`unknown` 也算无障碍（**项目规则**） |
| `allowInferredConnections` | `true` | 允许 `inferred` 连接（室外边不受此限制） |
| `allowUnknownConnections` | `false` | 允许 `unknown` 占位连接 |
| `allowRestricted` | `false` | 允许 `restricted` 边 |
| `allowCardRequired` | `true` | 允许需要 U Card 的边（0.8.0 没有已知需要卡的边） |
| `allowElevators` | `true` | 允许电梯 |
| `allowStairs` | `true` | 允许楼梯（`accessibleOnly` 时忽略） |

阻止原因和注意事项的取值：`closed`、`restricted`、`status unknown`、`connection unknown`、`connection inferred`、`elevator`、`stairs`、`not accessible`、`accessibility unknown`、`U Card required`、`card access unknown`、`direction unknown`。**关闭的边永远不可用。**

## neighbors / reachableFrom {#neighbors}

```ts
import { loadRouteGraph, neighbors, reachableFrom } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const start = 'entrance:official:288';
const steps = neighbors(graph, start, { accessibleOnly: true });
console.log(steps.map((step) => `${step.edge.mode} → ${step.to}`));

const reachable = reachableFrom(graph, start, { accessibleOnly: true, allowUnknownAccessibility: false });
console.log(reachable.size);
```

- `neighbors(graph, nodeId, preferences?)`：`adjacency` 中经 `checkEdge` 过滤后的出边。节点不存在时返回 `[]`。
- `reachableFrom(graph, start, preferences?)`：广度优先得到的可达节点 ID 集合（包括 `start`）。用于回答“在严格无障碍条件下，从这里能到哪些地方”。

## nearestNode {#nearest-node}

```ts
import { loadRouteGraph, nearestNode } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const hit = nearestNode(graph, 44.9745, -93.2327, (node) => node.type === 'entrance' && graph.adjacency.has(node.id));
console.log(hit?.node.id, hit?.distanceMeters);
```

- 参数：`graph`、`lat`、`lng`、`filter?`（默认：有边的节点）。
- 返回 `{ node, distanceMeters } | null`。距离是平面近似（在校园尺度上足够）。
- **没有距离上限**，调用方需要自己判断 `distanceMeters` 是否太远。
- 会遍历全部 30 758 个节点；不要在每次 GPS 更新时对全图调用，至少传一个过滤条件。

## isOutdoorEdge {#is-outdoor-edge}

`isOutdoorEdge(edge)` 在 `edge.mode` 为 `outdoor` 或 `outdoor-connection` 时返回 `true`。项目规则：室外 OpenStreetMap 道路没有通行限制，`allowInferredConnections` 对它们不生效。

## planRoute {#plan-route}

`planRoute` 是早期版本的单次最短路径规划器（0.8.0 中仍然导出）。它**没有** Gopher Way 优先的分阶段逻辑，也没有室外距离上限。

```ts
import { loadRouteGraph, planRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const result = planRoute(graph, { buildingId: '01-165' }, { buildingId: '01-152' }, { accessibleOnly: true });
if (result.found) {
	console.log(Math.round(result.totalLengthMeters), result.legs.map((leg) => leg.kind));
	console.log(result.warnings); // 纯文本说明（英文）
} else {
	console.log(result.reason, result.message, result.relaxations?.map((r) => r.description));
}
```

| | |
|---|---|
| 参数 | `graph`、`origin: RouteEndpoint`、`destination: RouteEndpoint`、`preferences?: PlanRouteOptions` |
| 返回 | `RouteResult = RouteFound \| RouteNotFound`（用 `found` 区分） |
| 抛错 | 不抛错；找不到端点时 `reason` 为 `origin-not-found` / `destination-not-found`，没有路径时为 `no-path` |
| `PlanRouteOptions` 额外字段 | `optimize`（`'time'` 默认 / `'distance'`）、`requireKnownDirection`、`inferredPenaltySeconds`、`unknownAccessibilityPenaltySeconds`、`floorChangePenaltySeconds`、`maxSnapMeters`（默认 75）、`diagnose`（默认 `true`：无路时逐项放宽偏好并在 `relaxations` 中报告） |

与 `planHybridRoute` 的关键区别：

| | `planRoute` | `planHybridRoute` |
|---|---|---|
| 建筑端点 | 该建筑**所有**有边的节点（包括入口），所以可能直接从入口走室外 | Gopher Way 建筑只用 Gopher Way 节点；其他建筑用入口 |
| Gopher Way 优先 | 否：只按时间或距离最短 | 是：四个阶段 |
| 室外距离上限 | 无 | `maxOutdoorDistanceMeters`（默认 350 m） |
| 结果类型 | `RouteFound`（`steps`、`legs` 的 `kind`） | `PlannedRoute`（`legs` 的 `mode`、`warnings` 对象、`summary`） |
| `CampusMap` 能否直接绘制 | 否 | 是（`plannedRoute` prop） |
| 无路线说明 | `relaxations`（结构化） | `reasons`（文本） |

例如 Keller Hall（`01-165`）→ Williamson Hall（`01-152`）：`planHybridRoute` 返回 434 m 的 `gopher-way-only` 路线；`planRoute` 返回一条 449 m、经入口走室外的路线。

> [!IMPORTANT]
> 常见的错误类别 `origin-not-found`、`destination-not-found`、`no-path` 在地图库里**只**出现在 `planRoute` 的 `RouteNotFound.reason` 中。`planHybridRoute` 使用的是 `status`（`invalid-input` / `no-route` / `provider-error`）和 `error.code`。本站在 project 层把两者统一，见 [错误、警告和限制](errors#categories)。

## 什么时候用底层函数 {#when}

| 需求 | 用 |
|---|---|
| 页面上的路线规划 | `planHybridRoute`，不用 `planRoute` |
| “某个入口能不能无障碍到达 Gopher Way？” | `reachableFrom` + `accessibleOnly` |
| 在路线详情里解释某条边为什么被避开 | `checkEdge` |
| 地图上点了一个位置，找最近的入口 | `nearestNode` + 过滤 |
| 数据质量报表 | `validateRouteData` + 遍历 `graph.edges` |
