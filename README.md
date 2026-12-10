# umn-campus-map

**简体中文** | [English](README.en.md) | [在线地图](https://umn-campus-map.vercel.app/) | [技术文档](https://umn-campus-map.vercel.app/docs/zh-CN)

> **[在线地图](https://umn-campus-map.vercel.app/)**：打开即可使用的 UMN Campus Explorer，可以搜索建筑、选择楼层、点选 Gopher Way 通道并查看详情。

[![Release](https://img.shields.io/github/v/release/nhyo/umn-campus-map?sort=semver)](https://github.com/nhyo/umn-campus-map/releases/latest)
[![License: MIT](https://img.shields.io/github/license/nhyo/umn-campus-map)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/nhyo/umn-campus-map/total)](https://github.com/nhyo/umn-campus-map/releases)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Leaflet 1.9](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)](https://leafletjs.com/reference-1.9.4.html)

本仓库包含两部分：

- **`umn-campus-map` 组件库**：一个 Svelte 5 组件，在 Leaflet 地图上显示明尼苏达大学双城校区，
  提供可切换的 Gopher Way 图层（连通建筑、室内走廊、路线和跨楼层路段），并可选择建筑、楼层和通道。
- **UMN Campus Explorer 独立站**（`src/routes`）：基于该组件的公共地图首页，可以搜索建筑、
  选择楼层、点选 Gopher Way 通道并查看详情，同时提供图例、覆盖范围、数据来源和官方地图链接。

从 0.3.0 起，发布包**附带一份 Gopher Way 数据快照**（四个 GeoJSON，约 1.1 MB），通过单独的入口
`umn-campus-map/gopher-way-data` 按需使用；也可以继续传入自己的数据 URL。数据字段、覆盖范围和
快照信息见 [DATA_SOURCES.md](DATA_SOURCES.md)。

从 0.4.0 起还附带这些建筑的**基础信息**（正式名称、缩写、地址、类型、建成年份、无障碍类别、照片和
官方详情页），来自 campusmaps.umn.edu 背后的 UMN 建筑图层，通过入口 `umn-campus-map/building-info` 使用。

从 0.5.0 起附带**路线数据和路线规划器**：路线节点和连接、建筑入口、电梯/楼梯/楼层名称变化、
无障碍、门禁、方向、室内外、估算时间和路线状态，来自 UMN 官方 ArcGIS 图层，每条记录都标明来源以及
连接是 official、inferred 还是 unknown；另附来自 OpenStreetMap 的室外路网（按项目规则不设限制，只在
建筑入口与 Gopher Way 相连）。通过入口 `umn-campus-map/routing` 使用（`planRoute`），详见
[DATA_SOURCES.md](DATA_SOURCES.md#路线数据routing)。地图范围也扩大到整个双子城校区（含 St. Paul）。

0.6.0 新增 **Gopher Way 优先的混合路线规划**（`planHybridRoute`）：先找纯 Gopher Way 路线，不行时在
Gopher Way 入口之间加短距离地面连接，只有明确允许时才完全走室外；可接入外部地面路线、建筑搜索、
地图匹配和路线状态 Provider（API Key 由上层应用注入）。`CampusMap` 可以直接显示规划出的路线和设备位置，
见[混合路线规划](#混合路线规划gopher-way-优先)。

0.7.0 按项目规则调整路线数据：所有连接默认开放、双向；出入口通向所在建筑每一层；同一建筑楼层连通；
5 m 内的断点连上；没有出入口的建筑从离道路最近处进入。所有 Gopher Way 建筑都能从室外到达。

0.8.0 起电梯和楼梯默认可用并通向所在建筑每一层；无障碍未知时默认按可通行处理
（`allowUnknownAccessibility` 默认 `true`），开启无障碍偏好也能规划出路线。

## Online Website

- [Open the online map](https://umn-campus-map.vercel.app/)
- [中文技术文档](https://umn-campus-map.vercel.app/docs/zh-CN)
- [English Documentation](https://umn-campus-map.vercel.app/docs/en-US)

技术文档和地图是同一个网站：地图在 `/`，文档在 `/docs`（`/docs` 默认进入中文，之后进入上次选择的语言）。
文档说明怎样在 project 中集成本库（数据、API、混合路线、错误和限制、示例），并带一个直接使用本库代码的路线
Demo。地图顶栏的 Documentation 和 About 面板也有文档入口。

## 给 AI 的文件

用 AI 编程工具接入或开发这个库时，让它读 [`AI.md`](AI.md)（也在 `node_modules/umn-campus-map/AI.md` 和 https://umn-campus-map.vercel.app/AI.md ）：用法事实、全部导出和代码、经过类型检查的示例、仓库说明和全部类型声明都在这一个文件里，由 `npm run ai:build` 生成。见[文档站点：给 AI 的文件](https://umn-campus-map.vercel.app/docs/zh-CN/docs-site#ai)。

## 安装组件

本包以 GitHub Release 附件（tarball）的形式分发，没有发布到 npm 仓库。请固定版本安装：

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz
```

同伴依赖（peer dependency）：`svelte@^5`。运行时依赖（`leaflet`、`@lucide/svelte`）会自动安装。

## 组件用法

### 使用包内附带的数据

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
</script>

<CampusMap gopherWaySources={bundledGopherWaySources} />
```

`bundledGopherWaySources` 用 `new URL(..., import.meta.url)` 指向包内文件，Vite、webpack 5 等打包工具
会把四个文件复制到构建产物中。只有导入这个入口时才会打包数据。原始文件也可以通过
`umn-campus-map/data/gopher-way/<文件名>.geojson` 引用。

### 建筑基础信息

```ts
import { getBuildingInfo, formatAddress } from 'umn-campus-map/building-info';

const info = getBuildingInfo('01-165'); // 参数为 CampusBuilding.code
info?.officialName; // 'Kenneth H Keller Hall'
info?.abbreviation; // 'KHKH'
formatAddress(info); // '200 Union Street SE, Minneapolis, MN 55455'
info?.detailPageUrl; // 官方详情页，含开放时间
```

这个入口还导出 `buildingInfo`（全部记录）、`buildingInfoSource`（来源和抓取日期）以及类型
`CampusBuildingInfo`、`CampusBuildingAddress`。开放时间只在官方详情页上，包里不包含。

### 路线数据

```ts
import { loadRouteGraph, planRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph(); // 读取包内 src/lib/data/routing/ 的文件（含室外路网）
const route = planRoute(
	graph,
	{ buildingId: '01-165', floor: '04' }, // 也可以是节点 ID、{ lat, lng } 或 { accessPointId }
	{ lat: 44.9762, lng: -93.233 },
	{ optimize: 'time', accessibleOnly: true, allowUnknownAccessibility: true }
);
if (route.found) {
	route.legs; // 按建筑/楼层/方式分段：walk、elevator、floor-change、building-change、entrance、outdoor
	route.geometry; // 整条路线的 LineString（行走方向）
	route.totalEstimatedSeconds; // 估算值
	route.warnings; // 路线中所有不确定的地方
} else {
	route.reason; // origin-not-found | destination-not-found | no-path
	route.relaxations; // 放宽哪一项偏好就能找到路线
}
```

**项目规则**（维护者决定，不是官方数据）：不使用实时状态，所有连接默认开放、双向；出入口直接通向
所在建筑的每一层，可进可出；同一建筑的楼层视为连通，没有官方转换要素的楼层变化也按连通处理；
相距 5 m 内的断点直接连上；没有出入口的建筑，在离室外道路最近处进入（`synthetic: true` 的入口）；
电梯和楼梯默认可用并通向所在建筑每一层；无障碍未知时默认按可通行处理（`allowUnknownAccessibility`
默认 `true`，设为 `false` 可恢复严格模式；楼梯始终不算无障碍）。
详见 [DATA_SOURCES.md](DATA_SOURCES.md#路线数据routing)。

`planRoute` 用 Dijkstra 求代价最小的路线（默认按估算时间，`optimize: 'distance'` 按距离）。
关闭的路段（例如由状态 Provider 提供时）永远不用，受限路段默认不用；可以给 `inferred` 连接、
未知无障碍和换层加惩罚（`inferredPenaltySeconds`、`unknownAccessibilityPenaltySeconds`、
`floorChangePenaltySeconds`）。结果的 `summary` 统计了推断连接、同建筑假设、室外、未知状态等步数。

室外道路来自 OpenStreetMap（© OpenStreetMap contributors，ODbL），按项目规则**没有任何限制**：
任何人、任何方向、任何时间都可以走（只有台阶不算无障碍）。室内和室外只在建筑入口相连，所以 Gopher Way
没连上的建筑之间、Minneapolis 和 St. Paul 之间都可以经室外道路规划。只想用 Gopher Way 时，
传入不含 `outdoorNetwork` 的 `sources`：

```ts
const { outdoorNetwork, ...indoorOnly } = bundledRouteDataSources;
const graph = await loadRouteGraph({ sources: indoorOnly });
```

这不是官方路线：室内连接多为推断，状态大多未知，室外道路不考虑天气、施工和交通。

其他工具：

- `RouteGraph` 包含 `nodes`、`edges`、`accessPoints`、`verticalConnectors`、`segmentAttributes`、
  `routeStatus`、`manifest`，以及按 ID 的索引和邻接表。
- `checkEdge()` 默认不使用关闭、受限（部分关闭）和 `unknown` 的连接；`inferred` 的连接可用但会在
  `reasons` 中说明。门禁没有数据时是 `unknown`；无障碍为 `unknown` 时按项目规则默认可通行（`allowUnknownAccessibility: false`
  时不可）。
- 还导出 `loadRouteData()`、`parseRouteData()`、`parseOutdoorNetwork()`、`decodePolyline()`、
  `buildRouteGraph()`、`isOutdoorEdge()`、`reachableFrom()`、
  `validateRouteData()`、`bundledRouteDataSources` 和全部类型（`RouteNode`、`RouteEdge`、
  `AccessPointProperties`、`VerticalConnectorProperties`、`SegmentAttributes`、`RouteStatus`、
  `RouteDataManifest` 等）。
- 独立站有一个简单的路线面板（见“运行独立站”）。

### 混合路线规划（Gopher Way 优先）

`planHybridRoute()` 是面向应用的高级接口：尽量走 Gopher Way，只在必要时走一小段地面，
只有明确允许时才完全交给室外路线。

```ts
import { createFallbackRoutePlanner, planHybridRoute, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({
	graph, // 可省略：省略时加载并缓存包内数据
	origin: { buildingId: '01-050' }, // The Barn（没有 Gopher Way）
	destination: { buildingId: '01-068' }, // Centennial Hall（没有 Gopher Way）
	preferences: { maxOutdoorDistanceMeters: 350, requireAccessible: false },
	allowFullExternalFallback: false // 默认 false
});

route.status; // success | no-route | invalid-input | provider-error
route.routeStrategy; // gopher-way-only | gopher-way-with-outdoor-connector | outdoor-only | full-external-fallback | none
route.legs; // 每段：mode、geometry、distanceMeters、estimatedSeconds、from、to、edgeIds、providerId、source、status、segments、instructions、warnings
route.summary; // gopherWayMeters、outdoorMeters、externalMeters、gopherWayShare、outdoorConnectors、floorChanges、longestOutdoorMeters
route.transitions; // 电梯、楼梯、楼层名称变化、进出建筑的位置
route.stages; // 每个阶段的结果：found | no-path | skipped | error
route.reasons; // 没有路线时的原因，以及放宽哪一项就能找到路线
```

终点可以是 `{ nodeId }`、`{ accessPointId }`、`{ buildingId, floor? }`、`{ lat, lng }` 或节点 ID 字符串；
按优先级 nodeId > accessPointId > buildingId > 坐标解析。建筑解析为它的 Gopher Way 节点（没有 Gopher Way
的建筑解析为它的入口；没有出入口的建筑解析为离室外道路最近的那个点），**从不使用建筑中心点**；
坐标只吸附到 75 m 内的室外节点或入口。
`resolveRouteEndpoint()` 单独提供这一步。

**纯 Gopher Way 路线与混合路线**

- **纯 Gopher Way 路线**（`gopher-way-only`）：只用室内部分——Gopher Way 路线、建筑间连接、同建筑连接、
  电梯和楼层转换。`planGopherWayRoute(graph, origin, destination, preferences)` 只做这一步（同步）。
- **混合路线**（`gopher-way-with-outdoor-connector`）：Gopher Way 之外加上**短距离地面连接**
  （`outdoor-connector`）：从起点建筑走到附近的 Gopher Way 入口、在两段不相连的 Gopher Way 之间走一小段、
  或从 Gopher Way 出口走到终点建筑。每段地面连接不超过 `maxOutdoorDistanceMeters`（默认 350 m），
  两段地面连接之间必须真的走过室内路段（进出同一个入口不能把地面连接接起来）。
- **完整外部 fallback**（`full-external-fallback`）：整条路线走室外，不使用 Gopher Way。

规划按阶段进行，前一阶段找到路线就停止：

1. 纯 Gopher Way；
2. 本地混合：Gopher Way + 本地 OpenStreetMap 道路上的短距离地面连接；
3. Provider 混合：每一侧先用本地道路；本地数据走不通的一侧才调用 `providers.outdoorRouting`，
   在按直线距离排序的候选入口之间补上地面连接（最多 `maxCandidateAccessPoints` 个入口、
   `maxCandidatePairs` 对组合）；
4. 完整外部 fallback：**只有 `allowFullExternalFallback: true` 时**才运行，先用 Provider，再用本地
   OpenStreetMap 道路。结果带 `no-gopher-way` 警告，地图上显示“This route does not use the Gopher Way
   indoor network.”

`allowOutdoorConnector: false`（或 `preferences.allowOutdoorFallback: false`）时只做第 1 步。
外部路线引擎只会在第 3、4 步被调用。成本按时间（`preferShortestDistance` 时按距离）计算；
`preferIndoor` 时室外乘 1.5，每次出门加 30，`avoidFloorChanges` 时每次换层加 120，楼梯加 10；
`avoidClosedSegments: false` 时关闭（+900）和受限（+300）路段可以使用但会加惩罚并给出警告。

**区分各类路段**

`leg.mode` 为 `gopher-way`、`indoor-hallway`、`entrance`、`outdoor-connector`、`outdoor-walk`、`stairs`、
`elevator`、`floor-transition`；`leg.source` 为 `local` 或 `external`，`leg.providerId` 为 `local-gopher-way`、
`local-osm` 或 Provider 的 ID。`combineRouteLegs()` 可以把自己的路段（例如 Provider 返回的）合成一条
`PlannedRoute`，`getRouteInstructions()` 返回整条路线的文字说明。

**本地路线图**

`loadRouteGraph()` 读取包内文件；也可以传 `sources` 指向自己托管的同名文件，或传 `fetch`（例如在 Node
中读本地文件）。`findNearbyGopherWayAccessPoints(graph, endpoint, { limit })` 按步行距离列出附近的
Gopher Way 入口；`findNearestRouteNode()` 找到最近的路线节点。

**Provider：建筑搜索、地面路线、地图匹配、路线状态**

外部服务都通过 Provider 接入，本包不内置任何 API Key。**API Key 由上层应用注入**（例如从服务端环境
变量读取后放进请求头，或经由自己的后端代理），不要写进本包或仓库。

```ts
import {
	createLocalBuildingSearchProvider,
	createRemoteBuildingSearchProvider,
	createFallbackBuildingSearchProvider,
	searchResultToEndpoint,
	createLocalOutdoorRoutingProvider,
	createRemoteOutdoorRoutingProvider,
	createFallbackOutdoorRoutingProvider
} from 'umn-campus-map/routing';

// 建筑搜索：本地（精确，再模糊）+ 远程
const search = createFallbackBuildingSearchProvider([
	createLocalBuildingSearchProvider(index, { graph }), // index 来自 CampusMap 的 onIndexReady，可为 null
	createRemoteBuildingSearchProvider({
		providerId: 'campus-search',
		endpoint: '/api/building-search', // 自己的后端，在那里加上 API Key
		responseMapper: (body) => body.results // -> BuildingSearchResult[]
	})
]);
const [hit] = await search.search({ query: 'Keller' });
const origin = searchResultToEndpoint(hit); // { buildingId, floor?, accessPointId? }，从不使用标注点

// 地面路线：远程服务失败时回到本地 OpenStreetMap 道路
const outdoorRouting = createFallbackOutdoorRoutingProvider([
	createRemoteOutdoorRoutingProvider({
		providerId: 'my-walking-router',
		endpoint: '/api/walk', // 或第三方地址；Key 由应用放进 requestMapper 的请求头
		requestMapper: (request, endpoint) => ({ url: endpoint, init: { method: 'POST', body: JSON.stringify(request) } }),
		responseMapper: (body) => ({ geometry: body.geometry, distanceMeters: body.distance, durationSeconds: body.duration })
	}),
	createLocalOutdoorRoutingProvider(graph)
]);

const route = await planHybridRoute({ graph, origin, destination, providers: { outdoorRouting } });
```

Provider 返回的路段会被检查：没有几何、距离无效、或者超过 40 m 的两点直线都会被拒绝（不会把一条
编造的直线当成路线）。`createFallbackRoutePlanner({ providers, preferences })` 把图的加载、缓存和
Provider 组合在一起，返回 `{ graph(), plan(request) }`。

路线状态 Provider（`createLocalRouteStatusProvider`、`createRemoteRouteStatusProvider`、
`createFallbackRouteStatusProvider`）在规划前更新路段、出入口和垂直连接的状态；读取失败时使用包内状态并
给出 `stale-status` 警告。`getRouteStatus(graph, targetId)` 查询单个对象的状态。

**设备位置**

```ts
import { matchPositionToRoute, findNearestRouteNode } from 'umn-campus-map/routing';

const match = matchPositionToRoute(graph, { lat, lng, accuracyMeters, floor }, route);
match.onRoute; // 是否在路线 25 m 内（按精度放宽，最多再加 25 m）
match.shouldReroute; // 偏离路线且定位可信时为 true
match.floor; match.floorSource; // device | route | unknown
match.confidence; // high（≤10 m）| medium（≤30 m）| low | unknown
```

GPS 在室内不可靠，也不知道楼层：楼层只来自用户/设备给的 `floor`，否则来自匹配到的路段；室内匹配
没有楼层时可信度最多为 `low`。`createLocalMapMatcherProvider()` 提供同样功能的 Provider 接口。

**校验**

`validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters })` 检查路线中的边都存在、关闭路段没有被
当作开放、室外路段来自已知道路或有名字的 Provider、每段地面连接不超过上限。

**不能作为安全或无障碍保证**：路线中大部分室内连接是推断的（`inferred`），“全部开放、双向、入口通向
各层”是项目规则而不是实际状态，门禁和无障碍大多 `unknown`，时间是估算值；地面连接不考虑天气、施工
和交通。每条路线的 `warnings` 列出了这些不确定之处。
哪些连接是 official / inferred / unknown 见 [DATA_SOURCES.md](DATA_SOURCES.md#路线数据routing)。

### 在地图上显示路线

```svelte
<CampusMap
	gopherWaySources={bundledGopherWaySources}
	plannedRoute={route}
	routeAlternatives={[]}
	currentPosition={position}
	activeRouteEdgeIds={match?.nearestEdgeId ? [match.nearestEdgeId] : []}
	showRouteInstructions
	focusPadding={{ bottom: panelHeight }}
	onRouteEdgeClick={(edgeId, leg) => …}
	onRouteNodeClick={(nodeId) => …}
	onRouteRendered={(route) => …}
/>
```

- 各类路段颜色不同：Gopher Way 酱红色粗线、室内连接玫红色、入口紫色、地面连接蓝色点线、
  外部 Provider 的路段为虚线、电梯/楼梯/换层为橙色（颜色见导出的 `ROUTE_MODE_COLORS`、
  `ROUTE_MODE_LABELS`）。
- 起点 A（绿色）和终点 B（酱红色）标记；电梯、楼梯、进出建筑处有图标。
- 关闭路段叠加红色虚线，受限路段叠加橙色虚线；`activeRouteEdgeIds` 用金色高亮。
- `routeAlternatives` 画成灰色虚线；`currentPosition` 画成蓝点和精度圈。
- 新路线出现时地图会缩放到整条路线，并避开 `focusPadding`（例如底部面板），路线不会被面板遮住。
- 完整外部 fallback 的路线顶部显示 “This route does not use the Gopher Way indoor network.”
- 不传 `plannedRoute` 等新参数时，组件行为与之前完全相同。

示例见 [`examples/hybrid-routing/`](examples/hybrid-routing/)。

### 使用自己的数据（与 0.1.x 相同）

自己的数据必须符合[数据格式规范](docs/zh-CN/data-spec.md)（当前 1.0.0）：必需字段、一致性规则和版本规则；随包附带 JSON Schema（`umn-campus-map/schemas/*.schema.json`），一致性用 `validateRouteData` 检查。

```svelte
<script lang="ts">
	import { CampusMap, type GopherWaySources } from 'umn-campus-map';

	const gopherWaySources: GopherWaySources = {
		buildings: '/data/gopher-way/buildings.geojson',
		hallways: '/data/gopher-way/hallways.geojson',
		routes: '/data/gopher-way/routes.geojson',
		differentLevel: '/data/gopher-way/different-level.geojson'
	};
</script>

<CampusMap {gopherWaySources}>
	{#snippet toolbar()}
		<!-- 可选：自定义底部工具栏 -->
	{/snippet}
</CampusMap>
```

### 选择建筑、楼层和通道

```svelte
<script lang="ts">
	import { CampusMap, type CampusMapIndex } from 'umn-campus-map';

	let index = $state.raw<CampusMapIndex | null>(null);
	let gopherWayMode = $state(false);
	let selectedBuildingId = $state<string | null>(null);
	let selectedFloor = $state<string | null>(null);
	let selectedSegmentId = $state<string | null>(null);
</script>

<CampusMap
	{gopherWaySources}
	selectable
	bind:gopherWayMode
	bind:selectedBuildingId
	bind:selectedFloor
	bind:selectedSegmentId
	onIndexReady={(value) => (index = value)}
/>
```

`onIndexReady` 给出的 `CampusMapIndex` 列出所有建筑（名称、数据 ID、楼层、范围、是否在地图范围内）
和所有通道（图层、OBJECTID、楼层、按几何计算的长度）。把 `selectedBuildingId` 设为某个建筑的 `id`，
地图会移到该建筑并高亮它的默认楼层。

### 参数

| 参数                 | 类型                              | 说明                                                                     |
| -------------------- | --------------------------------- | ------------------------------------------------------------------------ |
| `gopherWaySources`   | `GopherWaySources \| null`        | 四个 GeoJSON 的 URL。不传时只显示底图，Gopher Way 按钮不可用。           |
| `toolbar`            | `Snippet`                         | 可选的底部工具栏。传入后图例会上移，为工具栏留出空间。                   |
| `label`              | `string`                          | 地图区域的无障碍标签。                                                   |
| `variant`            | `'card' \| 'fill'`                | `card`（默认）：30rem 以上显示为圆角卡片。`fill`：填满父元素。           |
| `showLegend`         | `boolean`                         | 是否显示内置图例，默认 `true`。                                          |
| `showZoomControls`   | `boolean`                         | 是否显示放大、缩小按钮，默认 `true`。                                    |
| `showModeToggle`     | `boolean`                         | 是否显示切换地图模式的按钮，默认 `true`；隐藏后仍可用 `bind:gopherWayMode`。 |
| `showModeBadge`      | `boolean`                         | Gopher Way 模式下是否显示模式标签，默认 `true`。                         |
| `networkName`        | `string`                          | 内置文字里通道网络的名称，默认 `'Gopher Way'`。                          |
| `labels`             | `CampusMapLabelOverrides`         | 地图文字，可只传一部分；`CAMPUS_MAP_LABELS_ZH_CN` 为内置中文。默认英文。 |
| `theme`              | `CampusMapThemeOverrides`         | 控件和图形颜色，可只传一部分。默认 UMN 酒红和金色。                      |
| `maxZoom`            | `number`                          | 最大缩放级别，`minZoom`–22，默认 `22`。超过 `maxNativeZoom` 时底图会放大变模糊，Gopher Way 建筑、走廊和路线仍然清晰。 |
| `tileUrl`            | `string`                          | 底图瓦片地址模板，默认 OpenStreetMap 公共瓦片。正式部署应换成自己的瓦片服务。 |
| `tileAttribution`    | `string`                          | 底图署名（HTML）。默认瓦片时是 OSM 署名，自定义瓦片时为空，要写上服务商的署名。 |
| `maxNativeZoom`      | `number`                          | 瓦片服务实际提供的最高级别，默认 `19`。 |
| `bounds`             | `MapBounds \| null`               | 地图能移动的范围 `[西南角, 东北角]`，默认 UMN 双城校区；`null` 表示不限制。 |
| `center`             | `LatLngTuple`                     | 初始中心点 `[纬度, 经度]`，默认 `[44.974, -93.234]`。 |
| `initialZoom`        | `number`                          | 初始缩放级别，默认 `16`。 |
| `minZoom`            | `number`                          | 最小缩放级别，默认 `13`。 |
| `selectable`         | `boolean`                         | 是否允许点按建筑、走廊和路线进行选择，默认 `false`。                     |
| `gopherWayMode`      | `boolean`（可绑定）               | Gopher Way 模式开关。                                                    |
| `selectedBuildingId` | `string \| null`（可绑定）        | 当前建筑的 `CampusBuilding.id`。                                         |
| `selectedFloor`      | `string \| null`（可绑定）        | 当前楼层代码，例如 `04`、`0B`。                                          |
| `selectedSegmentId`  | `string \| null`（可绑定）        | 当前通道的 `GopherWaySegment.id`，例如 `routes:60`。                     |
| `focusPadding`       | `MapPadding`                      | 地图移到选中项时需要避开的区域（像素），例如被底部面板遮挡的高度。       |
| `onIndexReady`       | `(index: CampusMapIndex) => void` | 数据加载并建立索引后调用一次。                                           |
| `onMapReady`         | `(context: CampusMapReadyContext) => void \| (() => void)` | Leaflet 地图创建后调用一次，`context` 有 `map`、`leaflet`、`baseLayer`，可以加自己的图层和控件；返回的函数在组件销毁时调用。 |
| `onStatusChange`     | `(status: GopherWayStatus) => void` | 数据状态变化时调用：`unconfigured`、`loading`、`ready`、`error`。      |
| `plannedRoute`       | `PlannedRoute \| null`             | 要显示的路线（`planHybridRoute` 的结果）。不传时不显示任何路线。         |
| `routeAlternatives`  | `PlannedRoute[]`                    | 其他候选路线，灰色虚线。                                                 |
| `currentPosition`    | `DevicePosition \| null`           | 设备位置，蓝点和精度圈。                                                 |
| `activeRouteEdgeIds` | `string[]`                          | 需要高亮的路线边，例如当前步骤。                                         |
| `showRouteInstructions` | `boolean`                        | 在地图上显示分段说明，默认 `false`。                                     |
| `onRouteEdgeClick`   | `(edgeId, leg, legIndex) => void`   | 点击路线段时调用。                                                       |
| `onRouteNodeClick`   | `(nodeId: string) => void`          | 点击起终点、电梯、楼梯、出入口标记时调用。                               |
| `onRouteRendered`    | `(route: PlannedRoute \| null) => void` | 路线画完后调用（清除时为 `null`）。                                 |

导出的类型：`CampusMapProps`、`GopherWaySources`、`GopherWayStatus`、`CampusMapIndex`、
`CampusBuilding`、`CampusFloor`、`GopherWaySegment`、`GopherWaySegmentLayer`、`MapPadding`；
另导出 `floorLabel()`、常量 `UNSPECIFIED_FLOOR`，路线样式 `ROUTE_MODE_COLORS`、`ROUTE_MODE_LABELS`，以及地图文字和颜色 `CAMPUS_MAP_LABELS_ZH_CN`、`DEFAULT_LABELS`、`resolveLabels`、`DEFAULT_THEME`、`resolveTheme`。

### 行为

- Leaflet 在组件挂载后才导入，因此组件可以安全地参与 SSR。
- 先在加载画面后显示普通 OpenStreetMap 底图；四个 GeoJSON 文件并行请求，Gopher Way
  图层在底图显示后才构建，之后每次切换都复用同一图层。URL 只在挂载时读取一次。
- 建筑、走廊和路线按 `SITE_BUILDING_FLOOR` 中的建筑和楼层代码关联；没有标准代码的要素按
  `BLDG_NAME_LABEL` 关联。数据中没有路段之间的连接关系，组件不会推断连接（路线连接见
  `umn-campus-map/routing`）。
- `selectable` 时，路线上方叠加了较宽的透明点击区域，手机上也能点中细线。
- 选中状态与图层开关相互独立，切换图层时高亮保留。
- 组件自带 Leaflet 样式表，无需额外导入 CSS。

底图瓦片来自 OpenStreetMap，请遵守
[OSM 瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)。

## 运行独立站

```sh
npm install
cp .env.example .env   # 设置 VITE_GOPHER_WAY_DATA_URL
npm run dev
```

独立站默认使用包内附带的数据，无需配置。构建变量 `VITE_GOPHER_WAY_DATA_URL` 可以改为读取另一个
数据目录（需包含四个同名文件，跨域时需允许 CORS）；设为 `none` 时只显示底图，并在页面上说明数据
未配置、给出官方地图链接。

独立站功能：

- 搜索双子城校区（Minneapolis East Bank、West Bank 和 St. Paul）的 Gopher Way 建筑（按名称、正式名称、
  缩写、地址或数据 ID）；
- 建筑详情显示正式名称、缩写、地址、类型、建成年份、无障碍类别和照片，并链接到官方详情页
  （开放时间和出入信息）；
- 选中建筑后移动视野、高亮建筑，并列出数据中有的楼层；
- 选择楼层后查看建筑轮廓、走廊和该楼层的通道；没有楼层平面时会明确说明；
- 在列表中或地图上点选通道，查看建筑、楼层、类型、长度和来源（文件、OBJECTID、原始代码）；
- 手机上使用底部详情面板，宽屏使用侧栏；
- 图例、覆盖范围、已知缺失项、数据来源和 UMN 官方地图链接；
- “Directions” 面板：选择起点和终点建筑（及楼层）、无障碍/避开楼梯/完整外部 fallback/最长地面步行等偏好，
  用 `planHybridRoute` 规划并在地图上显示路线、分段、说明和警告（路线数据在打开面板时才加载）。

## 开发

```sh
npm run dev        # 独立站 / 组件预览
npm run check      # svelte-check
npm run check:docs       # 检查中英文文档的页面、锚点、代码块和站内链接是否一致
npm run check:snippets   # 对文档中的 ts / svelte 代码块做类型检查
npm run build      # 构建独立站（含 /docs 技术文档）并打包组件
npm run prepack    # svelte-package + AI.md + publint -> dist/
npm run ai:build   # 重新生成 AI.md（改了 API、ai/ 或版本号之后）
npm run check:ai   # 检查 AI.md 是否最新
npm pack           # -> umn-campus-map-<version>.tgz
npm run data:buildings   # 从 UMN 建筑图层重新抓取建筑基础信息
npm run data:routing:fetch      # 抓取路线数据所需的官方 ArcGIS 图层 -> data/sources/arcgis/
npm run data:routing:osm        # 抓取 OpenStreetMap 室外道路和入口 -> data/sources/osm/
npm run data:routing:build      # 生成 src/lib/data/routing/
npm run data:routing:validate   # 校验路线数据（需要 Node 22.18+ / 23.6+）
npm test                        # 路线规划测试（node:test，直接运行 TypeScript 源码，需要 Node 22.18+ / 23.6+）
node examples/hybrid-routing/plan-route.mjs   # 混合路线示例（先 npm run build）
```

## 发布

1. 修改 `package.json` 中的 `version`。
2. 运行 `npm pack` 并检查文件列表。
3. 创建 GitHub Release `v<version>`，上传 `umn-campus-map-<version>.tgz` 作为附件。

## 许可证

代码采用 [MIT](LICENSE) 许可。附带的地图数据说明见 [DATA_SOURCES.md](DATA_SOURCES.md)。
