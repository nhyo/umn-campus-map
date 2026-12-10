---
title: 核心接口
description: 六个最常用的接口：签名、输入、输出、失败方式，以及一个不依赖任何框架、可以直接复制使用的封装文件。
sources:
  - src/lib/routing/loader.ts
  - src/lib/routing/search.ts
  - src/lib/routing/hybrid-planner.ts
  - src/lib/routing/hybrid-types.ts
  - src/lib/routing/matcher.ts
  - src/lib/CampusMap.svelte
---

# 核心接口

绝大多数用法只需要下面六个接口。前五个是纯 TypeScript 函数，可以用在任何框架（React、Vue、Svelte、原生 JavaScript）和 Node 中；只有 `CampusMap` 是 Svelte 5 组件。它们都不需要 API Key，也不访问任何外部服务。其余导出见 [API 参考](api)。

## 一览 {#overview}

| # | 接口 | 输入 | 输出 | 失败时 |
|---|---|---|---|---|
| 1 | [`loadRouteGraph`](#load-route-graph) | 可选的 `fetch`、`signal` | `Promise<RouteGraph>` | Promise 被拒绝（网络或数据错误） |
| 2 | [`createLocalBuildingSearchProvider`](#search) → `search()` | 查询词 | `Promise<BuildingSearchResult[]>` | 不抛错；没有命中时返回 `[]` |
| 3 | [`planHybridRoute`](#plan-hybrid-route) | 起点、终点、偏好 | `Promise<PlannedRoute>` | 不抛错；看 `route.status` |
| 4 | [`getRouteInstructions`](#instructions) | `PlannedRoute` | `string[]` | 不抛错 |
| 5 | [`matchPositionToRoute`](#match-position) | 设备位置、路线 | `RouteMatch` | 不抛错 |
| 6 | [`CampusMap`](#campus-map) | props | 地图 | `onStatusChange('error')` |

```mermaid
flowchart LR
  L[loadRouteGraph] --> G[(RouteGraph)]
  G --> S[search]
  S -- searchResultToEndpoint --> P[planHybridRoute]
  G --> P
  P --> R[(PlannedRoute)]
  R --> I[getRouteInstructions]
  R --> M[matchPositionToRoute]
  R --> C[CampusMap]
```

除了 `CampusMap`，这些函数都从 `umn-campus-map/routing` 导入。

## 1. loadRouteGraph：加载路线图 {#load-route-graph}

```text
loadRouteGraph(options?: {
  fetch?: typeof fetch;      // Node 中需要传入，见下文
  signal?: AbortSignal;      // 取消加载
  sources?: RouteDataSources // 默认是包内打包的数据文件
}): Promise<RouteGraph>
```

- 读取包内打包的路线数据（约 7 MB JSON，HTTP 压缩后小得多），返回一张只读的 `RouteGraph`。其他接口都以它为输入。
- 整个会话**只加载一次**：把 Promise 缓存起来，在所有规划之间共享；加载失败时清掉缓存，下次调用再试。
- 在用户打开路线功能时再加载，不要在每个页面的初始化中加载。
- Node 的 `fetch` 不能读 `file://` 地址，需要传入自己的 `fetch`，见 [快速开始](getting-started#node)。

## 2. 搜索建筑 {#search}

```text
createLocalBuildingSearchProvider(
  index: CampusMapIndex | null,   // 传 null 即可
  options?: { graph?: RouteGraph; aliases?: Record<string, string[]>; providerId?: string }
): BuildingSearchProvider

provider.search({ query: string; limit?: number; campus?: string }): Promise<BuildingSearchResult[]>
searchResultToEndpoint(result: BuildingSearchResult): HybridRouteEndpoint
```

- **要传 `graph`**，这样才能搜到全部 304 栋建筑；不传时只能搜到 88 栋 Gopher Way 建筑。
- 可以按名称、建筑代码或 ID 搜索：`'keller hall'` 和 `'01-165'` 都是精确匹配（`score: 1`），`'centennial'` 是模糊匹配（`score: 0.95`）。结果按 `score` 从高到低排列，`limit` 默认是 8。
- 结果里的 `lat` / `lng` 是建筑标注点，只用来在地图上显示。规划路线时，用 `searchResultToEndpoint(result)` 把结果转成端点。
- 只能匹配 ASCII 字母和数字。中文名需要先映射成建筑 ID 或英文名，见 [建筑搜索](search)。

```ts
import { createLocalBuildingSearchProvider, searchResultToEndpoint, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const search = createLocalBuildingSearchProvider(null, { graph });
const [barn] = await search.search({ query: 'the barn', limit: 5 });
if (barn) console.log(searchResultToEndpoint(barn)); // { buildingId: '01-050', label: 'The Barn' }
```

## 3. planHybridRoute：规划路线 {#plan-hybrid-route}

```text
planHybridRoute({
  graph: RouteGraph,
  origin: HybridRouteEndpoint,
  destination: HybridRouteEndpoint,
  preferences?: Partial<HybridRoutePreferences>,
  waypoints?: HybridRouteEndpoint[]
}): Promise<PlannedRoute>
```

**端点**（`HybridRouteEndpoint`）只需要设置下面一种：

| 写法 | 含义 |
|---|---|
| `{ buildingId: '01-050' }` | 一栋建筑：走到它的 Gopher Way 节点；没有 Gopher Way 时走到它的入口 |
| `{ buildingId: '01-165', floor: '02' }` | 建筑的某一层（只限 Gopher Way 所在的楼层） |
| `{ lat: 44.9745, lng: -93.2327 }` | 一个坐标点：吸附到 75 m 内最近的室外道路或入口 |
| `searchResultToEndpoint(result)` | 一条搜索结果 |

可选的 `label` 会显示在说明文字中。

**最常用的偏好**（其余见 [混合路线](hybrid-routing#preferences)）：

| 偏好 | 默认 | 作用 |
|---|---|---|
| `maxOutdoorDistanceMeters` | `350` | 单段地面步行的最长距离（米） |
| `requireAccessible` | `false` | 无障碍路线：不走楼梯，也不走已知不可通行的路段 |
| `avoidStairs` / `avoidElevators` | `false` | 避开楼梯 / 电梯 |
| `allowFullExternalFallback` | `false` | 找不到 Gopher Way 路线时，是否允许整条路线都走室外 |

**返回值**：一定会得到一个 `PlannedRoute`，路线错误不会抛出。先看 `status`：

| `status` | 含义 | 要读取的字段 |
|---|---|---|
| `'success'` | 找到路线 | `distanceMeters`、`estimatedSeconds`、`routeStrategy`、`legs`、`warnings`、`summary.gopherWayShare` |
| `'invalid-input'` | 端点无效，例如建筑 ID 不存在 | `error.code`（例如 `unknown-building`）、`error.message` |
| `'no-route'` | 按当前偏好连不通 | `error`、`reasons` |
| `'provider-error'` | 配置的外部 Provider 全部失败 | `error`、`reasons` |

只有一种情况会抛出异常：没有传 `graph`，而且自动加载失败。所以应当总是传入 `graph`。

```ts
import { planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-050' }, // The Barn
	destination: { buildingId: '01-068' }, // Centennial Hall
	preferences: { maxOutdoorDistanceMeters: 350 }
});
if (route.status === 'success') {
	console.log(route.routeStrategy, Math.round(route.distanceMeters)); // gopher-way-with-outdoor-connector 988
} else {
	console.log(route.status, route.error?.code, route.error?.message);
}
```

> [!WARNING]
> 路线不是官方路线，也不保证无障碍或安全；时间是估算值。界面必须显示 `route.warnings`，见 [路线结果](route-results#warnings)。`warning.message` 是英文，中文界面应按 `warning.code`（和 `warning.params`）显示自己的文案。

## 4. getRouteInstructions：逐步说明 {#instructions}

```text
getRouteInstructions(route: PlannedRoute, networkName?: string): string[]
```

- 成功时，按顺序返回每一段的英文说明（上面的路线有 13 行），例如 `Walk 171 m outside to Accessible exterior entrance, University Avenue Ramp.`。
- 失败时只有一行，内容是 `route.error.message`。
- 需要其他语言时，按 `route.legs` 的 `mode`、`distanceMeters` 和 `from` / `to` 自己生成文字，见 [路线结果](route-results)。

## 5. matchPositionToRoute：位置匹配 {#match-position}

```text
matchPositionToRoute(
  graph: RouteGraph,
  position: { lat: number; lng: number; accuracyMeters?: number; floor?: string; buildingId?: string },
  route: PlannedRoute,
  options?: { onRouteMeters?: number }   // 默认 25 m，按定位精度最多放宽到 50 m
): RouteMatch
```

- 返回 `onRoute`、`distanceToRouteMeters`、`shouldReroute`、`confidence`（`high` / `medium` / `low` / `unknown`，取决于 `accuracyMeters`）。
- `shouldReroute: true` 表示设备已经离开路线，而且定位精度足够，可以从当前位置重新规划。
- 这个函数本身不做节流。调用方要自己节流，并在连续几次偏离后才重新规划，见 [设备定位](device-navigation)。
- GPS 不会提供楼层。只有用户选了楼层时才传 `floor`。

## 6. CampusMap：地图组件 {#campus-map}

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import type { PlannedRoute } from 'umn-campus-map/routing';

	let { route = null }: { route?: PlannedRoute | null } = $props();
</script>

<div style="height: 70vh">
	<CampusMap variant="fill" gopherWaySources={bundledGopherWaySources} gopherWayMode plannedRoute={route} />
</div>
```

- 父元素必须有高度。Leaflet 在浏览器里才加载，组件可以放在服务端渲染的页面中。
- `plannedRoute` 按段类型着色。图例和列表请使用同一组颜色 `ROUTE_MODE_COLORS`。
- 不使用 Svelte 时，用自己的地图库绘制 `route.geometry`（GeoJSON `LineString` / `MultiLineString`）或每段的 `leg.geometry`，颜色同样取自 `ROUTE_MODE_COLORS`。全部 props 见 [CampusMap 集成](campus-map)。

## 可直接复制的封装文件 {#portable-module}

下面这个文件把前五个接口包成四个函数，不依赖任何框架。使用方法：

1. 安装地图库（见 [安装](getting-started#install)）。
2. 把文件保存为 `campus-routing.ts`，放在源码目录的任意位置。
3. 在页面或组件里导入 `searchBuildings`、`planCampusRoute`、`checkPosition`。

```ts file=campus-routing.ts
// 不依赖任何框架的封装：保存为 campus-routing.ts 即可使用。
import {
	createLocalBuildingSearchProvider,
	getRouteInstructions,
	loadRouteGraph,
	matchPositionToRoute,
	planHybridRoute,
	searchResultToEndpoint,
	type BuildingSearchProvider,
	type BuildingSearchResult,
	type DevicePosition,
	type HybridRouteEndpoint,
	type HybridRoutePreferences,
	type PlannedRoute,
	type RouteGraph
} from 'umn-campus-map/routing';

let graphPromise: Promise<RouteGraph> | null = null;
let searchProvider: BuildingSearchProvider | null = null;

/** 路线图：整个会话只加载一次；加载失败时清掉缓存，下次调用重试。Node 中传入 fetch。 */
export function getGraph(options: { fetch?: typeof fetch } = {}): Promise<RouteGraph> {
	return (graphPromise ??= loadRouteGraph(options).catch((error: unknown) => {
		graphPromise = null;
		throw error;
	}));
}

/** 按名称、建筑代码或 ID 搜索全部建筑。 */
export async function searchBuildings(query: string, limit = 8): Promise<BuildingSearchResult[]> {
	if (!query.trim()) return [];
	searchProvider ??= createLocalBuildingSearchProvider(null, { graph: await getGraph() });
	return searchProvider.search({ query, limit });
}

/** 端点：建筑 ID、搜索结果或端点对象。 */
export type Place = string | BuildingSearchResult | HybridRouteEndpoint;

export type PlanOutcome =
	| { ok: true; route: PlannedRoute; instructions: string[]; warningCodes: string[] }
	| { ok: false; code: string; message: string };

/** 规划一条路线。路线错误不会抛出，统一返回 { ok: false }。 */
export async function planCampusRoute(
	from: Place,
	to: Place,
	preferences: Partial<HybridRoutePreferences> = {}
): Promise<PlanOutcome> {
	const route = await planHybridRoute({
		graph: await getGraph(),
		origin: toEndpoint(from),
		destination: toEndpoint(to),
		preferences
	});
	if (route.status !== 'success') {
		return { ok: false, code: route.error?.code ?? route.status, message: route.error?.message ?? 'No route.' };
	}
	return {
		ok: true,
		route,
		instructions: getRouteInstructions(route),
		warningCodes: route.warnings.map((warning) => warning.code)
	};
}

/** 设备是否还在路线上，是否应当重新规划。调用方负责节流。 */
export async function checkPosition(route: PlannedRoute, position: DevicePosition) {
	const match = matchPositionToRoute(await getGraph(), position, route);
	return { onRoute: match.onRoute, shouldReroute: match.shouldReroute, distanceMeters: match.distanceToRouteMeters };
}

function toEndpoint(place: Place): HybridRouteEndpoint {
	if (typeof place === 'string') return { buildingId: place };
	return 'providerId' in place ? searchResultToEndpoint(place) : place;
}
```

使用示例（任意框架）：

```ts
import { checkPosition, planCampusRoute, searchBuildings } from './campus-routing';

const [from] = await searchBuildings('the barn');
const outcome = await planCampusRoute(from ?? '01-050', '01-068', { maxOutdoorDistanceMeters: 350 });

if (outcome.ok) {
	console.log(Math.round(outcome.route.distanceMeters), 'm'); // 988 m
	console.log(outcome.instructions.length); // 13
	const here = await checkPosition(outcome.route, { lat: 44.97733, lng: -93.22913, accuracyMeters: 8 });
	console.log(here.onRoute, here.shouldReroute); // true false
} else {
	console.log(outcome.code, outcome.message); // 例如 unknown-building
}
```

建筑 ID 不存在时，返回 `{ ok: false, code: 'unknown-building', message: 'origin: No building nope in the routing data.' }`。

移植时要注意：

| 环境 | 需要做的 |
|---|---|
| 浏览器（Vite、webpack 5、Rollup） | 不需要配置：打包工具会把数据文件复制进构建产物 |
| Node | 第一次调用前执行 `getGraph({ fetch: fileFetch })`，`fileFetch` 见 [快速开始](getting-started#node) |
| 服务端渲染 | 只在浏览器端调用这些函数，不要在每个请求里加载路线图 |
| 不用 TypeScript | 删掉类型标注，或者从构建好的 `.js` 导入；函数和参数完全一样 |
