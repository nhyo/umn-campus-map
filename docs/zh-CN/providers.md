---
title: 外部 Provider
description: 室外路线、建筑搜索、路线状态、位置匹配四类 Provider 接口；本地、远程和 fallback 组合；API Key 和后端代理。
sources:
  - src/lib/routing/providers.ts
  - src/lib/routing/remote.ts
  - src/lib/routing/hybrid-types.ts
---

# 外部 Provider

**地图库的所有功能都可以不使用任何外部服务。** Provider 是可选的扩展点：有更好的数据源（商业路线服务、校园搜索 API、实时状态源）时接进来。地图库不包含任何厂商 SDK，也不保存任何 API Key。

## 四类 Provider {#kinds}

| 接口 | 方法 | 本地实现 | 远程工厂 | fallback 工厂 |
|---|---|---|---|---|
| `OutdoorRoutingProvider` | `plan(request): Promise<PlannedRouteLeg>` | `createLocalOutdoorRoutingProvider(graph, options?)`（`id: 'local-osm'`） | `createRemoteOutdoorRoutingProvider(options)` | `createFallbackOutdoorRoutingProvider(providers)` |
| `BuildingSearchProvider` | `search(request): Promise<BuildingSearchResult[]>` | `createLocalBuildingSearchProvider(index, options?)` | `createRemoteBuildingSearchProvider(options)` | `createFallbackBuildingSearchProvider(providers, onError?)` |
| `RouteStatusProvider` | `getStatuses(options?): Promise<RouteStatus[]>` | `createLocalRouteStatusProvider(graph)`（`id: 'local-snapshot'`） | `createRemoteRouteStatusProvider(options)` | `createFallbackRouteStatusProvider(providers)` |
| `MapMatcherProvider` | `match(position)`、`matchTrace?(positions)` | `createLocalMapMatcherProvider(graph, currentRoute)`（`id: 'local'`） | 无 | 无 |

每个 Provider 都有只读的 `id`，会出现在 `providerIds`、`leg.providerId`、警告的 `providerId` 中。fallback 组合的 `id` 是成员 ID 用 `>` 连接，例如 `remote>local-osm`。

`planHybridRoute` 只接受其中两类：`providers.outdoorRouting`（一个或数组）和 `providers.routeStatus`。搜索和匹配由调用方直接调用。

## RemoteProviderOptions {#remote-options}

三个远程工厂共用这组选项：

| 字段 | 必需 | 说明 |
|---|---|---|
| `providerId` | 是 | Provider ID |
| `endpoint` | 是 | 基础 URL。**应是你自己的后端地址**，而不是第三方服务的地址 |
| `requestMapper` | 否 | `(request, endpoint) => { url, init? }`：生成 URL 和 `fetch` 选项。默认：`GET endpoint`，不带任何参数 |
| `responseMapper` | 是 | `(json, request) => Result`：把服务的 JSON 转成地图库的类型 |
| `fetcher` | 否 | 自定义 `fetch`（测试、加请求头、超时） |

调用流程（`remote.ts`）：`requestMapper` → `fetch` → 非 2xx 时抛出 `<providerId>: HTTP <status>` → `response.json()` → `responseMapper`。**没有超时**；需要超时请在 `fetcher` 里用 `AbortSignal.timeout()`。

## 室外路线 Provider {#outdoor}

### 本地 OSM {#local-osm}

`createLocalOutdoorRoutingProvider(graph, { maxSnapMeters?, preferences? })` 在打包的 OpenStreetMap 步行路网上规划。

- 只支持 `profile: 'walking'`（或不传），其他抛错 `local-osm: only walking is supported`。
- 起终点吸附到 `maxSnapMeters`（默认 **60 m**）内最近的室外节点；如果两个最近的节点互不连通（例如内院小路），改用范围内距离最近且连通的一对；吸附不到时抛错 `local-osm: no outdoor way within 60 m of the origin`。
- 吸附距离 ≥ 1 m 时，路线段带 `snap-distance` 警告。
- `planHybridRoute` 的阶段 4 总会自动追加一个本地 OSM Provider，不需要自己加；它遵守本次请求的偏好（例如 `requireAccessible`、`avoidStairs`）。

### 远程路线服务 {#remote-outdoor}

`responseMapper` 必须返回 `RemoteOutdoorRoute`：`{ geometry: LineString | MultiLineString, distanceMeters, durationSeconds?, instructions? }`。

```ts
import { createRemoteOutdoorRoutingProvider, type RemoteOutdoorRoute } from 'umn-campus-map/routing';

// 你的后端 /api/walking-route 转发到商业路线服务，并在服务端添加 API Key。
interface BackendRoute {
	coordinates: [number, number][]; // [lng, lat]
	meters: number;
	seconds: number;
	steps: string[];
}

export const remoteWalking = createRemoteOutdoorRoutingProvider({
	providerId: 'campus-routing-api',
	endpoint: '/api/walking-route',
	requestMapper: (request, endpoint) => ({
		url: endpoint,
		init: {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ from: request.origin, to: request.destination, profile: request.profile ?? 'walking' })
		}
	}),
	responseMapper: (json): RemoteOutdoorRoute => {
		const route = json as BackendRoute;
		return {
			geometry: { type: 'LineString', coordinates: route.coordinates },
			distanceMeters: route.meters,
			durationSeconds: route.seconds,
			instructions: route.steps
		};
	},
	fetcher: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) })
});
```

`checkProviderLeg(leg, providerId)` 会拒绝不可用的结果（抛错）：

| 情况 | 错误消息 |
|---|---|
| 几何少于两个点 | `<id>: the route has no geometry` |
| 距离不是有限非负数 | `<id>: invalid distance` |
| 外部结果只有两个点且长于 40 m（直线冒充路线） | `<id>: a straight line is not a walking route` |
| 没有 `providerId` | `<id>: leg without providerId` |

外部路线段的 `source` 是 `'external'`，`edgeIds` 为空，带 `external-provider` 警告。

### fallback 链 {#outdoor-fallback}

```ts
import {
	createFallbackOutdoorRoutingProvider,
	createLocalOutdoorRoutingProvider,
	loadRouteGraph,
	type OutdoorRoutingProvider
} from 'umn-campus-map/routing';

declare const remoteWalking: OutdoorRoutingProvider;
const graph = await loadRouteGraph();
const outdoor = createFallbackOutdoorRoutingProvider([remoteWalking, createLocalOutdoorRoutingProvider(graph)]);
console.log(outdoor.id); // 'campus-routing-api>local-osm'
```

依次尝试，第一个成功（并通过 `checkProviderLeg`）的结果生效；全部失败时抛出 `no outdoor routing provider answered (<每个 Provider 的错误>)`。

传给 `planHybridRoute` 时，也可以直接传数组 `providers: { outdoorRouting: [remoteWalking] }`。阶段 3 按顺序尝试；阶段 4 在数组后追加本地 OSM。实测：远程 Provider 返回 HTTP 503 时，`02-322 → 01-165` 的完整 fallback 仍然成功（`providerIds: ['local-osm']`），并带一条 `provider-error` 警告，消息是 `remote: remote: HTTP 503`（Provider ID 出现了两次，因为远程错误消息本身已带 ID）。

## 路线状态 Provider {#status}

见 [路线状态](route-status)。要点：远程状态的每一项必须有 `updatedAt`，否则抛错；`source` 为空时用 `providerId` 填充。

## 位置匹配 Provider {#matcher}

`createLocalMapMatcherProvider(graph, () => currentRoute)`：有成功的路线时调用 `matchPositionToRoute`，否则只找最近节点并返回 `onRoute: false`、`distanceToRouteMeters: Infinity`、`notes: ['No route to match against.']`。`matchTrace` 对每个位置分别匹配（不做轨迹平滑）。见 [设备定位](device-navigation)。

## API Key 和后端代理 {#keys}

> [!DANGER]
> 不要把第三方服务的 API Key 写进前端代码、`requestMapper` 或环境变量 `PUBLIC_*`。前端打包后任何人都能看到。

推荐结构：

```mermaid
sequenceDiagram
  participant B as 浏览器（前端）
  participant P as 你的后端 /api/walking-route
  participant X as 外部路线服务
  B->>P: POST {from, to}（无 Key）
  P->>X: 请求 + API Key（服务端环境变量）
  X-->>P: 厂商格式的路线
  P-->>B: {coordinates, meters, seconds, steps}
  Note over B: responseMapper 转成 RemoteOutdoorRoute
```

后端负责：保存 Key、限流、缓存、把厂商格式转成简单格式、记录失败。前端的 `endpoint` 只指向自己的后端。

## 哪些功能需要外部服务 {#which-need-keys}

| 功能 | 不接外部服务时 | 接入后 |
|---|---|---|
| Gopher Way 路线、短距离室外连接、完整室外 fallback | 全部可用（本地数据） | 阶段 3 / 4 可以用更好的室外路线 |
| 建筑搜索 | 304 栋建筑的英文名、ID、代码、别名 | 可以加上模糊搜索、中文、房间名 |
| 路线状态 | 打包快照：全部“假定开放” | 真实的关闭和施工信息 |
| 位置匹配 | 本地匹配 | 地图库没有远程匹配工厂；需要时自己实现 `MapMatcherProvider` |
| 地图底图 | `CampusMap` 使用 OpenStreetMap 公共瓦片 `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`（不需要 Key，但需要联网，并受 OSM 瓦片使用政策约束；流量大的正式部署应换用自己的瓦片服务：用 `CampusMap` 的 `tileUrl` 和 `tileAttribution`） | — |

本文档站点和 Demo 没有接入任何外部服务，也不需要任何 API Key。
