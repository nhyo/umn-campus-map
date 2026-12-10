---
title: 数据模型
description: 地图展示数据、路线规划图数据、建筑搜索数据和外部 Provider 数据的区别；每个数据文件的作用、来源、加载方式和失败处理；三态字段。
sources:
  - DATA_SOURCES.md
  - src/lib/routing/types.ts
  - src/lib/types.ts
  - src/lib/gopher-way-data.ts
  - src/lib/routing/loader.ts
  - src/lib/data/routing/manifest.json
---

# 数据模型

> [!NOTE]
> 本页介绍自带数据的内容和来源。数据必须满足的格式约定（必需字段、一致性规则、版本）见[数据格式规范](data-spec)。

## 四类数据 {#data-kinds}

| 类别 | 文件 / 来源 | 谁读取 | 用途 | 是否需要自己解析 |
|---|---|---|---|---|
| 地图展示数据 | `src/lib/data/gopher-way/*.geojson`（4 个） | `CampusMap` | 绘制 Gopher Way 建筑、通道、路线线条 | **否**：只把 URL 传给 `gopherWaySources` |
| 路线规划图数据 | `src/lib/data/routing/*`（9 个） | `loadRouteGraph()` | 节点、边、入口、垂直连接、属性、状态、室外路网 | **否**：通过 `RouteGraph` 访问 |
| 建筑搜索数据 | `buildings.json`（在路线数据里）和 `CampusMapIndex` | `createLocalBuildingSearchProvider()` | 名称搜索、标注位置 | 否；结果用 `searchResultToEndpoint()` 转换 |
| 外部 Provider 数据 | 你自己的后端 / 第三方服务 | Provider 的 `responseMapper` | 远程搜索、室外路线、实时状态 | 是：自己写映射函数 |

> [!IMPORTANT]
> 地图展示数据和路线规划图数据是**两套不同的数据**。展示用的 `routes.geojson` 不能拿来自己建图：路线图在 `edges.geojson` 中已经切分、连接、加入了入口、电梯、楼层转换和 OpenStreetMap 室外路网，并带有来源和置信度。

## 地图展示数据 {#display-data}

这四个文件是 UMN ArcGIS Online 上 Gopher Way 图层的快照，与官方图层 `GW_FP_GROSS_AREA`（建筑楼层）、`GW_CIRCULATION_AREAS`（走廊）、`GW_ROUTE`（路线）、`GW_PORTION_DIFFERENT_LEVEL`（其他楼层的路段）逐要素一致，**只用于 `CampusMap` 绘制 Gopher Way 图层**。数据格式 2.0 的属性（`buildingId`、`floor`、`buildingName`、`featureId`）由 `npm run data:display:build` 从来源字段生成，来源字段原样保留。

| 文件 | 几何 | 要素数 | 主要属性 | 在地图上 |
|---|---|---|---|---|
| `buildings.geojson` | Polygon | 89 | `buildingId`、`floor`、`buildingName`；来源字段 `OBJECTID`、`SITE_BUILDING_FLOOR`（如 `01-212-0P`）、`BLDG_NAME_LABEL`、`FLOOR` | 连着 Gopher Way 的建筑楼层轮廓 |
| `hallways.geojson` | Polygon | 845 | `buildingId`、`floor`；来源字段 `OBJECTID`、`SITE_BUILDING_FLOOR`、`FLOOR` | 室内通道和隧道 |
| `routes.geojson` | LineString | 121 | `featureId`、`buildingId`、`floor`、`buildingName`；来源字段 `OBJECTID`、`SITE_BUILDING_FLOOR`、`BLDG_NAME_LABEL` | 同层 Gopher Way 路线 |
| `different-level.geojson` | LineString | 27 | 同上 | 跨楼层的路线段（虚线） |

**推荐加载方式**：导入 `bundledGopherWaySources`，原样传给 `CampusMap`。打包工具会把四个文件复制进构建产物。

```svelte
<script lang="ts">
	import { CampusMap, type GopherWayStatus } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';

	let status = $state<GopherWayStatus>('loading');
</script>

<CampusMap gopherWaySources={bundledGopherWaySources} gopherWayMode onStatusChange={(s) => (status = s)} />
{#if status === 'error'}<p role="alert">Gopher Way 图层加载失败，底图仍可使用。</p>{/if}
```

**也可以自托管**：`GopherWaySources` 是四个 URL 组成的对象，可以指向自己 CDN 上的同名文件。

**过期、缺失、失败**：`onStatusChange` 报告 `unconfigured`（没传 `gopherWaySources`，只显示底图，Gopher Way 开关不可用）、`loading`、`ready`、`error`。`error` 时底图和路线图层仍然工作；界面应显示一行提示，不要阻止路线功能。

> [!NOTE]
> 与源码注释的差异：`src/lib/types.ts` 中 `GopherWaySources` 的注释仍写着“The data itself is not bundled with this package: the host app serves it”。这是 0.1.x 的说法；从 0.3.0 起数据随包发布，经由 `umn-campus-map/gopher-way-data` 导出。以实现为准。

## 路线规划数据 {#routing-data}

`src/lib/data/routing/` 下 9 个文件，由地图库的 `scripts/build-routing-data.mjs` 从 UMN ArcGIS 图层和 OpenStreetMap 生成。使用方**不直接读取**这些文件，而是通过 `loadRouteGraph()` 得到 `RouteGraph`。

| 文件 | 大小 | 作用 | 来源 | 解析后 |
|---|---|---|---|---|
| `manifest.json` | 14 KB | 版本、生成时间、来源、覆盖范围、阈值、估算参数、统计、人工复核项 | 构建脚本 | `graph.manifest` |
| `nodes.geojson` | 0.9 MB | Gopher Way 节点、入口、电梯、楼梯、楼层转换、指路点 | GW_ROUTE 等 + 推导 | `graph.nodes`、`graph.nodeById` |
| `edges.geojson` | 1.9 MB | 室内边：Gopher Way、同楼连接、楼间连接、电梯、楼梯、楼层转换、入口连接 | 同上 + 数据规则 | `graph.edges`、`graph.edgeById`、`graph.adjacency` |
| `access-points.geojson` | 0.6 MB | 建筑入口、无障碍室内连接点 | Accessible_Exterior_Entrances | `graph.accessPoints`、`graph.accessPointById` |
| `vertical-connectors.geojson` | 0.4 MB | 电梯、楼梯、楼层名称变化 | GW_ELEVATORS、GW_FP_LINES_STAIRS、GW_FLOOR_NAME_CHANGE、无障碍地图电梯 | `graph.verticalConnectors`、`graph.connectorById` |
| `segment-attributes.json` | 0.2 MB | 每条官方线段（148 条）的无障碍、结构、环境、状态、来源 | GW_ROUTE + 无障碍图层 | `graph.segmentAttributes`、`graph.attributesBySegment` |
| `route-status.json` | 0.4 MB | 打包状态快照（1175 条：线段、垂直连接、入口） | 数据规则（全部 `open`） | `graph.routeStatus`、`graph.statusByTarget` |
| `outdoor-network.json` | 2.8 MB | OpenStreetMap 室外步行网络（紧凑格式） | Overpass API，ODbL | 并入 `graph.nodes` / `graph.edges`（`osm:*`） |
| `buildings.json` | 0.1 MB | 可作为起终点的 304 栋建筑 | EGISADMIN_BUILDING_POLYGON_HOSTED | `graph.buildings` |

0.15.1 打包数据解析后：30 758 个节点、45 265 条边（其中室外 29 490 个节点、43 528 条边）、626 个访问点、401 个垂直连接、304 栋建筑（88 栋有 Gopher Way）。

### manifest.json {#manifest}

| 字段 | 0.15.1 的值 | 用途 |
|---|---|---|
| `version` | `2.0.0` | 数据格式版本；保存路线时记录它 |
| `network` | `{ name: 'Gopher Way' }` | 通道网络的名称，用在路线说明里 |
| `generatedAt` | `2026-12-03T10:27:10.119Z` | 数据生成时间；在“关于数据”中显示 |
| `sourceRetrievedAt` / `sourceUpdatedAt` | 2026-12-03 / 2026-12-02 | 源数据下载时间 / 源图层最后编辑时间 |
| `sourceName` | UMN ArcGIS Online（Gopher Way 和无障碍地图图层） | 数据来源说明 |
| `coverage` | East Bank、West Bank（site 01），St. Paul（site 02） | 覆盖范围 |
| `staleAfterSeconds` | `604800`（7 天） | `getRouteStatusFreshness()` 用它判断状态是否过期 |
| `staleNote` | 不使用实时状态，所有连接按数据规则开放 | 在 UI 的数据说明中展示 |
| `thresholdsMeters` | 如 `entranceNodeMeters: 5`、`entranceOutdoorMeters: 40`、`gapCandidateMeters: 5` | 推导连接用的距离阈值 |
| `estimates` | `walkingMetersPerSecond: 1.2`、`stairsMetersPerSecond: 0.6`、`elevatorFixedSeconds: 45`、`entranceFloorChangeSeconds: 120` 等 | 时间估算参数（默认估算值，不是官方数据） |
| `counts` | 各类节点、边、置信度、建筑数量 | 统计 |
| `needsManualReview` | 8 项，全部是 `floor-transition` 占位 | 需要人工核实的楼层转换 |
| `sources`、`outdoorSource` | 14 个 ArcGIS 图层；OpenStreetMap（ODbL 1.0） | 来源和许可 |
| `snapshotCheck` | `matchesOfficial: true` | 打包快照与官方图层一致（可选字段） |

> [!NOTE]
> 与类型的差异：`manifest.json` 还有一个 `projectRules: string[]` 字段（即下面的数据规则），但 `RouteDataManifest` 类型没有声明它。读取时用 `(graph.manifest as RouteDataManifest & { projectRules?: string[] }).projectRules`。

### 数据规则 {#data-rules}

0.7.0 / 0.8.0 起，数据按维护者制定的**数据规则**生成（`manifest.json` 中的字段名是 `projectRules`，运行时文字中写作 `project rule`）。这些规则让路线“能走通”，但不是官方事实；UI 必须把它们说成“假定”。

| 规则 | 影响的字段 / 警告 |
|---|---|
| 不使用实时状态，所有连接开放、双向 | `status: 'open'`、`statusSource: 'project rule: …'` → 警告 `assumed-open` |
| 入口通向所在建筑每一层，可进可出，不检查门禁 | 入口节点 `requiresCard: false`、`entrance-connection` 边 → `same-building-assumption` |
| 楼层编码变化按连通处理 | `floor-transition` 边；没有官方点时是 `transition:*` 占位 |
| 断点距离小于阈值就连上 | `connectionConfidence: 'inferred'` |
| 电梯和楼梯通向所在建筑每一层 | `floorsBasis` 说明；`inferred` 边 |
| 没有标注入口的建筑在离室外道路最近处进入 | 入口节点 `synthetic: true` → 警告 `synthetic-entrance` |
| 室外道路没有限制 | 室外边 `status: 'open'` → 警告 `outdoor-rule` |
| 无障碍未知时默认可通行 | 规划偏好 `allowUnknownAccessibility` 默认 `true` → 警告 `unknown-accessibility` |

## 来源与置信度 {#confidence}

每条记录都继承 `Provenance`：`source`、`sourceLayer`、`sourceObjectId`、`sourceUrl`、`sourceUpdatedAt`、`convertedAt`。连接还有 `connectionConfidence`：

| 值 | 含义 | 0.15.1 室内边数量 | UI 措辞 |
|---|---|---|---|
| `official` | 官方图层自己的几何（Gopher Way 线） | 211 | “官方路线” |
| `inferred` | 按书面规则推导（共享顶点、距离阈值、数据规则） | 1 526 | “根据数据推断” |
| `unknown` | 占位，需人工复核；规划默认不用（`allowUnknownConnections: false`） | 0（0.15.1 中没有） | “未核实，可能不存在” |

区分 local / external：路线段 `leg.source` 为 `local`（包内数据：`providerId` 为 `local-gopher-way` 或 `local-osm`）或 `external`（Provider 返回，`providerId` 为 Provider 的 ID）。

## 三态字段 {#tristate}

```ts no-check
export type Tristate = boolean | 'unknown';
```

`accessible`、`requiresCard`、`poweredDoor`、`interiorBuildingConnection`、`connectsToGopherWay` 都是三态：`true`、`false` 或 `'unknown'`。`status` 是四态：`'open' | 'closed' | 'restricted' | 'unknown'`。

> [!DANGER]
> **`unknown` 不能自动当作 `true`。**
> - `accessible: 'unknown'` 不能描述成“无障碍”。0.15.1 中 148 条官方线段有 142 条是 `unknown`、6 条是 `false`，**没有一条是 `true`**。
> - `requiresCard: 'unknown'` 不能描述成“不需要门禁”。入口节点上的 `requiresCard: false` 来自数据规则（“不检查门禁”），也不是“确认无门禁”。
> - `status: 'unknown'` 不能描述成“开放”。0.15.1 打包数据里没有 `unknown` 状态，是因为数据规则把所有连接设成了 `open`（`statusSource` 以 `project rule` 开头）；这同样只是“假定开放”。
> - 界面必须显示相应警告：`unknown-accessibility`、`card-access-unknown`、`status-unknown`、`assumed-open`。

规划与描述是两回事：规划器在 `allowUnknownAccessibility: true`（默认）时**允许经过**无障碍未知的路段，这是为了在数据不全时仍能给出路线；但它同时在 `warnings` 中加上 `unknown-accessibility`。界面可以显示这条路线，但不能把它称为“无障碍路线”。要只走确认无障碍的路段，设置 `requireAccessible: true, allowUnknownAccessibility: false`；以 0.15.1 数据，这样通常找不到路线（`reasons` 会说明放宽哪一项能找到）。

```ts
import type { RouteEdge, Tristate } from 'umn-campus-map/routing';

/** 把三态值转成界面文字：unknown 永远显示为“未知”。 */
export function tristateText(value: Tristate | undefined, yes: string, no: string): string {
	if (value === true) return yes;
	if (value === false) return no;
	return '未知';
}

export const accessibilityText = (edge: RouteEdge) => tristateText(edge.accessible, '无障碍', '非无障碍');
export const cardText = (edge: RouteEdge) => tristateText(edge.requiresCard, '需要门禁卡', '不需要门禁卡');
```

## 数据过期、缺失和加载失败 {#failures}

| 情况 | 地图库的行为 | 应用的处理 |
|---|---|---|
| 任一路线文件请求失败（非 2xx） | `loadRouteData()` 抛出 `Error('Routing data request for … failed with status …')` | 显示“路线数据加载失败”和重试按钮；地图仍可浏览 |
| 文件格式不对 | `parseRouteData()` 抛错 | 同上；记录错误，检查自托管文件是否与包版本一致 |
| 加载被 `AbortSignal` 取消 | `fetch` 以 `AbortError` 拒绝 | 不显示错误；下次需要时重新加载 |
| 不传 `outdoorNetwork` | 只有室内图；`hybrid-local` 无法走室外 | 只能纯 Gopher Way；告诉用户“不提供室外连接” |
| 不传 `buildings` | `graph.buildings` 为 `undefined`；建筑仍可按节点解析 | 搜索只能用 `CampusMapIndex` |
| 状态数据超过 `staleAfterSeconds` | 每条路线带 `stale-status`（info） | 显示“状态数据日期：…，可能过期” |
| 状态 Provider 失败 | 使用打包快照，加 `stale-status`（warning） | 显示“实时状态不可用” |
| 某栋楼不在数据中 | `EndpointError('unknown-building')` | “找不到该建筑”，提示换一个 |

更多见 [数据加载和缓存](data-loading) 和 [数据字段索引](data-fields)。

## 人工复核项 {#manual-review}

`manifest.needsManualReview` 列出 8 个 `floor-transition` 占位节点（`transition:<lat>,<lng>`）：两段线在同一点相接但楼层编码不同，附近没有官方楼层名称变化点、电梯或楼梯。按数据规则“楼层编码变化按连通处理”，连到它们的 20 条边是 `connectionConfidence: 'inferred'`、`needsManualReview: true`，**规划器默认会使用**。经过它们的路线会有一个 `RouteTransition.type: 'unknown'` 的转换，英文说明为 “The floor changes from … to … here (connection not verified).”；UI 应显示“未核实的楼层变化”。`validateRouteData()` 把这些节点报为 `needs-manual-review` 警告。它们需要人工或校方数据补充，使用方不应自行修改打包数据。
