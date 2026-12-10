---
title: 故障排查
description: 安装、数据加载、规划结果、地图显示和设备定位中常见问题的原因和处理方法。
sources:
  - package.json
  - src/lib/routing/loader.ts
  - src/lib/routing/hybrid-planner.ts
---

# 故障排查

## 安装和导入 {#install}

| 现象 | 原因 | 处理 |
|---|---|---|
| `Cannot find module 'umn-campus-map/routing'` 或找不到 `dist` | 用 `github:nhyo/umn-campus-map` 安装，包里没有构建产物 | 改用 Release 附件：`npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz` |
| `npm install umn-campus-map` 报 404 | 包没有发布到 npm registry | 同上 |
| TypeScript 找不到 `geojson` 类型 | 没有安装 `@types/geojson` | `npm install -D @types/geojson` |
| SvelteKit 中 `$lib` 无法解析（Kit 3） | Kit 3 用 `package.json` 的 `imports` | 使用 `#lib/*` 子路径导入（本网站仓库的写法见 [文档站点](docs-site#imports)） |
| `CampusMap` 报 runes 相关错误 | 使用的是 Svelte 4 | 需要 Svelte 5 |

## 数据加载 {#loading}

| 现象 | 原因 | 处理 |
|---|---|---|
| `Routing data request for … failed with status 404` | 自托管路径错误；或部署时没有包含构建产物中的数据文件 | 检查 Network 面板中的 URL；确认 `build/_app/immutable/assets/` 下有 `.geojson` / `.json` 文件 |
| `Unexpected token '<'` | 数据 URL 返回了 HTML（SPA 的 404 回退页） | 同上；检查 CDN / 静态服务器的回退规则 |
| Node 中 `fetch failed` / `not implemented... yet...` | Node 的 `fetch` 不支持 `file://` | 传入读本地文件的 `fetch`（[快速开始](getting-started#node)） |
| 首次规划很慢 | 每次规划都在调用 `loadRouteGraph()`，或没传 `graph` 而且多个模块各自加载 | 缓存图；总是传 `graph` |
| 规划时页面卡顿 | 每次规划都传了 `providers.routeStatus`，导致重建整张图 | 改为定时刷新状态（[路线状态](route-status#scheduled)） |

## 规划结果 {#results}

| 现象 | 原因 | 处理 |
|---|---|---|
| `invalid-input`，消息 `origin: No building … in the routing data.` | 建筑 ID 不在路线数据中（拼写错误，或用了地图显示数据之外的 ID） | 从 `graph.buildings` 或搜索结果中取 ID |
| `floor-not-in-network` | 选了该建筑没有 Gopher Way 节点的楼层 | 只提供 Gopher Way 楼层（[端点解析](endpoints#floors)） |
| 明明有 Gopher Way 却走了室外 | 某个 Gopher Way 段在当前偏好下不可用（关闭、无障碍、避开电梯）；或者纯 Gopher Way 路线不存在，最短组合包含室外连接 | 看 `stages`：`gopher-way-only` 为 `no-path` 说明纯 Gopher Way 不连通；用 `planGopherWayRoute` 和 `checkEdge` 定位 |
| `no-route`，`reasons` 只有 `A full outdoor route is not allowed` | 两地之间没有 Gopher Way，也没有短距离连接（如 St. Paul ↔ Minneapolis） | 告诉用户，并提供“允许完整室外路线”选项 |
| 严格无障碍总是 `no-route` | 0.15.1 中很多边的无障碍状态是 `unknown` | 说明数据限制；提供宽松模式（并显示 `unknown-accessibility` 警告） |
| 路线比预期长 | `preferIndoor` 让室外成本 × 1.5；`maxOutdoorDistanceMeters` 太小；`avoidFloorChanges` | 调整偏好；对比 `preferShortestDistance: true` 的结果 |
| `validatePlannedRoute` 报 `connector of … exceeds …` | 校验时的 `maxOutdoorDistanceMeters` 与规划时不同 | 用 `resolvePreferences` 取规划时的值 |
| 中文搜索没有结果 | 本地搜索只匹配 ASCII 字母数字 | 先把中文名映射到建筑 ID，或实现自己的搜索 Provider |
| `searchResultToEndpoint` 返回的 `buildingId` 是 `undefined` | 结果带 `accessPointId` | 正常：端点按访问点解析 |

## 地图 {#map}

| 现象 | 原因 | 处理 |
|---|---|---|
| 地图区域高度为 0 | 父元素没有高度 | 给父元素设置高度，或使用 `variant="card"` |
| Gopher Way 开关是灰的 | 没传 `gopherWaySources` | 传 `bundledGopherWaySources` |
| Gopher Way 图层加载失败 | 文件 404 | 同数据加载；`onStatusChange` 会收到 `error` |
| 路线不显示 | 传入了失败的路线；或修改了同一个对象 | 只传成功路线；每次规划都是新对象 |
| 底图瓦片不显示 | 离线或 OSM 瓦片被网络屏蔽 | 用 `tileUrl` 换成能访问的瓦片服务；Gopher Way 图层和路线仍会显示 |

## 设备定位 {#location}

| 现象 | 原因 | 处理 |
|---|---|---|
| 没有弹出定位权限 | 非 HTTPS 页面 | 使用 HTTPS 或 `localhost` |
| 在室内一直提示“偏离路线” | GPS 误差大 | 正常情况下 `confidence` 会是 `low`，`shouldReroute` 为 `false`；检查是否传入了 `accuracyMeters` |
| 室内位置的楼层不对 | GPS 不提供楼层 | 让用户选择楼层，写入 `DevicePosition.floor` |
| 频繁重新规划 | 没有节流和冷却 | 见 [设备定位](device-navigation#throttle) |

## 文档站点 {#docs-site}

| 现象 | 处理 |
|---|---|
| `npm run build` 报 `404 /docs/…` | 某个导航页面缺少中文或英文 Markdown；运行 `npm run check:docs` |
| 构建报 `handleMissingId` | Markdown 中链接了不存在的锚点 `#…`；修正链接或标题的 `{#id}` |
| 代码块类型检查失败 | `npm run check:snippets` 会指出 `.snippets/` 下的文件和行号；把不能独立运行的片段标为 `ts no-check` |
