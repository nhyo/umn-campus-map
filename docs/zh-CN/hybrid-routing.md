---
title: Gopher Way 优先混合路线
description: planHybridRoute 的四个规划阶段、四种路线策略、全部偏好和默认值、成本规则、完整室外 fallback 和 no-route 处理。
sources:
  - src/lib/routing/hybrid-planner.ts
  - src/lib/routing/hybrid-types.ts
  - src/lib/routing/engine.ts
---

# Gopher Way 优先混合路线

## planHybridRoute {#plan-hybrid-route}

```ts
import { loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-050' }, // The Barn
	destination: { buildingId: '01-068' }, // Centennial Hall
	preferences: {
		preferGopherWay: true,
		maxOutdoorDistanceMeters: 350,
		requireAccessible: false
	},
	allowFullExternalFallback: false
});

console.log(route.status, route.routeStrategy, Math.round(route.distanceMeters));
// success gopher-way-with-outdoor-connector 988
console.log(route.stages);
// [{ stage: 'gopher-way-only', outcome: 'no-path', note: 'the Gopher Way alone does not connect the endpoints' },
//  { stage: 'hybrid-local', outcome: 'found' }]
```

| | |
|---|---|
| 用途 | 推荐使用的唯一路线规划入口 |
| 导入 | `import { planHybridRoute } from 'umn-campus-map/routing'` |
| 参数 | `PlanHybridRouteInput`（见下表） |
| 返回 | `Promise<PlannedRoute>`，见 [路线结果](route-results) |
| 抛错 | 路线问题**不抛错**，都在 `status` 中返回；只有不传 `graph` 且数据加载失败时会拒绝（rejected Promise） |
| 什么时候调用 | 用户点击“规划”、打开保存的路线、偏离路线需要重新规划时 |
| 是否封装 | 是：应用应只通过一个模块调用它（本站 `route-planner.ts` 的 `planRouteForUi`） |

### 输入 {#input}

| 字段 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `graph` | `RouteGraph` | 自动加载并缓存 | **建议总是传入**，见 [数据加载](data-loading#cache) |
| `origin` / `destination` | `HybridRouteEndpoint \| string` | — | 见 [端点解析](endpoints) |
| `waypoints` | `(HybridRouteEndpoint \| string)[]` | `[]` | 按顺序经过；每一段单独规划后合并，`routeStrategy` 取各段中最“宽”的策略 |
| `preferences` | `Partial<HybridRoutePreferences>` | 见下表 | |
| `allowOutdoorConnector` | `boolean` | — | `preferences.allowOutdoorFallback` 的简写，**优先于** `preferences` 中的值 |
| `allowFullExternalFallback` | `boolean` | — | `preferences.allowFullExternalFallback` 的简写，**优先于** `preferences` 中的值 |
| `providers` | `RoutingProviders` | 无 | `outdoorRouting`、`routeStatus`，见 [外部 Provider](providers) |
| `maxCandidateAccessPoints` | `number` | 5 | 阶段 3：每一侧尝试的 Gopher Way 入口数 |
| `maxCandidatePairs` | `number` | 9 | 阶段 3：尝试的入口对数 |
| `buildingName` | `BuildingNamer` | 路线数据中的名称 | `(buildingId) => string \| undefined`，用于英文路线说明 |
| `loadOptions` | `LoadRouteDataOptions` | — | 不传 `graph` 时加载数据用 |
| `maxSnapMeters` | `number` | 75 | 坐标端点的吸附半径 |

## 四个规划阶段 {#stages}

```mermaid
flowchart TD
  S[解析端点] -->|失败| I[status: invalid-input]
  S --> A{preferGopherWay<br/>且两端都有网络节点?}
  A -- 是 --> A1[阶段 1 gopher-way-only<br/>只走 Gopher Way]
  A -- 否 --> B
  A1 -- found --> R1[gopher-way-only]
  A1 -- no-path --> B{allowOutdoorFallback?}
  B -- 是 --> B1[阶段 2 hybrid-local<br/>Gopher Way + 本地室外连接<br/>每段 ≤ maxOutdoorDistanceMeters]
  B1 -- found --> R2[gopher-way-with-outdoor-connector<br/>或 outdoor-only]
  B1 -- no-path --> C{配置了 outdoorRouting?}
  C -- 是 --> C1[阶段 3 hybrid-provider<br/>外部 Provider 走端点一侧]
  C -- 否 --> D
  C1 -- found --> R2
  C1 -- no-path --> D
  B -- 否 --> D{allowFullExternalFallback?}
  D -- 是 --> D1[阶段 4 full-external-fallback<br/>Provider 链 + 本地 OSM]
  D1 -- found --> R4[full-external-fallback<br/>+ no-gopher-way 警告]
  D1 -- 全部失败 --> PE[status: provider-error]
  D -- 否 --> NR[status: no-route + reasons]
```

| 阶段（`stage`） | 做什么 | 结果 `outcome` |
|---|---|---|
| `gopher-way-only` | 不使用室外连接，只在 Gopher Way 网络中搜索。`preferGopherWay: false` 或某个端点吸附到室外节点时跳过 | `found` / `no-path` / `skipped` |
| `hybrid-local` | 允许在 Gopher Way 入口之间走室外 OpenStreetMap 道路，每段室外步行不超过 `maxOutdoorDistanceMeters`。`allowOutdoorFallback: false` 时跳过 | `found` / `no-path` / `skipped` |
| `hybrid-provider` | 用 `providers.outdoorRouting` 规划端点一侧到附近 Gopher Way 入口的室外段。没有配置 Provider 时跳过 | `found` / `no-path` / `skipped` |
| `full-external-fallback` | **只有** `allowFullExternalFallback: true` 时执行：把整条路线交给 Provider 链，最后总是追加本地 OSM Provider | `found`（`note` 是 Provider ID）/ `error` / `skipped` |

`route.stages` 按执行顺序记录每个阶段，`note` 是英文说明。成功时，`stages` 只包含到成功阶段为止的记录。

## 四种路线策略 {#strategies}

| `routeStrategy` | 含义 | UI 应该 |
|---|---|---|
| `gopher-way-only` | 全程 Gopher Way（以及 Gopher Way 建筑内部连接） | 正常显示 |
| `gopher-way-with-outdoor-connector` | Gopher Way 加上一段或多段短距离室外步行 | 突出显示室外段的长度和位置 |
| `outdoor-only` | 阶段 2 / 3 找到的路线里没有 Gopher Way 段（例如两栋相邻的非 Gopher Way 建筑） | 说明“这条路线不经过 Gopher Way” |
| `full-external-fallback` | 完整室外路线，来自 Provider 或本地 OSM | **必须**醒目提示：不是 Gopher Way 路线；有 `no-gopher-way` 警告 |
| `none` | 没有路线（`status !== 'success'`） | 显示错误和 `reasons` |

> [!NOTE]
> 阶段名和策略名有重叠但不是一回事：阶段 `hybrid-local` 可以产生策略 `gopher-way-with-outdoor-connector` 或 `outdoor-only`；阶段 `gopher-way-only` 一般产生同名策略。UI 显示的应是 `routeStrategy`，`stages` 用于解释“为什么不是纯 Gopher Way”。

## 偏好 {#preferences}

`HybridRoutePreferences`，默认值来自导出的常量 `DEFAULT_HYBRID_ROUTE_PREFERENCES`（冻结对象）：

| 字段 | 默认 | 作用 |
|---|---|---|
| `preferGopherWay` | `true` | 先尝试纯 Gopher Way；为 `false` 时跳过阶段 1 |
| `allowOutdoorFallback` | `true` | 允许 Gopher Way 入口之间的短距离室外步行（阶段 2、3） |
| `allowFullExternalFallback` | `false` | 允许阶段 4 的完整室外路线 |
| `maxOutdoorDistanceMeters` | `350` | 每**一段**室外步行的上限（米），不是室外总长 |
| `requireAccessible` | `false` | 无障碍：排除楼梯和 `accessible: false` 的边 |
| `allowUnknownAccessibility` | `true` | 配合 `requireAccessible`：`accessible: 'unknown'` 的边也可以使用（**数据规则**） |
| `avoidStairs` | `false` | 不走楼梯（包括室外 `highway=steps`） |
| `avoidElevators` | `false` | 不走电梯 |
| `preferIndoor` | `true` | 室外边成本 × 1.5 |
| `avoidFloorChanges` | `false` | 每次换层加 120 秒成本 |
| `avoidClosedSegments` | `true` | 不使用关闭 / 部分关闭的线段；`false` 时允许，但关闭 +900、限制 +300 秒成本 |
| `allowUnknownConnections` | `false` | 允许 `connectionConfidence: 'unknown'` 的占位连接（0.15.1 数据中没有这种边） |
| `preferShortestDistance` | `false` | 按距离而不是时间计算成本 |
| `preferShortestTime` | `true` | 按估算时间计算成本 |

`resolvePreferences(request)` 返回合并后的完整偏好，规则是：

1. `{ ...DEFAULT_HYBRID_ROUTE_PREFERENCES, ...request.preferences }`；
2. 有 `allowOutdoorConnector` 时覆盖 `allowOutdoorFallback`；有 `allowFullExternalFallback` 时覆盖同名偏好；
3. `preferShortestDistance: true` 且没有显式设置 `preferShortestTime` 时，把 `preferShortestTime` 设为 `false`。

```ts
import { resolvePreferences } from 'umn-campus-map/routing';

const prefs = resolvePreferences({
	origin: { buildingId: '01-165' },
	destination: { buildingId: '01-152' },
	preferences: { preferShortestDistance: true }
});
console.log(prefs.preferShortestTime, prefs.maxOutdoorDistanceMeters); // false 350
```

> [!DANGER]
> **`requireAccessible: true` 并不保证无障碍。** 默认的 `allowUnknownAccessibility: true` 让 `unknown` 的边照常使用（0.15.1 中 884 条边的无障碍状态是 `unknown`，只有 774 条是 `true`）。结果中会有 `unknown-accessibility` 警告，UI 必须把它显示出来。只想使用“已知无障碍”的边时，同时设置 `allowUnknownAccessibility: false`。在 0.15.1 数据中，这样做对很多起终点会得到 `no-route`，`reasons` 会提示“允许无障碍未知的边后有路线”。

### 成本规则 {#costs}

| 规则 | 值 | 来源 |
|---|---|---|
| 基础成本 | 估算秒数（`preferShortestTime`）或米数（`preferShortestDistance` 且不按时间） | `edgeCost` |
| 室外边 | × 1.5（`preferIndoor`） | `OUTDOOR_COST_FACTOR` |
| 每段室外连接 | + 30 | `CONNECTOR_PENALTY` |
| 换层 | + 120（`avoidFloorChanges`；进出转换节点各 60） | `FLOOR_CHANGE_PENALTY` |
| 楼梯 | + 10（总是） | `STAIRS_PENALTY` |
| 关闭线段 | + 900（仅 `avoidClosedSegments: false`） | `CLOSED_PENALTY` |
| 受限线段 | + 300（仅 `avoidClosedSegments: false`） | `RESTRICTED_PENALTY` |
| 没有估算时间的边 | 长度 / 1.2 m/s | `edgeSeconds` |

这些常量没有导出，只在这里说明以便理解路线选择。时间是估算值，不是官方步行时间。

## 室外连接和最大室外距离 {#outdoor-connector}

- 阶段 2 只在**本地室外路网**（打包的 OpenStreetMap 步行道路）上找室外连接，不需要网络请求或 API Key。
- 每段室外连接都受 `maxOutdoorDistanceMeters` 限制。The Barn → Centennial Hall 在默认 350 m 时有两段室外连接：171 m 和 291 m（`summary.longestOutdoorMeters` 为 290.9），总长 988 m。用 0.15.1 数据实测不同上限：

| `maxOutdoorDistanceMeters` | 结果 |
|---|---|
| 350（默认） | `gopher-way-with-outdoor-connector`，988 m，最长室外段 290.9 m |
| 250 / 200 | `gopher-way-with-outdoor-connector`，1052.8 m，最长室外段 176 m（换了一组入口） |
| 100 | `no-route`；`reasons` 包括 `A route exists if you allow outdoor walks up to 200 m.` |
| 0 | `no-route`：两端都是非 Gopher Way 建筑，走不到任何 Gopher Way 入口 |

- 建议在 UI 里提供 0–1000 m 的滑块，步长 25 m，默认 350，并在旁边显示当前路线的最长室外段。
- `findNearbyGopherWayAccessPoints(graph, endpoint, { limit?, maxDistanceMeters?, preferences? })` 返回端点附近可用的 Gopher Way 入口，按**沿室外道路的步行距离**排序（不是直线距离），可以用来向用户解释“最近的 Gopher Way 入口在哪里”：

```ts
import { findNearbyGopherWayAccessPoints, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const nearby = findNearbyGopherWayAccessPoints(graph, { buildingId: '01-050' }, { limit: 3 });
for (const entrance of nearby) {
	console.log(entrance.buildingName, entrance.walkingDistanceMeters, entrance.straightDistanceMeters, entrance.accessible);
}
// University Avenue Ramp 170.5 136.7 true
// University Avenue Ramp 251.7 97.8 true
// McNamara Alumni Ctr 273 182.7 true
```

注意第二个入口直线只有 97.8 m，但沿道路要走 251.7 m：这正是不按直线距离排序的原因。

## 完整室外 fallback {#full-external-fallback}

`allowFullExternalFallback` **默认 `false`**。只有用户明确选择“允许完整室外路线”时才应设为 `true`，并且不应作为默认偏好保存。

| | `outdoor-connector`（阶段 2 / 3） | `full-external-fallback`（阶段 4） |
|---|---|---|
| 是否使用 Gopher Way | 是，室外只是连接段 | **否** |
| 室外段长度 | 每段 ≤ `maxOutdoorDistanceMeters` | 无限制 |
| 路线段 `mode` | `outdoor-connector` | `outdoor-walk` |
| 默认是否允许 | 是 | 否 |
| 警告 | `outdoor-rule` 等 | 另有 `no-gopher-way` |

例子：St. Paul 校区的 `02-322` → Keller Hall（`01-165`），两地之间没有 Gopher Way，也没有短距离连接：

```ts
import { loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const strict = await planHybridRoute({ graph, origin: { buildingId: '02-322' }, destination: { buildingId: '01-165' } });
console.log(strict.status, strict.reasons);
// no-route ['A full outdoor route is not allowed (allowFullExternalFallback: false).']

const fallback = await planHybridRoute({
	graph,
	origin: { buildingId: '02-322' },
	destination: { buildingId: '01-165' },
	allowFullExternalFallback: true
});
console.log(fallback.routeStrategy, Math.round(fallback.distanceMeters), fallback.providerIds);
// full-external-fallback 4826 ['local-osm']
console.log(fallback.warnings.map((w) => w.code));
// ['no-gopher-way', 'estimated-times', 'outdoor-stairs', 'outdoor-rule', 'snap-distance']
```

阶段 4 的 Provider 链是 `[...providers.outdoorRouting, 本地 OSM]`：调用方配置的远程 Provider 先试，失败时记录 `provider-error` 警告并试下一个，最后总有本地 OSM。全部失败时 `status: 'provider-error'`。

## 没有路线时 {#no-route}

`status` 为 `no-route` 时，`reasons` 是英文说明（同样的内容作为数据在 `reasonDetails` 里，见 [结构化步骤](route-results#directions)），可能包括：

| `reasons` 中的句子 | 含义 |
|---|---|
| `No usable Gopher Way entrance can be reached within N m of outdoor walking from the origin.` | 起点附近 N m 内没有可用的 Gopher Way 入口 |
| `… from the destination.` | 终点同上 |
| `Outdoor connectors are not allowed (allowOutdoorFallback: false).` | 关闭了室外连接 |
| `A full outdoor route is not allowed (allowFullExternalFallback: false).` | 没有允许完整室外路线 |
| `A route exists if you allow edges whose accessibility is unknown.` | 放宽此项后有路线 |
| `A route exists if you drop the accessibility requirement.` | 同上 |
| `A route exists if you allow closed or partly closed segments.` | 同上 |
| `A route exists if you allow placeholder connections.` | 同上 |
| `A route exists if you allow stairs.` / `… allow elevators.` | 同上 |
| `A route exists if you allow outdoor walks up to 2N m.` | 把室外上限加倍后有路线 |
| `A route exists if you allow short outdoor connectors.` | 打开室外连接后有路线 |

UI 建议：把“放宽后有路线”的句子做成按钮（例如“允许室外步行到 700 m”），点击后用新偏好重新规划。**不要自动放宽**无障碍要求。

## 其他相关函数 {#related}

| 函数 | 说明 |
|---|---|
| `planGopherWayRoute(graph, origin, destination, preferences?, options?)` | **同步**，只做阶段 1，不用任何 Provider。适合“只看 Gopher Way 能不能到”。Keller Hall → Williamson Hall：`gopher-way-only`，434 m。端点无效时返回 `invalid-input`（`error.message` 没有 `origin: ` 前缀）。 |
| `createFallbackRoutePlanner(options)` | 返回 `{ graph(), plan(request) }`：把 `graph`、`providers`、默认偏好和 `buildingName` 固定下来，每次 `plan` 时合并请求偏好。适合在服务端或一个 store 里复用。 |
| `getRouteInstructions(route)` | 所有路线段的 `instructions`（英文）合成一个数组；`full-external-fallback` 时第一行是 `This route does not use the Gopher Way indoor network.`；失败时是 `[error.message]`。其他语言用 `getRouteDirections(route)` 取得步骤数据。 |
| `validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters? })` | 检查结果：边都存在、关闭的边没有显示成别的状态、`unknown` 无障碍已标出、室外段来自路网或有名字的 Provider、外部直线段 > 40 m 被拒绝、室外连接不超过上限。返回 `ValidationReport`（`warnings` 总为空）。 |
| `combineRouteLegs(legs, options)` | 把若干 `PlannedRouteLeg` 合成一条 `PlannedRoute`（自己拼接路线时用；一般不需要）。 |

## 在页面中试一试 {#demo}

下面是嵌入的交互 Demo，默认起点 The Barn、终点 Centennial Hall。可以调整偏好、打开“允许完整室外路线”，看 `stages`、`routeStrategy` 和警告怎么变化。完整版本见 [路线规划交互 Demo](demo)。

<div data-embed="route-demo"></div>
