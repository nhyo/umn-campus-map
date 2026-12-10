---
title: 错误、警告和限制
description: 应用层的错误分类与地图库实际返回值的对应关系、提示 / 警告分类、UI 文案，以及数据和功能的已知限制。
sources:
  - src/lib/routing/hybrid-planner.ts
  - src/lib/routing/endpoints.ts
  - src/lib/routing/planner.ts
  - DATA_SOURCES.md
---

# 错误、警告和限制

## 错误分类 {#categories}

地图库在不同函数中用不同方式报告失败（抛出 `EndpointError`、`PlannedRoute.status`、`RouteNotFound.reason`、拒绝的 Promise）。应用应把它们统一成一组类别，页面只按类别显示。本站 `route-planner.ts` 的 `RouteErrorCategory`：

| 类别 | 什么时候 | 地图库中的来源 | 用户看到 |
|---|---|---|---|
| `invalid-input` | 端点对象本身不合法（例如空对象）、偏好不合理 | `planHybridRoute` 返回 `status: 'invalid-input'`；`EndpointError` 代码 `empty-endpoint` | “请选择起点和终点” |
| `origin-not-found` | 起点无法解析 | 预检查 `resolveRouteEndpoint(origin)` 抛出 `EndpointError`；或 `invalid-input` 且 `error.message` 以 `origin: ` 开头；`planRoute` 的 `reason` | “找不到起点：{原因}”，标在起点输入框 |
| `destination-not-found` | 终点无法解析 | 同上（`destination: `） | “找不到终点：{原因}”，标在终点输入框 |
| `no-path` | 端点都有效，但在当前偏好下连不起来 | `status: 'no-route'`（`error.code: 'no-route'`）；`planRoute` 的 `no-path` | “在当前设置下没有路线”，列出 `reasons` 和可放宽的选项 |
| `provider-error` | 完整 fallback 中所有 Provider 都失败 | `status: 'provider-error'` | “外部路线服务不可用” |
| `data-load-error` | 路线数据下载或解析失败 | `loadRouteGraph()` 拒绝 | “路线数据加载失败”，带“重试”按钮 |

> [!NOTE]
> 地图库里**没有**名为 `origin-not-found` / `destination-not-found` / `no-path` / `data-load-error` 的 `planHybridRoute` 返回值。前三个只出现在旧的 `planRoute` 中；`planHybridRoute` 把端点问题都报告为 `invalid-input`。所以调用方要么在规划前分别预检查两个端点（本站做法），要么解析 `error.message` 的 `origin: ` / `destination: ` 前缀（不推荐：消息文字可能变化）。

### 端点错误代码到类别 {#endpoint-codes}

| `EndpointError.code` | 起点时 | 终点时 |
|---|---|---|
| `unknown-node`、`unknown-access-point`、`access-point-not-in-graph`、`unknown-building`、`floor-not-in-network`、`building-has-no-entrance`、`point-off-network` | `origin-not-found` | `destination-not-found` |
| `empty-endpoint` | `invalid-input`（本站简化为 `origin-not-found`） | `invalid-input`（本站简化为 `destination-not-found`） |

### 统一后的规划函数 {#plan-for-ui}

```ts
import { planHybridRoute, type HybridRouteEndpoint, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';
import { checkEndpoint } from '#site/map/route-endpoints.js';

type Outcome =
	| { kind: 'route'; route: PlannedRoute }
	| { kind: 'error'; category: 'invalid-input' | 'origin-not-found' | 'destination-not-found' | 'no-path' | 'provider-error'; message: string; route?: PlannedRoute };

export async function planForUi(graph: RouteGraph, origin: HybridRouteEndpoint, destination: HybridRouteEndpoint): Promise<Outcome> {
	const from = checkEndpoint(graph, origin);
	if (!from.ok) return { kind: 'error', category: 'origin-not-found', message: from.message };
	const to = checkEndpoint(graph, destination);
	if (!to.ok) return { kind: 'error', category: 'destination-not-found', message: to.message };

	const route = await planHybridRoute({ graph, origin, destination, allowFullExternalFallback: false });
	if (route.status === 'success') return { kind: 'route', route };
	const message = route.error?.message ?? 'No route.';
	if (route.status === 'invalid-input') return { kind: 'error', category: 'invalid-input', message, route };
	if (route.status === 'provider-error') return { kind: 'error', category: 'provider-error', message, route };
	return { kind: 'error', category: 'no-path', message, route };
}
```

`data-load-error` 在加载阶段处理（见 [数据加载](data-loading#failures)），不进入规划函数。

## 提示分类 {#notices}

成功的路线也可能需要特别提示。本站从 `route.warnings` 和 `summary` 派生出 `RouteNoticeCategory`：

| 类别 | 条件 | 提示 |
|---|---|---|
| `stale-status` | 有 `stale-status` 警告 | “开放信息可能已过期” |
| `unknown-accessibility` | 有 `unknown-accessibility` 警告 | “部分路段无障碍情况未知”；如果用户要求了无障碍，显示得更醒目 |
| `unknown-connections` | 有 `unknown-connections` 警告 | “路线使用了未经确认的连接” |
| `synthetic-entrance` | 有 `synthetic-entrance` 警告 | “入口位置是推定的，请以现场为准” |
| `provider-error` | 有 `provider-error` 警告（Provider 失败但有后备） | “外部服务失败，已改用本地数据” |
| `long-outdoor` | `summary.longestOutdoorMeters > 250` | “有一段较长的室外步行（{n} m）” |
| `non-gopher-way` | `routeStrategy` 为 `full-external-fallback` 或 `outdoor-only` | “这条路线不经过 Gopher Way” |

`long-outdoor` 的 250 m 阈值是本站的选择（`LONG_OUTDOOR_METERS`），不是地图库的规则。

## 必须显示的内容 {#must-show}

| 情况 | 必须 |
|---|---|
| 任何成功路线 | 显示“时间为估算值”；显示 `warnings` |
| `requireAccessible: true` 且有 `unknown-accessibility` | 明确说明“无障碍未经确认”，不能只显示“无障碍路线” |
| `full-external-fallback` | 顶部说明不使用 Gopher Way；只有用户主动开启时才会出现 |
| `assumed-open` | 说明开放状态未接实时数据 |
| `no-route` | 显示 `reasons`，不要显示空白地图 |
| 设备定位 `confidence` 为 `low` / `unknown` | 说明位置不准确 |

## 已知限制 {#limits}

### 数据 {#data-limits}

| 限制 | 0.8.0 实际情况 |
|---|---|
| 实时状态 | 没有。1 175 条状态全部按数据规则为 `open` |
| 无障碍 | 边的 `accessible`：`true` 774、`false` 79、`unknown` 884；线段：`unknown` 142、`false` 6、`true` 0 |
| 门禁 | 边的 `requiresCard`：`unknown` 754、`false` 983（入口的 `false` 来自数据规则） |
| 连接可信度 | 边：`official` 211、`inferred` 1 526、`unknown` 0（室外边不计） |
| 占位节点 | 8 个 `transition:*` 节点、20 条推断边，`needsManualReview: true`，**默认会使用**（转换类型 `unknown`） |
| 推定入口 | 121 个 `synthetic` 入口（建筑没有标注入口时取离道路最近的点） |
| 访问点楼层 | `access-points.geojson` 的 `floor` 总是 `'unknown'` |
| 楼层编码 | 建筑本地编码，不同建筑的同名编码不代表同一高度 |
| 室内走法 | 同楼连接和入口连接是直线示意（`schematic-geometry`） |
| 方向 | 全部双向（数据规则）；没有单向数据 |
| 时间 | 全部是估算值（步行速度、电梯等待时间等） |
| 覆盖范围 | Twin Cities 校区；`TWIN_CITIES_BOUNDS` 之外没有数据 |

### 功能 {#feature-limits}

| 限制 | 说明 |
|---|---|
| 楼层定位 | GPS 不能判断楼层；只能由用户选择 |
| 房间级导航 | 不支持；端点最细到建筑 + Gopher Way 楼层 |
| 多语言 | 地图上的文字可以用 `labels` 替换（内置简体中文 `CAMPUS_MAP_LABELS_ZH_CN`）；路线规划返回的说明、警告消息、`reasons`、`error.message` 是英文，但都带有结构化数据（`directions`、`params`、`reasonDetails`），可以生成其他语言，CampusMap 的步骤列表已按 `labels` 显示（见 [结构化步骤](route-results#directions)）；`notes`、`ROUTE_MODE_LABELS`、`floorLabel` 只有英文 |
| 中文搜索 | 本地搜索的规范化会去掉非 ASCII 字符，中文别名不起作用 |
| 底图 | 默认 OpenStreetMap 公共瓦片，需要联网；可以用 `tileUrl` 更换 |
| 建筑信息 | `building-info` 只有 87 栋 Gopher Way 建筑 |
| 远程 Provider 超时 | 地图库不设超时；由调用方的 `fetcher` 设置 |

## 文档与实现的差异 {#discrepancies}

| 位置 | 文档 / 类型说 | 实际 |
|---|---|---|
| `types.ts` 中 `GopherWaySources` 的注释 | 数据不随包提供 | 0.3.0 起随包提供（`umn-campus-map/gopher-way-data`） |
| `RouteDataManifest` 类型 | 没有 `projectRules` 字段 | `manifest.json` 中有 `projectRules`（类型未声明） |
| README：`searchResultToEndpoint` | 返回 `{ buildingId, floor?, accessPointId? }` | 还返回 `nodeId`、`label`；有 `accessPointId` 时 `buildingId` 为 `undefined` |
| `EndpointError` | — | `name` 为 `'Error'`；`EndpointErrorCode` 未从入口导出 |
| `floor-not-in-network` 消息 | — | 楼层列表末尾可能有空项（`02, 04, `） |
| 错误类别 | 常见写法中的 `origin-not-found` 等 | 只在 `planRoute` 中存在，见上文 |
| `allowUnknownAccessibility` 默认值 | “unknown 不等于可通行” | 规划时默认把 `unknown` 当作可通行（数据规则）；结果中用警告标出。显示时仍必须把 `unknown` 显示为“未知” |
| `planHybridRoute` 不传 `graph` | 自动加载 | 加载结果缓存在模块变量中，失败后也不会清除 |
| `provider-error` 警告消息 | — | 远程 Provider 失败时 ID 重复出现（`remote: remote: HTTP 503`） |
