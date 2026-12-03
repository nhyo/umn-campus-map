---
title: 收藏路线和个人数据扩展
description: 收藏地点、保存路线、历史记录和默认偏好应该存什么、存在哪里，以及数据版本变化时怎么处理。
sources:
  - src/lib/routing/hybrid-types.ts
---

# 收藏路线和个人数据扩展

地图库**不存储任何东西**。收藏、历史和偏好都是 project 的功能。本页说明推荐的数据结构；本站 `src/site/map/route-storage.ts` 是一个基于 `localStorage` 的实现，可以把存储后端换成 project 的数据库 API。

## 存请求，不存结果 {#store-requests}

| 保存 | 不保存 |
|---|---|
| 起点、终点（`HybridRouteEndpoint`：`buildingId` / `floor` / `accessPointId` / `label`） | `PlannedRoute` 的 `geometry`、`edgeIds`、`legs` |
| 偏好（`Partial<HybridRoutePreferences>`） | 节点 ID 形式的端点（`node:…`、`osm:…`，数据更新后可能消失） |
| 规划时的数据版本（`graph.manifest.version`） | `route.id`（每次规划都不同） |
| 规划时的摘要（距离、策略），只用于列表显示 | 设备的历史位置轨迹（除非用户明确同意） |

原因：路线几何和边 ID 属于某个数据版本和某次状态。打开保存的路线时，用保存的请求**重新规划**，得到基于最新数据和状态的路线。

## 数据结构 {#schema}

```ts
import type { HybridRouteEndpoint, HybridRoutePreferences } from 'umn-campus-map/routing';

export interface FavoritePlace {
	id: string;
	label: string; // 用户起的名字，例如“实验室”
	endpoint: HybridRouteEndpoint; // { buildingId: '01-165', floor: '04' }
	createdAt: string;
}

export interface SavedRoute {
	id: string;
	name: string;
	origin: HybridRouteEndpoint;
	destination: HybridRouteEndpoint;
	preferences: Partial<HybridRoutePreferences>;
	allowFullExternalFallback: boolean; // 本次请求的选择，不是默认偏好
	dataVersion: string; // graph.manifest.version
	createdAt: string;
}

export interface RouteHistoryEntry extends Omit<SavedRoute, 'name'> {
	distanceMeters: number;
	routeStrategy: string;
}

export interface RouteStore {
	version: 1;
	favorites: FavoritePlace[];
	savedRoutes: SavedRoute[];
	history: RouteHistoryEntry[]; // 最近 20 条
	preferences: Partial<HybridRoutePreferences>; // 默认偏好，不含 allowFullExternalFallback
}
```

## 默认偏好 {#preferences}

- 只保存用户**改过**的偏好（`Partial`），不要保存完整的 `DEFAULT_HYBRID_ROUTE_PREFERENCES`：这样地图库以后调整默认值时，用户也能得到新的默认值。
- `allowFullExternalFallback` **不作为默认偏好保存**。它意味着“这次可以不走 Gopher Way”，每次都应由用户明确选择。
- `requireAccessible` 等无障碍偏好可以保存；打开页面时在偏好面板上显示出来，让用户知道当前路线是按无障碍规划的。

## 打开保存的路线 {#open}

```ts
import { planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';
import type { SavedRoute } from '#site/map/route-storage.js';

export async function openSavedRoute(graph: RouteGraph, saved: SavedRoute) {
	const route = await planHybridRoute({
		graph,
		origin: saved.origin,
		destination: saved.destination,
		preferences: saved.preferences,
		allowFullExternalFallback: saved.allowFullExternalFallback
	});
	const dataChanged = saved.dataVersion !== graph.manifest.version;
	return { route, dataChanged };
}
```

- 数据版本变了（`dataChanged`）：提示“地图数据已更新，路线可能与保存时不同”。
- 重新规划失败（例如 `invalid-input` / `unknown-building`，建筑在新数据中被移除或改了 ID）：提示用户重新选择端点，不要静默删除保存的路线。

## 存储位置 {#where}

| 方式 | 适合 | 注意 |
|---|---|---|
| `localStorage` | 未登录用户、单设备 | 隐私模式或配额满时写入失败，应忽略错误；跨设备不同步 |
| project 后端数据库 | 登录用户、多设备同步 | 按用户 ID 隔离；接口需要鉴权 |
| 两者结合 | 先存本地，登录后合并到服务器 | 合并时按 `id` 去重 |

本站实现把读写抽象为 `StorageBackend { read(key), write(key, value) }`，默认用 `localStorage`（键名 `umn-route-store`），读写错误都被忽略。换成数据库时实现同样的接口，或把 `createRouteStorage` 改成异步版本。

## 隐私 {#privacy}

- 历史记录和收藏地点可以推断出用户的课表和住处。提供“清除历史”按钮；默认只保留最近 20 条。
- 不保存设备的连续位置。重新规划时用到的当前位置只用于那一次请求。
- 如果把历史上传到服务器，在隐私说明中写明用途和保存期限。
- 远程搜索 Provider 会把查询词发给 project 后端（再转给第三方）；后端日志中不要保存与用户身份关联的查询。

## 扩展方向 {#extensions}

| 功能 | 做法 |
|---|---|
| “从我的位置出发” | 起点用 `DevicePosition`，见 [设备定位](device-navigation#reroute) |
| 上课路线提醒 | project 根据课表生成 `SavedRoute`；提醒时重新规划 |
| 分享路线 | 分享 URL 中只放建筑 ID 和偏好（例如 `?from=01-050&to=01-068&maxOutdoor=350`），不放位置；打开时重新规划 |
| 无障碍档案 | 保存为默认偏好 `{ requireAccessible: true, avoidStairs: true }`，并在路线页显著标出 |
