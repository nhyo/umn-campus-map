---
title: 接入架构
description: 应用与 umn-campus-map 的职责边界、推荐目录结构和每个模块的职责。
sources:
  - src/lib/routing.ts
  - src/lib/CampusMap.svelte
  - src/site/DirectionsPanel.svelte
---

# 接入架构

## 数据生成与应用关系 {#data-generation}

`umn-campus-map` 的 UMN 数据由 [`campus-map-builder`](https://github.com/nhyo/campus-map-builder) 的 UMN preset 生成。builder 从 UMN 官方地图服务和 OpenStreetMap 获取原始数据，完成字段映射、几何规范化、路线图构建和校验；本项目保存并发布生成后的数据，组件和在线地图负责读取、规划和展示。

因此，在线地图是 builder 处理 UMN 数据后的一个示例应用。builder 负责“原始数据 → 标准化数据”，本项目负责“标准化数据 → 地图组件和在线地图”。

## 职责边界 {#responsibilities}

地图库只做“数据 → 图 → 路线 → 绘制”。用户、存储、密钥、调度和界面都由使用它的应用负责。不要修改地图库内部实现；需要不同行为时，在应用自己的封装模块里处理，或者向地图库提交新版本。

| 应用负责 | 地图库负责 |
|---|---|
| 用户输入和 UI 状态（起终点、楼层、偏好、加载/错误状态） | 数据解析和图构建（`loadRouteGraph`、`parseRouteData`、`buildRouteGraph`） |
| 收藏地点、路线持久化和历史记录 | Gopher Way 优先路线规划（`planHybridRoute` 的四个阶段） |
| 浏览器定位权限、`watchPosition`、节流 | 入口、电梯、楼梯和楼层转换建模（打包数据和数据规则） |
| API Key 和后端代理 | 路线结果、路线段、转换和警告生成（`PlannedRoute`） |
| 实时状态刷新调度（何时调用状态 Provider） | 状态合并（`applyRouteStatuses`）和新鲜度判断 |
| 设备导航 UI、重新规划的时机 | 路线匹配和基础重规划判断（`matchPositionToRoute().shouldReroute`） |
| 中文界面文字（库返回的说明和警告文字只有英文；结构化数据见 [路线结果](route-results#directions)） | 地图路线图层的显示接口（`CampusMap` 的 props） |
| 把 `unknown` 显示为“未知”、把警告显示给用户 | 在结果中标出 `unknown`、`inferred` 和按数据规则得出的值 |

## 推荐目录结构 {#layout}

```text
src/lib/map/
  route-data.ts          加载并缓存 RouteGraph；自托管数据源；加载失败重试
  route-endpoints.ts     建筑列表、Gopher Way 楼层、建筑搜索、搜索结果 → endpoint、端点预检查
  route-planner.ts       唯一的规划入口：预解析端点 → planHybridRoute → validatePlannedRoute → 错误分类
  route-status.ts        状态 Provider 组合（远程 → 打包快照）和定时刷新
  location-tracker.ts    watchPosition、节流、偏离持续时间、重规划冷却
  route-storage.ts       收藏、已保存路线、历史、偏好（保存请求而不是路线几何）
  route-format.ts        距离/时间格式、策略/路线段/阶段标签、警告建议、中文路线说明
  map-picker.ts          在地图上点选位置，找出点到的建筑（不属于库，经 `onMapReady` 接入）
  route-link.ts          路线链接：表单内容 ↔ 网址 `#` 后面的部分（不发给服务器）
src/lib/components/
  BuildingSearch.svelte  搜索框：本地精确/模糊搜索 + 可选远程搜索
  RoutePlanner.svelte    起点、终点、楼层、偏好、完整 fallback 开关
  RouteSummary.svelte    策略、距离、时间、阶段、路线段、转换、警告、无路线原因
  DeviceNavigation.svelte 设备定位、模拟位置、偏离提示、重新规划
  SavedRoutes.svelte     收藏和历史
```

> [!TIP]
> 本网站仓库自带这套模块的实现：`src/site/map/*.ts` 和 `src/site/components/*.svelte`。[路线 Demo](demo) 就是用它们搭出来的，可以复制到自己的应用中（复制时改导入路径，见 [文档站点](docs-site#imports)）。

## 模块职责 {#modules}

### route-data.ts {#route-data}

- 导出 `getRouteGraph({ sources?, signal? })`：第一次调用开始加载，之后共用同一个 Promise；失败或中止时清空缓存，下次调用重试。
- 导出 `gopherWayOnlySources()`：去掉 `outdoorNetwork` 的数据源，只做纯 Gopher Way 规划时少下载约 2.8 MB。
- 导出 `RouteDataError`（`code: 'data-load-error'`），页面据此显示“数据加载失败，重试”。
- 详见 [数据加载和缓存](data-loading)。

### route-endpoints.ts {#route-endpoints}

- `routableBuildings(graph)`：可作为起终点的建筑（`gopherWay` 为真或有入口节点）。
- `gopherWayFloors(graph, buildingId)`：只有这些楼层可以作为 `floor` 传入；非 Gopher Way 建筑没有楼层可选。
- `createBuildingSearch(graph, { index, aliases, remote })`：本地搜索，可接远程搜索作为后备。
- `endpointFromSearch(result, floor)` 和 `checkEndpoint(graph, endpoint)`：见 [建筑搜索](search) 和 [端点解析](endpoints)。

### route-planner.ts {#route-planner}

- `planRouteForUi(graph, request)`：先分别解析起点和终点，得到 `origin-not-found` / `destination-not-found`；再调用 `planHybridRoute`；成功时调用 `validatePlannedRoute`；把结果整理成 `{ kind: 'route' }` 或 `{ kind: 'error', category }`。
- 不抛出路线类错误，页面只需要处理两种结果。
- 详见 [错误、警告和限制](errors#categories)。

### route-status.ts {#route-status}

- `createStatusProvider(graph, remoteEndpoint?)`：有自己的状态接口时“远程 → 打包快照”，否则只用打包快照。
- `refreshRouteStatuses(graph, provider)`：定时调用，返回已应用状态的新图；失败时返回原图和 `stale-status` 警告。
- 详见 [路线状态](route-status)。

### location-tracker.ts {#location-tracker}

- `startLocationTracking(options)`：包装 `navigator.geolocation.watchPosition`，返回停止函数。
- `createRouteFollower(options)`：不依赖浏览器 API 的判定逻辑，可以单元测试，也供 Demo 的“模拟位置”使用。
- 详见 [设备定位和重新规划](device-navigation)。

### route-storage.ts {#route-storage}

- 保存起终点和偏好，打开时重新规划；不保存 `PlannedRoute` 的几何和边 ID（它们属于某个数据版本）。
- `allowFullExternalFallback` 不作为默认偏好保存。
- 详见 [收藏路线和个人数据扩展](personal-data)。

### route-format.ts {#route-format}

- `formatDistance`、`formatDuration`（总是显示“约”）、`STRATEGY_LABELS`、`LEG_LABELS`、`STAGE_LABELS`、`TRANSITION_LABELS`。
- `WARNING_ADVICE[lang][code]`：每个警告代码对用户的说明。
- `legInstruction(leg, lang, namer)`：根据 `leg.mode`、楼层和建筑生成中文说明，因为库的 `leg.instructions` 只有英文。

## 组件职责 {#components}

| 组件 | 输入 | 输出 / 事件 | 不做的事 |
|---|---|---|---|
| `BuildingSearch.svelte` | `provider`、`label` | `value: BuildingSearchResult`、`onSelect` | 不直接生成 endpoint |
| `RoutePlanner.svelte` | `graph`、`provider`，可绑定的起终点、楼层、偏好 | `onPlan(request: RoutePlanRequest)`、`onClear` | 不调用规划函数 |
| `RouteSummary.svelte` | `outcome: RoutePlanOutcome`、`graph` | `onLegSelect(index)` | 不修改路线 |
| `DeviceNavigation.svelte` | `graph`、`route` | 可绑定 `position`、`activeEdgeIds`；`onReroute(position)` | 不自己重新规划 |
| `SavedRoutes.svelte` | 当前请求和路线、数据版本 | `onOpen(saved)` | 不保存几何 |

## 状态放在哪里 {#state}

| 状态 | 放在 | 原因 |
|---|---|---|
| `RouteGraph` | 模块级缓存（`route-data.ts`） | 大，加载一次；所有组件共用 |
| 应用了实时状态的图 | `route-status.ts` 的刷新结果 | 按计划刷新，不在每次规划时重建 |
| 起终点、偏好、当前路线 | 页面组件的 `$state` | 属于当前页面 |
| 当前位置、匹配结果 | `DeviceNavigation` / 页面 | 只在导航时存在 |
| 收藏、历史 | `route-storage.ts`（localStorage 或后端） | 跨会话 |
