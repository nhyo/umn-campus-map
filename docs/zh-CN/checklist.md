---
title: Project 实际使用清单
description: 上线前逐项核对：数据、端点、规划、结果展示、地图、设备定位和个人数据七类检查项，以及完整的集成流程图。
sources:
  - src/lib/routing.ts
  - src/lib/CampusMap.svelte
---

# Project 实际使用清单

## 集成流程 {#flow}

```mermaid
flowchart TD
  A[用户打开路线功能] --> B[getRouteGraph<br/>缓存的 loadRouteGraph]
  B -- 失败 --> B1[data-load-error<br/>显示重试]
  B --> C[搜索建筑<br/>createLocalBuildingSearchProvider + graph]
  C --> D[searchResultToEndpoint<br/>+ 用户选择的 Gopher Way 楼层]
  D --> E[resolveRouteEndpoint 预检查<br/>起点 / 终点]
  E -- EndpointError --> E1[origin-not-found /<br/>destination-not-found]
  E --> F[planHybridRoute<br/>allowFullExternalFallback: false]
  F -- invalid-input --> F1[invalid-input]
  F -- no-route --> F2[no-path<br/>显示 reasons 和放宽选项]
  F2 -. 用户明确允许 .-> F3[planHybridRoute<br/>allowFullExternalFallback: true]
  F3 --> G
  F -- provider-error --> F4[provider-error]
  F -- success --> G[validatePlannedRoute]
  G --> H[显示策略、距离、约 N 分钟、<br/>路线段、转换、警告]
  H --> I[CampusMap plannedRoute]
  I --> J{开始导航?}
  J -- 是 --> K[watchPosition + 节流]
  K --> L[matchPositionToRoute]
  L -- 持续偏离 --> F
  H --> M[保存请求和偏好<br/>不保存几何]
```

## 1. 数据 {#data}

- [ ] 从 GitHub Release 的 tgz 安装 `umn-campus-map@0.8.0`（不是 `github:` 地址）。
- [ ] 路线图在整个页面会话中只加载一次；缓存的是 Promise；失败时清除缓存并可重试。
- [ ] 路线数据在用户打开路线功能时才加载，不放在每个页面的 `load` 函数里。
- [ ] 规划时总是显式传入 `graph`。
- [ ] 自托管数据时，9 个文件来自同一版本，目录名带版本号。
- [ ] CI 中运行 `validateRouteData`，`ok` 为 `true`。
- [ ] 页面上能看到数据版本（`manifest.version`）和状态日期。
- [ ] 没有修改 `node_modules/umn-campus-map` 中的数据或代码。

## 2. 端点 {#endpoints}

- [ ] 建筑端点用 `{ buildingId }`，不用建筑中心坐标。
- [ ] 搜索结果通过 `searchResultToEndpoint` 转换；没有使用结果中的 `lat` / `lng` 作为端点。
- [ ] 楼层选择只列出该建筑的 Gopher Way 楼层；非 Gopher Way 建筑不显示楼层选择。
- [ ] 规划前分别预检查起点和终点，错误标在对应的输入框。
- [ ] 用 `instanceof EndpointError` 或 `code` 判断端点错误，不用 `error.name`，不解析消息。
- [ ] 坐标端点（当前位置）处理了 `point-off-network` 和 `snap-distance`。

## 3. 规划 {#planning}

- [ ] 只有一个模块调用 `planHybridRoute`，返回统一的结果 / 错误类别。
- [ ] `allowFullExternalFallback` 默认为 `false`，只由用户明确操作打开，不作为默认偏好保存。
- [ ] 偏好表单的默认值来自 `DEFAULT_HYBRID_ROUTE_PREFERENCES`。
- [ ] 最长室外距离的含义是“每一段”，界面文字这样写。
- [ ] `requireAccessible` 的界面说明了 `unknown` 默认会被使用；提供“只用已确认无障碍的路段”（`allowUnknownAccessibility: false`）选项。
- [ ] `no-route` 时显示 `reasons`；“放宽后有路线”的建议做成按钮，不自动放宽无障碍要求。
- [ ] 开发环境对每条路线运行 `validatePlannedRoute`，参数与规划时一致。
- [ ] 外部 Provider 只指向 project 后端；API Key 不在前端代码中；`fetcher` 设置了超时。

## 4. 结果展示 {#results}

- [ ] 显示 `routeStrategy`，`full-external-fallback` 和 `outdoor-only` 有醒目提示。
- [ ] 时间显示为“约 N 分钟”，并说明是估算值。
- [ ] 显示 Gopher Way 比例、室外总长和最长室外段。
- [ ] 每个路线段有类型颜色（`ROUTE_MODE_COLORS`）、长度和说明；中文说明由 project 生成。
- [ ] 显示电梯、楼梯、楼层名称变化、进出建筑等转换。
- [ ] 显示全部警告（至少 `unknown-accessibility`、`card-access-unknown`、`assumed-open`、`no-gopher-way`、`stale-status`），不因 `severity: 'info'` 隐藏。
- [ ] 任何 `unknown` 都显示为“未知”，不显示为“是”或“否”。
- [ ] 没有把路线描述为官方路线、无障碍保证或安全保证。

## 5. 地图 {#map}

- [ ] `CampusMap` 的父元素有明确高度。
- [ ] 传入 `gopherWaySources={bundledGopherWaySources}`（或自托管的 URL）。
- [ ] 只把成功的路线传给 `plannedRoute`；清除路线时传 `null`。
- [ ] 点击路线段或步骤时用 `activeRouteEdgeIds` 高亮。
- [ ] 中文页面设置了中文的 `label`。
- [ ] 移动端用 `focusPadding` 避开面板。
- [ ] 了解底图使用 OpenStreetMap 公共瓦片（需要联网，有使用政策）。

## 6. 设备定位 {#device}

- [ ] 用户点击后才请求定位权限；被拒绝时提供手动选择位置。
- [ ] 定位更新经过节流；偏离要持续一段时间才重新规划；重新规划有冷却时间。
- [ ] 室内提供“建筑 + 楼层”手动选择，并写入 `DevicePosition.floor` / `buildingId`。
- [ ] 显示定位精度；`confidence` 为 `low` / `unknown` 时提示不准确。
- [ ] 结束导航、离开页面时调用 `clearWatch`。
- [ ] 重新规划保留原来的偏好和 fallback 选择。

## 7. 个人数据 {#personal-data}

- [ ] 保存的是端点和偏好，不是 `PlannedRoute` 的几何或边 ID。
- [ ] 保存数据版本；打开时版本不同会提示。
- [ ] 打开保存的路线时重新规划；失败时提示重新选择，不静默删除。
- [ ] 历史记录有上限，可以清除。
- [ ] 不保存连续的位置轨迹。
- [ ] `localStorage` 写入失败（隐私模式、配额）不影响功能。
