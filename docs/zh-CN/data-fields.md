---
title: 数据字段索引
description: 路线数据中常用字段的含义、取值、出现位置和 UI 处理方式。
sources:
  - src/lib/routing/types.ts
  - src/lib/routing/hybrid-types.ts
  - DATA_SOURCES.md
---

# 数据字段索引

字段名保持源码原样。“出现在”一列：N = `RouteNode`（nodes.geojson），E = `RouteEdge`（edges.geojson），A = `AccessPointProperties`（access-points.geojson），V = `VerticalConnectorProperties`（vertical-connectors.geojson），S = `SegmentAttributes`（segment-attributes.json），T = `RouteStatus`（route-status.json），B = `RoutingBuilding`（buildings.json），R = 规划结果（`PlannedRoute` / `PlannedRouteLeg` / `BuildingSearchResult`）。

这些是 `parseRouteData` 读取之后的名称。数据格式 2.x 的文件里有几个名称不同，例如 `gopherWay` 写作 `onNetwork`，边的模式 `gopher-way` 写作 `network`，对照表见[从 1.x 迁移](data-spec#migrate)。

## 标识与位置 {#identity}

| 字段 | 出现在 | 类型 / 取值 | 含义 | UI 处理 |
|---|---|---|---|---|
| `id` | N E A V B | `string` | 稳定 ID。节点：`node:<buildingId>:<floor>:<lat>,<lng>`、`elevator:<OBJECTID>`、`floorNameChange:<OBJECTID>`、`transition:<lat>,<lng>`、`osm:<id>`、`entrance:official:<OBJECTID>`、`entrance:osm:<id>`、`entrance:building:<buildingId>`；边：`edge:routes:<OBJECTID>/<part>-<piece>`、`edge:<kind>:…`、`edge:osm:<way>/<piece>` | 只作内部引用，不直接展示 |
| `type` | N A V | 节点：`entrance` `exit` `junction` `endpoint` `stairs` `elevator` `floor-transition` `wayfinding` `outdoor`；访问点：`building-entrance` `building-exit` `gopher-way-entrance` `gopher-way-exit` `route-connection`；垂直连接：`elevator` `stairs` `floor-name-change` | 记录类型 | 选择图标 |
| `buildingId` | N E A V S T R | `<site>-<building>`（如 `01-165`）或 `name:<label>`（如 `name:Graduate Hotel`）；访问点可为 `null` | 所属建筑 | 用 `graph.buildings` 或 `getBuildingInfo()` 查名称 |
| `floor` | N E A S R | 楼层编码，如 `04`、`0B`、`SB`、`0A`；访问点总是 `'unknown'` | 建筑本地楼层编码（来自 `SITE_BUILDING_FLOOR`） | 显示原编码或 `floorLabel()`；**不要**与其他建筑的同名编码比较 |
| `lat` / `lng` | N A V R | WGS84 度 | 位置 | 只用于显示；端点优先用 ID |
| `labelPoint` | B | `[lng, lat]` 或 `null` | 建筑包围盒中心 | **只用于标注和搜索排序，从不作为路线端点** |
| `entranceNodeIds` | B | `string[]` | 建筑的入口节点 | 非 Gopher Way 建筑的起终点 |

## 连接与几何 {#connection}

| 字段 | 出现在 | 类型 / 取值 | 含义 | UI 处理 |
|---|---|---|---|---|
| `mode` | E S | 边：`gopher-way` `hallway` `stairs` `elevator` `outdoor` `outdoor-connection` `entrance-connection` `building-connection` `floor-transition` | 边的种类（规划图层面） | 结果中用 `PlannedRouteLeg.mode`（显示层面，见 [路线结果](route-results#leg-modes)） |
| `lengthMeters` | E S | `number` | 几何长度（米） | 汇总后显示 |
| `estimatedSeconds` | E V S | `number`（可缺省） | **估算**时间 | 总是显示为“约 … 分钟” |
| `bidirectional` | E | `boolean \| 'unknown'` | 是否双向 | 0.15.1 全部 `true`（数据规则） |
| `direction` | E S | `'both' \| 'forward' \| 'backward' \| 'unknown'` | 可走方向；`unknown` 的边两个方向都会出现在邻接表中 | `unknown` → 警告 `direction-unknown` |
| `connectionConfidence` | E A | `'official' \| 'inferred' \| 'unknown'` | 连接如何确定 | `inferred` → `inferred-connections`；`unknown` → `unknown-connections` |
| `connectionMethod` | E | `string` | 推导方法的说明，如 “route point within 3 m of an official elevator point” | 调试 / 详情面板 |
| `crossFloor` | E | `boolean` | 两端楼层编码不同（只允许带 `transition`） | — |
| `transition` | E | `{ type, viaNodeId, requiresVerticalMovement? }` | 经由的转换节点 | 结果中变成 `RouteTransition` |
| `schematicGeometry` | E | `boolean` | 几何只是两点直线 | 警告 `schematic-geometry`；地图上可画虚线 |
| `sameBuilding` | E | `boolean` | 由“同楼互通”规则添加 | 警告 `same-building-assumption` |
| `synthetic` | N | `boolean` | 没有标注入口，按数据规则取建筑离道路最近的点 | 警告 `synthetic-entrance`；说明“推定入口” |
| `gopherWay` | N B | `boolean` | 入口所在建筑有 Gopher Way 且已连入；建筑有 Gopher Way 节点 | 搜索结果中标出“Gopher Way 建筑” |
| `accessPointId` | N R | `string` | 入口节点对应的 access-points 记录 | 端点可用 `{ accessPointId }` |
| `connectedNodeId` | A | `string` | 阈值内最近的路线节点（推断） | `resolveRouteEndpoint` 在没有 `graphNodeId` 时用它 |
| `graphNodeId` | A | `string` | 访问点在图中的入口节点 | 优先于 `connectedNodeId` |
| `connectsToGopherWay` | A | `true \| 'unknown'` | 只有阈值内有路线节点时为 `true`，**从不为 `false`** | `unknown` ≠ 不连通 |
| `segmentId` | E S T | `routes:<OBJECTID>` 或 `differentLevel:<OBJECTID>` | 官方线段 ID，与 `CampusMap` 的 `GopherWaySegment.id` 相同 | 地图选中线段 |
| `edgeIds` | S R | `string[]` | 线段的边；路线使用的边（按顺序） | 高亮：`activeRouteEdgeIds` |
| `highway` | E | OSM `highway=*` 值（`footway`、`steps`…） | 室外边类型 | `steps` → 警告 `outdoor-stairs` |

## 可通行性与状态 {#access}

| 字段 | 出现在 | 类型 / 取值 | 含义 | UI 处理 |
|---|---|---|---|---|
| `accessible` | N E A V S | `true \| false \| 'unknown'` | 无障碍 | `unknown` **不能**显示为无障碍 → `unknown-accessibility` |
| `requiresCard` | N E A V S T | `true \| false \| 'unknown'` | 是否需要 U Card / 门禁 | `unknown` **不能**显示为不需要 → `card-access-unknown`；入口的 `false` 来自数据规则 |
| `environment` | E S | `'indoor' \| 'outdoor' \| 'mixed' \| 'unknown'` | 室内 / 室外 | 偏好室内时用于成本 |
| `status` | N E V S T | `'open' \| 'closed' \| 'restricted' \| 'unknown'` | 开放状态 | `unknown` 不能显示为开放；`open` 且 `statusSource` 以 `project rule` 开头 → “假定开放” |
| `statusSource` | E S | `string` | 状态不来自 route-status.json 时的原因 | 判断“假定开放”；`applyRouteStatuses` 后为 `route status provider` |
| `temporarilyClosed` / `partiallyClosed` | E S | `boolean` | 临时关闭 / 部分关闭 | 关闭的边永不使用（除非 `avoidClosedSegments: false`） |
| `accessRestriction` | S | `'none' \| 'card' \| 'hours' \| 'restricted-building' \| 'unknown'` | 门禁 / 时段限制；0.15.1 都是 `unknown` | 不能推断成“无限制” |
| `structure` | S | `'tunnel' \| 'skyway' \| 'ramp' \| 'building-corridor' \| 'unknown'` | 结构类型 | 详情面板 |
| `poweredDoor` | N A | 三态 | 自动门 | 详情面板 |
| `updatedAt` | S T | ISO 8601 | 状态更新时间 | 状态新鲜度 |

## 来源 {#provenance}

| 字段 | 出现在 | 含义 |
|---|---|---|
| `source` | 所有记录、`RouteStatus` | 来源说明，例如 `UMN ArcGIS GW_ROUTE`、`derived: …`、`placeholder: …`、`project rule: …` |
| `provenance` | — | 不是一个字段名，而是接口 `Provenance`：`source`、`sourceLayer`、`sourceObjectId`、`sourceUrl`、`sourceUpdatedAt`、`convertedAt`，所有记录都继承它 |
| `sourceLayer` | 所有记录 | 来源图层，如 `GW_ROUTE`；计算出的记录为 `derived` |
| `sourceObjectId` | 所有记录 | 来源图层的 `OBJECTID`，推导连接为 `|` 连接的一对 |
| `sourceUrl` | 所有记录 | ArcGIS FeatureServer 地址 |
| `sourceUpdatedAt` | 所有记录 | 来源要素（或图层）最后编辑时间 |
| `convertedAt` | 所有记录 | 构建脚本生成该记录的时间 |
| `officialNote` / `officialNotes` | N V | `OfficialNote`：`{ text, source, sourceObjectId? }`，官方信息标签中的说明（类型名是 `OfficialNote`，字段名是 `officialNotes`） |
| `evidence` / `accessibilityEvidence` | E S | `Evidence[]`：无障碍等属性的依据和效果 |
| `needsManualReview` | N E A V T | 需要人工复核 |

## 结果中的字段 {#result-fields}

| 字段 | 所在类型 | 含义 |
|---|---|---|
| `providerId` | `PlannedRouteLeg`、`BuildingSearchResult`、`RouteWarning` | 产生该结果的 Provider：`local-gopher-way`、`local-osm`、`local`、`local-snapshot` 或调用方设置的 ID |
| `source` | `PlannedRouteLeg` | `'local' \| 'external'` |
| `matchType`、`score`、`label` | `BuildingSearchResult` | 搜索匹配类型、0–1 分数、显示名称 |
| `routeStrategy` | `PlannedRoute` | 见 [混合路线](hybrid-routing#strategies) |
| `summary.gopherWayShare` | `PlannedRouteSummary` | `gopherWayMeters / distanceMeters` |

## 按文件速查 {#by-file}

| 文件 | 主要字段 |
|---|---|
| `nodes.geojson` | `id` `type` `buildingId` `floor` `lat` `lng` `name` `accessible` `requiresCard` `status` `transitionKind` `accessPointId` `gopherWay` `synthetic` `needsManualReview` + Provenance |
| `edges.geojson` | `id` `from` `to` `segmentId` `buildingId` `floor` `mode` `lengthMeters` `estimatedSeconds` `bidirectional` `direction` `connectionConfidence` `connectionMethod` `crossFloor` `transition` `accessible` `requiresCard` `environment` `status` `statusSource` `temporarilyClosed` `schematicGeometry` `sameBuilding` + Provenance |
| `access-points.geojson` | `id` `buildingId` `floor` `type` `name` `accessible` `poweredDoor` `interiorBuildingConnection` `requiresCard` `openStatus` `connectsToGopherWay` `connectedNodeId` `connectionConfidence` `connectionDistanceMeters` `graphNodeId` `locationConfidence` + Provenance |
| `vertical-connectors.geojson` | `id` `type` `device` `buildingId` `fromFloor` `toFloor` `floors` `floorsBasis` `nodeIds` `entryNodeIds` `networkAttached` `accessible` `requiresCard` `requiresVerticalMovement` `officialMeaning` `estimatedSeconds` `status` + Provenance |
| `segment-attributes.json` | `segmentId` `mode` `accessible` `accessibilityEvidence` `requiresCard` `accessRestriction` `direction` `environment` `structure` `lengthMeters` `estimatedSeconds` `floor` `buildingId` `buildingName` `status` `edgeIds` `updatedAt` + Provenance |
| `route-status.json` | `targetType` `targetId` `segmentId` `status` `restriction` `reason` `startsAt` `endsAt` `requiresCard` `accessible` `source` `updatedAt` |
| `buildings.json` | `id` `name` `site` `gopherWay` `labelPoint` `entranceNodeIds` + Provenance |
| `outdoor-network.json` | `format` `columns` `highways` `speeds` `nodeDefaults` `edgeDefaults` `edges`（每行：`wayId` `piece` `fromOsmNodeId` `toOsmNodeId` `highwayIndex` `lengthCentimetres` `polyline6`） |
