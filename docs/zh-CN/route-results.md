---
title: 路线结果和地图展示
description: PlannedRoute 的每个字段、路线段、转换、汇总、20 种警告，以及在 UI 和地图上怎样展示。
sources:
  - src/lib/routing/hybrid-types.ts
  - src/lib/routing/legs.ts
  - src/lib/routing/text.ts
  - src/lib/route-layer.ts
---

# 路线结果和地图展示

## PlannedRoute {#planned-route}

| 字段 | 类型 | 说明 |
|---|---|---|
| `id` | `string` | 例如 `route-mx7g1hd4-1`，每次规划不同；不要持久化 |
| `status` | `'success' \| 'no-route' \| 'invalid-input' \| 'provider-error'` | 先检查它 |
| `origin` / `destination` | `HybridRouteEndpoint \| ResolvedRouteEndpoint` | 成功时是解析后的端点（有 `label`） |
| `legs` | `PlannedRouteLeg[]` | 路线段，见下文；失败时为 `[]` |
| `geometry` | `LineString \| MultiLineString` | 整条路线的几何（步行方向） |
| `edgeIds` | `string[]` | 用到的全部边，按顺序；外部 Provider 的段没有边 |
| `distanceMeters` | `number` | 总长度 |
| `estimatedSeconds` | `number` | **估算**时间 |
| `floors` | `string[]` | 依次经过的 `<buildingId>:<floor>` |
| `transitions` | `RouteTransition[]` | 进出建筑、电梯、楼梯、楼层名称变化 |
| `warnings` | `RouteWarning[]` | 整条路线的警告（已去重） |
| `routeStrategy` | `RouteStrategy \| 'none'` | 见 [混合路线](hybrid-routing#strategies) |
| `providerIds` | `string[]` | 用到的 Provider，例如 `['local-osm', 'local-gopher-way']` |
| `createdAt` | ISO 时间 | 规划时间 |
| `summary` | `PlannedRouteSummary` | 见下文 |
| `stages` | `RouteStageResult[]` | 每个规划阶段的结果 |
| `reasons` | `string[]?` | 失败时：为什么没有路线（英文） |
| `reasonDetails` | `RouteFailureReason[]?` | 同一批原因的数据，见 [结构化步骤](#directions) |
| `error` | `{ code, message, params? }?` | 失败时：错误代码、消息（英文）和消息里的值 |

The Barn → Centennial Hall（0.15.1 实测）：`distanceMeters` 988，`estimatedSeconds` 995.7，13 个路线段，47 条边，`floors` 为 `01-188:0B → 01-182:0B → 01-182:01 → name:Graduate Hotel:02 → 01-158:03 → 01-103:02`。

## 路线段 PlannedRouteLeg {#legs}

| 字段 | 说明 |
|---|---|
| `mode` | 显示类型，见下表 |
| `geometry` | 这一段的几何 |
| `distanceMeters`、`estimatedSeconds` | 长度、估算时间（外部 Provider 段用 Provider 的时间） |
| `from`、`to` | `LegEndpoint`：`nodeId?`、`buildingId?`、`floor?`、`lat`、`lng`、`label?` |
| `edgeIds` | 这一段的边；外部 Provider 段为空 |
| `providerId`、`source` | `local-gopher-way` / `local-osm` / 外部 Provider ID；`'local' \| 'external'` |
| `buildingId`、`fromFloor`、`toFloor` | 室内段所在建筑和楼层 |
| `status` | 这一段最差的状态（`closed` > `restricted` > `unknown` > `open`） |
| `segments` | `PlannedRouteSegment[]`：每条边一项，`{ edgeId, geometry, status, lengthMeters, schematic? }`，用于高亮和点击 |
| `instructions` | 说明文字（**英文**），例如 `Take the elevator in McNamara Alumni Ctr from floor 0B to floor 01.` |
| `directions` | 同样的步骤作为数据（`RouteDirection[]`），用来生成其他语言的文字，见 [结构化步骤](#directions) |
| `warnings` | 只属于这一段的警告 |

### 路线段类型 {#leg-modes}

| `mode` | 含义 | `ROUTE_MODE_COLORS` | `ROUTE_MODE_LABELS` |
|---|---|---|---|
| `gopher-way` | 官方 Gopher Way 路线线段 | `#7a0019` | `Gopher Way` |
| `indoor-hallway` | 同一建筑内的连接（直线，确切走法不在数据中） | `#a23b5c` | `Indoor hallway` |
| `entrance` | 建筑入口和 Gopher Way 之间（直线，推断） | `#6b4fa0` | `Building entrance` |
| `outdoor-connector` | Gopher Way 入口之间的短距离室外步行 | `#1d64d8` | `Short outdoor walk` |
| `outdoor-walk` | 室外路线（`outdoor-only` 或完整 fallback） | `#1d64d8` | `Outdoor walk` |
| `stairs` | 楼梯 | `#b45309` | `Stairs` |
| `elevator` | 电梯 | `#b45309` | `Elevator` |
| `floor-transition` | 楼层转换（楼层名称变化等） | `#b45309` | `Floor change` |

`ROUTE_MODE_COLORS` 和 `ROUTE_MODE_LABELS` 从根入口 `umn-campus-map` 导入（不是 `umn-campus-map/routing`）。`CampusMap` 用同样的颜色绘制，所以图例和列表应该用这两个常量。标签只有英文；中文标签由应用提供（本站 `route-format.ts` 的 `LEG_LABELS`）。

## 结构化步骤 RouteDirection {#directions}

`instructions`、警告的 `message`、`reasons` 和 `error.message` 都只有英文。要显示其他语言，读对应的数据，自己生成文字：

| 英文文字 | 数据 | 英文由谁生成 |
|---|---|---|
| `leg.instructions` | `leg.directions: RouteDirection[]`（一一对应） | `formatRouteDirection` |
| `warning.message` | `warning.code` + `warning.params` + `warning.providerId` | `formatRouteWarning` |
| `route.reasons` | `route.reasonDetails: RouteFailureReason[]`（一一对应） | `formatRouteFailureReason` |
| `route.error.message` | `route.error.code` + `route.error.params` | `formatRouteError` |

规划器生成的段一定有 `directions`。自己写的 Provider 直接返回的段可以没有，这时用 `instructions`（`getRouteDirections` 会把它们当作 `provider-text`）。

| `kind` | 字段（另有 `buildingId?`、`buildingName?` 的标 ★） | 对应的段 |
|---|---|---|
| `follow-network` ★ | `networkName`、`floor?`、`distanceMeters` | `gopher-way` |
| `walk-indoors` ★ | `floor?`、`distanceMeters` | `indoor-hallway` |
| `take-elevator` / `take-stairs` ★ | `fromFloor?`、`toFloor?` | `elevator` / `stairs` |
| `floor-name-change` | `fromFloor?`、`toFloor?` | `floor-transition`（同一层，楼层名称变化） |
| `change-floor-in-building` ★ | `fromFloor?`、`toFloor?` | `floor-transition`（同楼互通，走法不在数据中） |
| `change-floor-unverified` | `fromFloor?`、`toFloor?` | `floor-transition`（连接未核实） |
| `enter-building` ★ | `networkName`、`entranceNodeId?`、`entranceName?`、`floor?` | `entrance`（进入） |
| `exit-building` ★ | `networkName`、`entranceNodeId?`、`entranceName?` | `entrance`（离开） |
| `walk-outdoors` | `distanceMeters`、`connector`、`toLabel?`、`toBuildingId?`、`providerId`、`external` | `outdoor-connector` / `outdoor-walk` |
| `provider-text` | `text`、`providerId` | Provider 自带的文字，只能原样显示 |
| `not-using-network` | `networkName` | 只出现在 `getRouteDirections` 的第一项 |

楼层是原始楼层名，没有楼层时为 `undefined`。`buildingName` 是路线数据里的名称（或 `buildingName` 选项的结果），换成自己的译名时用 `buildingId`。

```ts
import { formatRouteDirection, getRouteDirections, type PlannedRoute } from 'umn-campus-map/routing';

declare const route: PlannedRoute;
for (const step of getRouteDirections(route)) {
	if (step.kind === 'take-elevator') console.log('elevator', step.buildingName, step.fromFloor, step.toFloor);
	else console.log(formatRouteDirection(step));
}
```

警告的 `params` 只有几个代码有：`snap-distance`（`endpoint?`、`distanceMeters`；没有 `endpoint` 时是 Provider 步行两端未规划的距离）、`no-gopher-way`（`networkName`）、`stale-status`（`reason: 'live-unavailable' | 'snapshot-old'`、`updatedAt?`、`detail?`）、`provider-error`（`detail`）。`external-provider` 用 `providerId`。其他代码的文字是固定的，按 `code` 翻译即可。`detail` 是抛出的错误原文，没法翻译。

失败原因 `reasonDetails` 的 `kind`：`no-entrance-in-reach`（`endpoint`、`networkName`、`maxOutdoorMeters`）、`connectors-not-allowed`、`full-fallback-not-allowed`、`route-if-relaxed`（`relaxation`，`longer-outdoor-walks` 时还有 `maxOutdoorMeters`）。

错误 `error.params`（`RouteErrorParams`）：`endpoint?`（`'origin' | 'destination' | 'waypoint'`，加上 `waypointIndex`）、端点错误的值（`nodeId`、`accessPointId`、`buildingId`、`buildingName`、`floor`、`floors`、`maxSnapMeters`、`lat`、`lng`、`networkName`）、`no-route` 的 `variant: 'general' | 'network-only'`，以及 `invalid-endpoint` 的 `detail`。

CampusMap 用 `labels.directions`、`labels.failureReasons`、`labels.routeErrors` 生成这些文字，见 [CampusMap 集成](campus-map#look)。

## 转换 RouteTransition {#transitions}

| `type` | 含义 | 0.15.1 例子 |
|---|---|---|
| `enter-building` | 从入口进入建筑 | 进入 University Avenue Ramp（`01-188`），到 `0B` 层 |
| `exit-building` | 从入口离开建筑 | 离开 `01-103` |
| `elevator` | 乘电梯 | McNamara Alumni Ctr `0B → 01` |
| `stairs` | 走楼梯 | — |
| `floor-name-change` | 同一高度、两栋楼的楼层编码不同 | Graduate Hotel `02 → 03` |
| `same-building` | 同楼互通假设 | — |
| `unknown` | 经过 `transition:*` 占位节点 | — |

每项有 `nodeId?`、`buildingId?`、`fromFloor?`、`toFloor?`、`lat`、`lng`、`legIndex`（在 `legs` 中的位置）。可以在地图上标点，或在步骤列表中插入“乘电梯到 01 层”。

## 汇总 PlannedRouteSummary {#summary}

| 字段 | The Barn → Centennial Hall |
|---|---|
| `gopherWayMeters` | 314.3 |
| `indoorMeters` | 110（同楼连接、入口连接） |
| `outdoorMeters` | 461.4 |
| `externalMeters` | 0 |
| `gopherWayShare` | 0.318（显示为 32%） |
| `outdoorConnectors` | 2 |
| `floorChanges` | 2 |
| `longestOutdoorMeters` | 290.9 |

## 警告 RouteWarning {#warnings}

每个警告是 `{ code, severity: 'info' | 'warning' | 'error', message, edgeIds?, providerId?, params? }`。`message` 只有英文；UI 应按 `code`（和 `params`，见 [结构化步骤](#directions)）显示自己的文字（本站 `route-format.ts` 的 `WARNING_ADVICE`）。

| `code` | 含义 | 建议 UI 文字 |
|---|---|---|
| `estimated-times` | 时间是估算值 | “时间为估算值” |
| `status-unknown` | 有状态未知的线段 | “部分线段开放状态未知” |
| `assumed-open` | 按数据规则假定开放（没有实时状态） | “假定开放，未接入实时开放信息” |
| `restricted` | 经过受限线段 | “部分线段受限，可能无法通行” |
| `closed` | 经过关闭线段（只在 `avoidClosedSegments: false` 时出现） | “路线经过已关闭线段” |
| `inferred-connections` | 用到推断的连接 | “部分连接是根据数据推断的” |
| `unknown-connections` | 用到占位连接 | “部分连接未经确认” |
| `unknown-accessibility` | 有无障碍状态未知的边 | “部分路段无障碍情况未知” |
| `card-access-unknown` | 门禁 / U Card 未知 | “部分门可能需要 U Card” |
| `same-building-assumption` | 假设同一建筑的各部分互通 | “假设楼内互通，具体走法不在数据中” |
| `schematic-geometry` | 线是两点直线，不是实际走法 | “地图上的直线只是示意” |
| `outdoor-rule` | 室外道路按数据规则视为可通行 | “室外路段未考虑天气、施工和交通” |
| `outdoor-stairs` | 室外有台阶 | “室外路段有台阶” |
| `direction-unknown` | 有方向未知的边 | “部分路段的通行方向未知” |
| `snap-distance` | 坐标端点到路网的距离未计入路线 | “起点 / 终点到路网之间的一小段未规划” |
| `synthetic-entrance` | 使用推定入口 | “入口位置是推定的” |
| `external-provider` | 路线段来自外部 Provider | “部分路线来自外部服务” |
| `no-gopher-way` | 完整室外 fallback，不使用 Gopher Way | “这条路线不使用 Gopher Way” |
| `provider-error` | 某个 Provider 失败（已改用下一个） | “外部服务失败，已改用本地数据” |
| `stale-status` | 状态数据过期，或实时状态获取失败 | “开放信息可能过期” |

The Barn → Centennial Hall 的整条路线警告（全部 `info`）：`estimated-times`、`schematic-geometry`、`outdoor-rule`、`assumed-open`、`inferred-connections`、`unknown-accessibility`、`card-access-unknown`、`same-building-assumption`。

> [!WARNING]
> 不要因为警告都是 `info` 就隐藏它们。`unknown-accessibility`、`card-access-unknown`、`assumed-open` 都意味着“这条路线**可能**走不通”。最少要在路线摘要里列出警告代码对应的一句话，详情可以折叠。

## 在 UI 中显示一条路线 {#ui}

最少显示：

1. 策略（`routeStrategy`）和 Gopher Way 比例；
2. 总距离和“约 N 分钟”；
3. 每个路线段：类型（颜色）、长度、说明；
4. 转换（电梯、楼梯、进出建筑）；
5. 警告；
6. 如果 `routeStrategy` 是 `full-external-fallback` 或 `outdoor-only`，在顶部醒目说明“不经过 Gopher Way”；
7. 数据版本（`graph.manifest.version`）。

```svelte
<script lang="ts">
	import { ROUTE_MODE_COLORS } from 'umn-campus-map';
	import type { PlannedRoute } from 'umn-campus-map/routing';

	let { route }: { route: PlannedRoute } = $props();
	const minutes = $derived(Math.max(1, Math.round(route.estimatedSeconds / 60)));
</script>

{#if route.status === 'success'}
	<p>{Math.round(route.distanceMeters)} m · 约 {minutes} 分钟 · Gopher Way {Math.round(route.summary.gopherWayShare * 100)}%</p>
	<ol>
		{#each route.legs as leg, i (i)}
			<li style:border-left="4px solid {ROUTE_MODE_COLORS[leg.mode]}">
				{leg.mode} · {Math.round(leg.distanceMeters)} m · {leg.instructions.join(' ')}
			</li>
		{/each}
	</ol>
	<ul>
		{#each route.warnings as warning (warning.code)}
			<li>{warning.code}</li>
		{/each}
	</ul>
{:else}
	<p>{route.error?.message}</p>
	<ul>
		{#each route.reasons ?? [] as reason (reason)}
			<li>{reason}</li>
		{/each}
	</ul>
{/if}
```

本站的 `RouteSummary.svelte` 是完整版本（中英文标签、警告建议、可点击的路线段、阶段、校验结果）。

## 在地图上显示 {#map}

把结果交给 `CampusMap`：

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import type { PlannedRoute, PlannedRouteLeg } from 'umn-campus-map/routing';

	let { route }: { route: PlannedRoute | null } = $props();
	let activeEdgeIds = $state<string[]>([]);

	function selectLeg(leg: PlannedRouteLeg) {
		activeEdgeIds = leg.edgeIds;
	}
</script>

<div style="height: 60vh">
	<CampusMap
		variant="fill"
		gopherWaySources={bundledGopherWaySources}
		gopherWayMode
		plannedRoute={route}
		activeRouteEdgeIds={activeEdgeIds}
		onRouteEdgeClick={(_edgeId, leg) => selectLeg(leg)}
	/>
</div>
```

- 路线按 `mode` 着色；有 A / B 标记、电梯 / 楼梯图标；关闭的线段用红色标出。
- 新路线绘制后地图会自动缩放到路线范围（同一个 `route.id` 不会重复缩放）。
- `activeRouteEdgeIds` 高亮当前步骤；外部 Provider 段没有边 ID，无法用它高亮。
- 详见 [CampusMap 集成](campus-map)。

## 校验结果 {#validate}

在开发环境和测试中，对每条成功的路线调用 `validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters })`。`maxOutdoorDistanceMeters` 必须与规划时的值相同，否则会误报：

```ts
import { loadRouteGraph, planHybridRoute, validatePlannedRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
console.log(validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: 350 }).ok); // true
console.log(validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: 250 }).errors);
// [{ check: 'outdoor', message: 'connector of 290.9 m exceeds 250 m', id: 'leg 12' }]
```

## 结果的生命周期 {#lifecycle}

- `PlannedRoute` 属于**某个数据版本和某次状态**。数据更新、状态刷新或偏好变化后应重新规划，而不是修改旧结果。
- 不要把 `PlannedRoute`（几何、边 ID）存进数据库；保存起终点和偏好，打开时重新规划，见 [收藏路线和个人数据](personal-data)。
- `id` 只在当前页面会话中有意义。
