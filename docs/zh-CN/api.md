---
title: API 参考
description: 地图库全部公开导出：用途、导入、参数、返回值、示例、失败情况、调用时机、是否封装和错误。
sources:
  - src/lib/routing.ts
  - src/lib/routing-core.ts
  - src/lib/index.ts
  - src/lib/building-info.ts
  - src/lib/gopher-way-data.ts
---

# API 参考

本页列出 `umn-campus-map@0.15.1` 的全部公开运行时导出（类型导出见各主题页）。路线 API 另有一个不含自带数据的入口，见[两个入口](#entries)。每个 API 都有九项：用途、导入、参数、返回值、最小示例、可能失败的情况、什么时候调用、是否建议封装、错误或警告。

## 索引 {#index}

- **数据加载**: [`bundledRouteDataSources`](#bundled-route-data-sources), [`loadRouteData`](#load-route-data), [`loadRouteGraph`](#load-route-graph), [`parseRouteData`](#parse-route-data), [`parseOutdoorNetwork`](#parse-outdoor-network), [`decodePolyline`](#decode-polyline), [`validateRouteData`](#validate-route-data), [`TWIN_CITIES_BOUNDS`](#twin-cities-bounds), [`DATA_FORMAT_VERSION`](#data-format-version), [`networkNameOf`](#network-name-of)
- **路线图**: [`buildRouteGraph`](#build-route-graph), [`checkEdge`](#check-edge), [`isOutdoorEdge`](#is-outdoor-edge), [`neighbors`](#neighbors), [`nearestNode`](#nearest-node), [`reachableFrom`](#reachable-from)
- **路线规划**: [`planHybridRoute`](#plan-hybrid-route), [`planGopherWayRoute`](#plan-gopher-way-route), [`planRoute`](#plan-route), [`findNearbyGopherWayAccessPoints`](#find-nearby-gopher-way-access-points), [`resolvePreferences`](#resolve-preferences), [`DEFAULT_HYBRID_ROUTE_PREFERENCES`](#default-hybrid-route-preferences), [`createFallbackRoutePlanner`](#create-fallback-route-planner), [`getRouteInstructions`](#get-route-instructions), [`getRouteDirections`](#get-route-directions), [`formatRouteDirection`](#format-route-text), [`validatePlannedRoute`](#validate-planned-route), [`combineRouteLegs`](#combine-route-legs)
- **端点**: [`resolveRouteEndpoint`](#resolve-route-endpoint), [`EndpointError`](#endpoint-error)
- **室外路线 Provider**: [`createLocalOutdoorRoutingProvider`](#create-local-outdoor-routing-provider), [`createRemoteOutdoorRoutingProvider`](#create-remote-outdoor-routing-provider), [`createFallbackOutdoorRoutingProvider`](#create-fallback-outdoor-routing-provider), [`checkProviderLeg`](#check-provider-leg)
- **建筑搜索**: [`createLocalBuildingSearchProvider`](#create-local-building-search-provider), [`createRemoteBuildingSearchProvider`](#create-remote-building-search-provider), [`createFallbackBuildingSearchProvider`](#create-fallback-building-search-provider), [`searchResultToEndpoint`](#search-result-to-endpoint)
- **位置匹配**: [`matchPositionToRoute`](#match-position-to-route), [`findNearestRouteNode`](#find-nearest-route-node), [`createLocalMapMatcherProvider`](#create-local-map-matcher-provider)
- **路线状态**: [`getRouteStatus`](#get-route-status), [`getRouteStatusFreshness`](#get-route-status-freshness), [`applyRouteStatuses`](#apply-route-statuses), [`createLocalRouteStatusProvider`](#create-local-route-status-provider), [`createRemoteRouteStatusProvider`](#create-remote-route-status-provider), [`createFallbackRouteStatusProvider`](#create-fallback-route-status-provider)
- **地图组件和显示数据**: [`CampusMap`](#campus-map), [`ROUTE_MODE_COLORS`](#route-mode-colors), [`CAMPUS_MAP_LABELS_ZH_CN`](#labels), [`directionText`](#label-text), [`resolveTheme`](#theme), [`floorLabel`](#floor-label), [`bundledGopherWaySources`](#bundled-gopher-way-sources), [`getBuildingInfo`](#building-info)

## 两个入口 {#entries}

路线 API 有两个入口，导出的名字相同：

| 入口 | 自带的 UMN 数据 | 适合 |
|---|---|---|
| `umn-campus-map/routing` | 有：不传数据时加载打包的 9 个文件 | 直接使用 UMN 校园数据的网站 |
| `umn-campus-map/routing/core` | 没有：不导出 `bundledRouteDataSources`，也不引用任何数据文件 | 使用者有自己的数据集，或者不想把 UMN 数据打进网站 |

只要从 `umn-campus-map/routing` 导入任何东西（哪怕只是 `DATA_FORMAT_VERSION`），Vite 等打包工具就会把这 9 个文件（约 7 MB）复制进构建产物，和代码用没用到无关。`umn-campus-map/routing/core` 的依赖链里没有这些文件。

在 `umn-campus-map/routing/core` 里，原来会退回到自带数据的参数改为必填：

| API | `routing/core` 里必填 | 缺少时 |
|---|---|---|
| `planHybridRoute` | `input.graph`（没有 `loadOptions`） | 拒绝，`TypeError` |
| `createFallbackRoutePlanner` | `options.graph` 或 `options.loadGraph`（`() => Promise<RouteGraph>`，第一次规划时调用一次；没有 `loadOptions`） | 立即抛出 `TypeError` |
| `loadRouteData` / `loadRouteGraph` | `options.sources` | 拒绝，`TypeError` |

其他导出在两个入口里是同一个函数，行为相同。

```ts
import { loadRouteGraph, planHybridRoute, type RouteDataSources } from 'umn-campus-map/routing/core';

declare const sources: RouteDataSources;
const graph = await loadRouteGraph({ sources });
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
console.log(route.status);
```

## 数据加载 {#data}

### bundledRouteDataSources {#bundled-route-data-sources}

| | |
|---|---|
| 用途 | 打包的 9 个路线数据文件的 URL（`new URL(…, import.meta.url)`） |
| 导入 | `import { bundledRouteDataSources } from 'umn-campus-map/routing';` |
| 签名 | `const bundledRouteDataSources: RouteDataSources` |
| 参数 | 无（常量） |
| 返回值 | `RouteDataSources` |
| 失败情况 | 不会失败；打包工具不支持 `import.meta.url` 资源时 URL 不可用 |
| 什么时候调用 | 需要基于它构造自定义数据源（例如去掉 `outdoorNetwork`）时 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { bundledRouteDataSources } from 'umn-campus-map/routing';

console.log(Object.keys(bundledRouteDataSources).length); // 9
```

### loadRouteData {#load-route-data}

| | |
|---|---|
| 用途 | 并行下载并解析数据文件，不建图 |
| 导入 | `import { loadRouteData } from 'umn-campus-map/routing';` |
| 签名 | `loadRouteData(options?: LoadRouteDataOptions): Promise<RouteData>` |
| 参数 | `options.sources?`（`routing/core` 里必填）、`options.fetch?`、`options.signal?` |
| 返回值 | `Promise<RouteData>` |
| 失败情况 | 任一文件网络错误、非 2xx 或 JSON 错误时拒绝；中止时 `AbortError` |
| 什么时候调用 | 只需要原始数据（校验、统计）时 |
| 是否封装 | 一般不需要 |
| 错误 / 警告 | `Routing data request for <url> failed with status <n>` |

```ts
import { loadRouteData, validateRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
console.log(validateRouteData(data).ok); // true
```

### loadRouteGraph {#load-route-graph}

| | |
|---|---|
| 用途 | `loadRouteData` + `buildRouteGraph`：得到可规划的路线图 |
| 导入 | `import { loadRouteGraph } from 'umn-campus-map/routing';` |
| 签名 | `loadRouteGraph(options?: LoadRouteDataOptions): Promise<RouteGraph>` |
| 参数 | 同 `loadRouteData` |
| 返回值 | `Promise<RouteGraph>` |
| 失败情况 | 同 `loadRouteData` |
| 什么时候调用 | 用户第一次打开路线功能时，**每个页面会话一次** |
| 是否封装 | **是**：缓存 Promise，失败时清除缓存（见数据加载页） |
| 错误 / 警告 | 同 `loadRouteData` |

```ts
import { loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
console.log(graph.nodes.length, graph.edges.length); // 30758 45265
```

### parseRouteData {#parse-route-data}

| | |
|---|---|
| 用途 | 把已经读到的 JSON 转成 `RouteData`（解码室外路网等） |
| 导入 | `import { parseRouteData } from 'umn-campus-map/routing';` |
| 签名 | `parseRouteData(raw: RawRouteData): RouteData` |
| 参数 | `raw`：键名同 `RouteDataSources`，值为 JSON |
| 返回值 | `RouteData` |
| 失败情况 | 结构严重错误时抛出 `TypeError` 等 |
| 什么时候调用 | 数据来自 IndexedDB / 自己的缓存时 |
| 是否封装 | 否 |
| 错误 / 警告 | 无专门错误 |

```ts
import { buildRouteGraph, parseRouteData, type RawRouteData } from 'umn-campus-map/routing';

declare const raw: RawRouteData; // the 9 files as parsed JSON
const graph = buildRouteGraph(parseRouteData(raw));
console.log(graph.manifest.version);
```

### parseOutdoorNetwork {#parse-outdoor-network}

| | |
|---|---|
| 用途 | 只解析 `outdoor-network.json` |
| 导入 | `import { parseOutdoorNetwork } from 'umn-campus-map/routing';` |
| 签名 | `parseOutdoorNetwork(value: unknown): { nodes: RouteNode[]; edges: RouteEdge[] }` |
| 参数 | `value`：该文件的 JSON |
| 返回值 | `{ nodes, edges }`（`osm:*` 节点和 `edge:osm:*` 边） |
| 失败情况 | 格式不符时抛错 |
| 什么时候调用 | 单独分析室外路网时；`parseRouteData` 已调用它 |
| 是否封装 | 否 |
| 错误 / 警告 | 格式错误 |

```ts
import { parseOutdoorNetwork } from 'umn-campus-map/routing';

declare const json: unknown; // outdoor-network.json
const { nodes, edges } = parseOutdoorNetwork(json);
console.log(nodes.length, edges.length);
```

### decodePolyline {#decode-polyline}

| | |
|---|---|
| 用途 | 解码 Google polyline 格式（默认精度 6） |
| 导入 | `import { decodePolyline } from 'umn-campus-map/routing';` |
| 签名 | `decodePolyline(encoded: string, precision?: number): Position[]` |
| 参数 | `encoded`、`precision = 6` |
| 返回值 | `[lng, lat][]` |
| 失败情况 | 输入非法时结果无意义（不校验） |
| 什么时候调用 | 自己读取 `outdoor-network.json` 的 `polyline6` 时 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { decodePolyline } from 'umn-campus-map/routing';

console.log(decodePolyline('_p~iF~ps|U_ulLnnqC', 5)); // [[-120.2, 38.5], [-120.95, 40.7]]
```

### validateRouteData {#validate-route-data}

| | |
|---|---|
| 用途 | 完整性检查：格式版本、ID 唯一、引用存在、楼层转换、来源、时间格式、坐标范围等，规则见[数据格式规范](data-spec#rules) |
| 导入 | `import { validateRouteData } from 'umn-campus-map/routing';` |
| 签名 | `validateRouteData(data: RouteData, options?: ValidateOptions): ValidationReport` |
| 参数 | `data`、`options.knownSegmentIds?`、`options.bounds?`（坐标范围，默认 `TWIN_CITIES_BOUNDS`）、`options.maxSchematicLinkMeters?`（默认 40）、`options.maxSyntheticLinkMeters?`（默认 200） |
| 返回值 | `ValidationReport`：`ok`、`errors`、`warnings`、`checked` |
| 失败情况 | 不抛错，问题在 `errors` 中 |
| 什么时候调用 | CI、自托管数据上传前 |
| 是否封装 | 否 |
| 错误 / 警告 | 0.15.1：8 个 `needs-manual-review` 警告；没传 `bounds` 时，越界的 `coordinates` 错误信息末尾提示可以传 `bounds` |

```ts
import { loadRouteData, validateRouteData } from 'umn-campus-map/routing';

const report = validateRouteData(await loadRouteData());
console.log(report.ok, report.errors.length, report.warnings.length); // true 0 8
```

### TWIN_CITIES_BOUNDS {#twin-cities-bounds}

| | |
|---|---|
| 用途 | 数据覆盖范围（校验坐标用） |
| 导入 | `import { TWIN_CITIES_BOUNDS } from 'umn-campus-map/routing';` |
| 签名 | `const TWIN_CITIES_BOUNDS: { south: 44.95; west: -93.27; north: 45.0; east: -93.15 }` |
| 参数 | 无（常量） |
| 返回值 | `{ south, west, north, east }` |
| 失败情况 | — |
| 什么时候调用 | 判断设备位置是否在校园附近；也是 `validateRouteData` 默认的坐标范围 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { TWIN_CITIES_BOUNDS as b } from 'umn-campus-map/routing';

const inside = (lat: number, lng: number) => lat >= b.south && lat <= b.north && lng >= b.west && lng <= b.east;
console.log(inside(44.9745, -93.2327)); // true
```

### DATA_FORMAT_VERSION {#data-format-version}

| | |
|---|---|
| 用途 | 本库写出的数据格式版本，见[数据格式规范](data-spec#version)；读取时也接受 1.x |
| 导入 | `import { DATA_FORMAT_VERSION } from 'umn-campus-map/routing';` |
| 签名 | `const DATA_FORMAT_VERSION: string`（`'2.0.0'`） |
| 参数 | 无（常量） |
| 返回值 | `string` |
| 失败情况 | — |
| 什么时候调用 | 生成数据时写进 `manifest.version`；读取别人的数据前比较主版本 |
| 是否封装 | 否 |
| 错误 / 警告 | 主版本不是 1 或 2 时 `validateRouteData` 报 `format-version` 错误，2.x 的次版本更新时警告 |

```ts
import { DATA_FORMAT_VERSION, loadRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
console.log(DATA_FORMAT_VERSION, data.manifest.version); // 2.0.0 2.0.0
```

### networkNameOf / convertRouteDataFiles / DEFAULT_NETWORK_NAME {#network-name-of}

| | |
|---|---|
| 用途 | 数据集里通道网络的名称；在格式 2.x 的名称和库内部的名称之间换算，见[从 1.x 迁移](data-spec#migrate) |
| 导入 | `import { convertRouteDataFiles, DEFAULT_NETWORK_NAME, networkNameOf } from 'umn-campus-map/routing';` |
| 签名 | `networkNameOf(data: { manifest?: unknown } \| null \| undefined): string; convertRouteDataFiles<T extends RawRouteData>(raw: T, direction: 'read' \| 'write'): T; const DEFAULT_NETWORK_NAME: string`（`'Gopher Way'`） |
| 参数 | `data`：`RouteData`、`RouteGraph` 或原始文件；`raw`：全部路线文件；`direction`：`'read'` 把 2.x 名称换成库内部名称，`'write'` 反过来 |
| 返回值 | `networkNameOf`：`manifest.network.name`，没有时是 `DEFAULT_NETWORK_NAME`；`convertRouteDataFiles`：换算后的副本，不改动传入的对象 |
| 失败情况 | 不抛错；不认识的字段原样保留 |
| 什么时候调用 | 自己显示路线说明时取网络名称；生成数据的脚本写文件前用 `'write'`。`parseRouteData` 读 2.x 数据时已经自动用 `'read'` |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { convertRouteDataFiles, loadRouteData, networkNameOf, type RawRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
console.log(networkNameOf(data)); // Gopher Way

// Rename 1.x files (in-memory names) to the 2.x names before writing them.
declare const legacy: RawRouteData;
const files = convertRouteDataFiles(legacy, 'write');
console.log(files.manifest === legacy.manifest);
```

## 路线图 {#graph}

### buildRouteGraph {#build-route-graph}

| | |
|---|---|
| 用途 | 为 `RouteData` 建索引和邻接表 |
| 导入 | `import { buildRouteGraph } from 'umn-campus-map/routing';` |
| 签名 | `buildRouteGraph(data: RouteData): RouteGraph` |
| 参数 | `data` |
| 返回值 | `RouteGraph` |
| 失败情况 | 不抛错；悬空引用的边被忽略 |
| 什么时候调用 | 修改了边或节点之后 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { buildRouteGraph, loadRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
const graph = buildRouteGraph({ ...data, edges: data.edges.filter((e) => e.mode !== 'elevator') });
console.log(graph.adjacency.size);
```

### checkEdge {#check-edge}

| | |
|---|---|
| 用途 | 一条边在某组偏好下是否可用、原因 |
| 导入 | `import { checkEdge } from 'umn-campus-map/routing';` |
| 签名 | `checkEdge(edge: RouteEdge, preferences?: RoutePreferences): EdgeCheck` |
| 参数 | `edge`、`preferences`（底层 `RoutePreferences`） |
| 返回值 | `{ usable, reasons }` |
| 失败情况 | 不抛错 |
| 什么时候调用 | 解释某段为什么被避开、调试 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { checkEdge, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const edge = graph.edges[0];
console.log(checkEdge(edge, { accessibleOnly: true, allowUnknownAccessibility: false }));
```

### isOutdoorEdge {#is-outdoor-edge}

| | |
|---|---|
| 用途 | `mode` 为 `outdoor` 或 `outdoor-connection` |
| 导入 | `import { isOutdoorEdge } from 'umn-campus-map/routing';` |
| 签名 | `isOutdoorEdge(edge: RouteEdge): boolean` |
| 参数 | `edge` |
| 返回值 | `boolean` |
| 失败情况 | — |
| 什么时候调用 | 统计、分类 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { isOutdoorEdge, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(graph.edges.filter(isOutdoorEdge).length);
```

### neighbors {#neighbors}

| | |
|---|---|
| 用途 | 某节点在偏好下可走的出边 |
| 导入 | `import { neighbors } from 'umn-campus-map/routing';` |
| 签名 | `neighbors(graph: RouteGraph, nodeId: string, preferences?: RoutePreferences): RouteStep[]` |
| 参数 | `graph`、`nodeId`、`preferences?` |
| 返回值 | `RouteStep[]` |
| 失败情况 | 节点不存在时 `[]` |
| 什么时候调用 | 自定义搜索、调试 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { neighbors, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(neighbors(graph, 'entrance:official:288').map((s) => s.to));
```

### nearestNode {#nearest-node}

| | |
|---|---|
| 用途 | 最近节点（可过滤） |
| 导入 | `import { nearestNode } from 'umn-campus-map/routing';` |
| 签名 | `nearestNode(graph, lat, lng, filter?): { node: RouteNode; distanceMeters: number } \| null` |
| 参数 | `graph`、`lat`、`lng`、`filter?`（默认：有边的节点） |
| 返回值 | `{ node, distanceMeters } \| null` |
| 失败情况 | 没有符合条件的节点时 `null`；**无距离上限** |
| 什么时候调用 | 地图点选位置、找最近入口 |
| 是否封装 | 建议加距离上限 |
| 错误 / 警告 | 无 |

```ts
import { nearestNode, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const hit = nearestNode(graph, 44.9745, -93.2327, (n) => n.type === 'entrance');
console.log(hit?.node.id, hit?.distanceMeters);
```

### reachableFrom {#reachable-from}

| | |
|---|---|
| 用途 | 从某节点出发可达的所有节点（广度优先） |
| 导入 | `import { reachableFrom } from 'umn-campus-map/routing';` |
| 签名 | `reachableFrom(graph: RouteGraph, start: string, preferences?: RoutePreferences): Set<string>` |
| 参数 | `graph`、`start`、`preferences?` |
| 返回值 | `Set<string>`（含 `start`） |
| 失败情况 | 不抛错 |
| 什么时候调用 | 可达性分析、数据检查 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { reachableFrom, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(reachableFrom(graph, 'entrance:official:288', { accessibleOnly: true }).size);
```

## 路线规划 {#planning}

### planHybridRoute {#plan-hybrid-route}

| | |
|---|---|
| 用途 | Gopher Way 优先的四阶段规划 |
| 导入 | `import { planHybridRoute } from 'umn-campus-map/routing';` |
| 签名 | `planHybridRoute(input: PlanHybridRouteInput): Promise<PlannedRoute>` |
| 参数 | `graph`（`routing/core` 里必填）、`origin`、`destination`、`waypoints?`、`preferences?`、`allowOutdoorConnector?`、`allowFullExternalFallback?`、`providers?`、`maxCandidateAccessPoints?`、`maxCandidatePairs?`、`buildingName?`、`loadOptions?`（`routing/core` 里没有）、`maxSnapMeters?` |
| 返回值 | `Promise<PlannedRoute>` |
| 失败情况 | 不抛路线错误：`status` 为 `invalid-input` / `no-route` / `provider-error`；不传 `graph` 且加载失败时拒绝；`routing/core` 里不传 `graph` 时以 `TypeError` 拒绝 |
| 什么时候调用 | 每次用户请求路线 |
| 是否封装 | **是**（统一错误分类、校验结果） |
| 错误 / 警告 | `error.code`：`EndpointError` 代码、`no-route`、`provider-error`；警告见路线结果页 |

```ts
import { planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' }, allowFullExternalFallback: false });
console.log(route.status, route.routeStrategy); // success gopher-way-with-outdoor-connector
```

### planGopherWayRoute {#plan-gopher-way-route}

| | |
|---|---|
| 用途 | 只做阶段 1（纯 Gopher Way），同步 |
| 导入 | `import { planGopherWayRoute } from 'umn-campus-map/routing';` |
| 签名 | `planGopherWayRoute(graph, origin, destination, preferences?, options?): PlannedRoute` |
| 参数 | `graph`、`origin`、`destination`、`preferences?`、`options.buildingName?` |
| 返回值 | `PlannedRoute` |
| 失败情况 | `invalid-input`（消息无 `origin: ` 前缀）或 `no-route` |
| 什么时候调用 | “只走室内能不能到” |
| 是否封装 | 可选 |
| 错误 / 警告 | 同上 |

```ts
import { planGopherWayRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const route = planGopherWayRoute(graph, { buildingId: '01-165' }, { buildingId: '01-152' });
console.log(route.routeStrategy, Math.round(route.distanceMeters)); // gopher-way-only 434
```

### planRoute {#plan-route}

| | |
|---|---|
| 用途 | 早期的单次最短路径规划（无 Gopher Way 优先、无室外上限） |
| 导入 | `import { planRoute } from 'umn-campus-map/routing';` |
| 签名 | `planRoute(graph, origin: RouteEndpoint, destination: RouteEndpoint, preferences?: PlanRouteOptions): RouteResult` |
| 参数 | `graph`、`origin`、`destination`、`PlanRouteOptions` |
| 返回值 | `RouteFound \| RouteNotFound` |
| 失败情况 | `reason`：`origin-not-found` / `destination-not-found` / `no-path`，带 `relaxations` |
| 什么时候调用 | 分析、调试；**不用于页面路线** |
| 是否封装 | 否 |
| 错误 / 警告 | 同上 |

```ts
import { planRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const result = planRoute(graph, { buildingId: '01-165' }, { buildingId: '01-152' });
console.log(result.found ? result.totalLengthMeters : result.reason);
```

### findNearbyGopherWayAccessPoints {#find-nearby-gopher-way-access-points}

| | |
|---|---|
| 用途 | 端点附近可用的 Gopher Way 入口，按沿道路步行距离排序 |
| 导入 | `import { findNearbyGopherWayAccessPoints } from 'umn-campus-map/routing';` |
| 签名 | `findNearbyGopherWayAccessPoints(graph, endpoint, options?): GopherWayAccessCandidate[]` |
| 参数 | `graph`、`endpoint`、`options.limit?`、`options.maxDistanceMeters?`（默认 350）、`options.preferences?` |
| 返回值 | `GopherWayAccessCandidate[]` |
| 失败情况 | 端点无效时**抛出** `EndpointError` |
| 什么时候调用 | 解释“最近的 Gopher Way 入口” |
| 是否封装 | 用 try/catch |
| 错误 / 警告 | `EndpointError` |

```ts
import { findNearbyGopherWayAccessPoints, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const nearby = findNearbyGopherWayAccessPoints(graph, { buildingId: '01-050' }, { limit: 3 });
console.log(nearby[0]?.buildingName, nearby[0]?.walkingDistanceMeters); // University Avenue Ramp 170.5
```

### resolvePreferences {#resolve-preferences}

| | |
|---|---|
| 用途 | 默认值 + 请求偏好 + 简写字段，得到完整偏好 |
| 导入 | `import { resolvePreferences } from 'umn-campus-map/routing';` |
| 签名 | `resolvePreferences(request: HybridRouteRequest): HybridRoutePreferences` |
| 参数 | `request` |
| 返回值 | `HybridRoutePreferences` |
| 失败情况 | 不抛错 |
| 什么时候调用 | 显示实际使用的偏好；校验时取 `maxOutdoorDistanceMeters` |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { resolvePreferences } from 'umn-campus-map/routing';

const p = resolvePreferences({ origin: '', destination: '', preferences: { preferShortestDistance: true } });
console.log(p.preferShortestTime); // false
```

### DEFAULT_HYBRID_ROUTE_PREFERENCES {#default-hybrid-route-preferences}

| | |
|---|---|
| 用途 | 默认偏好（冻结对象） |
| 导入 | `import { DEFAULT_HYBRID_ROUTE_PREFERENCES } from 'umn-campus-map/routing';` |
| 签名 | `const DEFAULT_HYBRID_ROUTE_PREFERENCES: Readonly<HybridRoutePreferences>` |
| 参数 | 无（常量） |
| 返回值 | `Readonly<HybridRoutePreferences>` |
| 失败情况 | 修改会在严格模式下抛错 |
| 什么时候调用 | 初始化偏好表单、“恢复默认” |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { DEFAULT_HYBRID_ROUTE_PREFERENCES } from 'umn-campus-map/routing';

console.log(DEFAULT_HYBRID_ROUTE_PREFERENCES.maxOutdoorDistanceMeters); // 350
```

### createFallbackRoutePlanner {#create-fallback-route-planner}

| | |
|---|---|
| 用途 | 固定 `graph` / `providers` / 默认偏好的规划器 |
| 导入 | `import { createFallbackRoutePlanner } from 'umn-campus-map/routing';` |
| 签名 | `createFallbackRoutePlanner(options?: FallbackRoutePlannerOptions): { graph(): Promise<RouteGraph>; plan(request): Promise<PlannedRoute> }` |
| 参数 | `graph?`、`loadOptions?`、`providers?`、`preferences?`、`buildingName?`；`routing/core` 里必须传 `graph` 或 `loadGraph`，没有 `loadOptions` |
| 返回值 | `{ graph, plan }` |
| 失败情况 | 同 `planHybridRoute`；图加载失败时 Promise 被缓存，之后的调用都会失败 |
| 什么时候调用 | 服务端或一个全局 store |
| 是否封装 | 可替代自己的封装 |
| 错误 / 警告 | 同 `planHybridRoute` |

```ts
import { createFallbackRoutePlanner } from 'umn-campus-map/routing';

const planner = createFallbackRoutePlanner({ preferences: { requireAccessible: true } });
const route = await planner.plan({ origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
console.log(route.status);
```

### getRouteInstructions {#get-route-instructions}

| | |
|---|---|
| 用途 | 所有路线段的英文说明 |
| 导入 | `import { getRouteInstructions } from 'umn-campus-map/routing';` |
| 签名 | `getRouteInstructions(route: PlannedRoute, networkName?: string): string[]` |
| 参数 | `route`；`networkName`：`full-external-fallback` 第一行里的网络名称，默认 `'Gopher Way'`，可以传 `networkNameOf(graph)` |
| 返回值 | `string[]`；失败时 `[error.message]` |
| 失败情况 | 不抛错 |
| 什么时候调用 | 英文界面、日志 |
| 是否封装 | 其他语言用 [getRouteDirections](#get-route-directions) |
| 错误 / 警告 | 无 |

```ts
import { getRouteInstructions, type PlannedRoute } from 'umn-campus-map/routing';

declare const route: PlannedRoute;
for (const line of getRouteInstructions(route)) console.log(line);
```

### getRouteDirections {#get-route-directions}

| | |
|---|---|
| 用途 | 所有路线段的步骤数据（`RouteDirection`），顺序和 `getRouteInstructions` 相同，用来生成任何语言的文字 |
| 导入 | `import { getRouteDirections } from 'umn-campus-map/routing';` |
| 签名 | `getRouteDirections(route: PlannedRoute, networkName?: string): RouteDirection[]` |
| 参数 | 同 `getRouteInstructions` |
| 返回值 | `RouteDirection[]`；`full-external-fallback` 路线第一项是 `not-using-network`；失败时为 `[]`（看 `reasonDetails` 和 `error.params`） |
| 失败情况 | 不抛错；没有 `directions` 的段（自己写的 Provider 做的）按 `instructions` 给出 `provider-text` |
| 什么时候调用 | 非英文界面 |
| 是否封装 | 按 `kind` 写自己的文字，或用 `CampusMapLabels.directions`（见 [directionText](#label-text)） |
| 错误 / 警告 | 无 |

```ts
import { formatRouteDirection, getRouteDirections, type PlannedRoute } from 'umn-campus-map/routing';

declare const route: PlannedRoute;
for (const step of getRouteDirections(route)) {
	if (step.kind === 'take-elevator') console.log('elevator', step.buildingName, step.fromFloor, step.toFloor);
	else console.log(formatRouteDirection(step));
}
```

### formatRouteDirection / formatRouteWarning / formatRouteFailureReason / formatRouteError {#format-route-text}

| | |
|---|---|
| 用途 | 从数据生成英文文字。规划器自己的 `instructions`、`message`、`reasons`、`error.message` 就是用它们生成的 |
| 导入 | `import { formatRouteDirection, formatRouteWarning, formatRouteFailureReason, formatRouteError } from 'umn-campus-map/routing';` |
| 签名 | `formatRouteDirection(d: RouteDirection): string`；`formatRouteWarning(w: Pick<RouteWarning, 'code' \| 'params' \| 'providerId'>): string`；`formatRouteFailureReason(r: RouteFailureReason): string`；`formatRouteError(code: RouteErrorCode \| string, params?: RouteErrorParams): string` |
| 参数 | 见 [路线结果](route-results#directions) |
| 返回值 | 英文文字；`formatRouteError` 在 `params.endpoint` 存在时以 `origin: ` 等开头 |
| 失败情况 | 不抛错；未知的警告代码或错误代码返回代码本身（错误有 `params.detail` 时返回它） |
| 什么时候调用 | 英文界面；其他语言缺某种文字时作为后备 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { formatRouteDirection, formatRouteError, formatRouteWarning } from 'umn-campus-map/routing';

console.log(formatRouteDirection({ kind: 'take-elevator', buildingName: 'Keller Hall', fromFloor: '04', toFloor: '02' }));
// Take the elevator in Keller Hall from floor 04 to floor 02.
console.log(formatRouteWarning({ code: 'snap-distance', params: { endpoint: 'origin', distanceMeters: 20.9 } }));
// The origin point is 21 m from the nearest outdoor way or entrance; that part is not routed.
console.log(formatRouteError('unknown-building', { endpoint: 'origin', buildingId: '99-999' }));
// origin: No building 99-999 in the routing data.
```

### validatePlannedRoute {#validate-planned-route}

| | |
|---|---|
| 用途 | 检查路线结果与图一致、没有伪造的室外直线等 |
| 导入 | `import { validatePlannedRoute } from 'umn-campus-map/routing';` |
| 签名 | `validatePlannedRoute(graph, route, options?: { maxOutdoorDistanceMeters?: number }): ValidationReport` |
| 参数 | `graph`、`route`、`maxOutdoorDistanceMeters?` |
| 返回值 | `ValidationReport`（`warnings` 总为空） |
| 失败情况 | 不抛错 |
| 什么时候调用 | 开发环境、测试；可选地在生产中记录 |
| 是否封装 | 建议放在规划封装里 |
| 错误 / 警告 | `check`：`edge-references`、`legs`、`status`、`accessibility`、`outdoor`、`strategy`、`node-references` |

```ts
import { validatePlannedRoute, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
declare const route: PlannedRoute;
console.log(validatePlannedRoute(graph, route, { maxOutdoorDistanceMeters: 350 }).ok);
```

### combineRouteLegs {#combine-route-legs}

| | |
|---|---|
| 用途 | 把路线段合成一条 `PlannedRoute`（几何、汇总、转换、警告） |
| 导入 | `import { combineRouteLegs } from 'umn-campus-map/routing';` |
| 签名 | `combineRouteLegs(legs: PlannedRouteLeg[], options: CombineOptions): PlannedRoute` |
| 参数 | `legs`、`origin`、`destination`、`routeStrategy?`、`warnings?`、`stages?`、`graph?` |
| 返回值 | `PlannedRoute`（`status: success`） |
| 失败情况 | 不校验段之间是否相连 |
| 什么时候调用 | 很少；自己拼接多段路线时 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { combineRouteLegs, type PlannedRoute } from 'umn-campus-map/routing';

declare const a: PlannedRoute;
declare const b: PlannedRoute;
const joined = combineRouteLegs([...a.legs, ...b.legs], { origin: a.origin, destination: b.destination });
console.log(joined.distanceMeters);
```

## 端点 {#endpoints}

### resolveRouteEndpoint {#resolve-route-endpoint}

| | |
|---|---|
| 用途 | 把端点解析为图节点 |
| 导入 | `import { resolveRouteEndpoint } from 'umn-campus-map/routing';` |
| 签名 | `resolveRouteEndpoint(graph, endpoint: HybridRouteEndpoint \| string, options?: ResolveOptions): ResolvedRouteEndpoint` |
| 参数 | `graph`、`endpoint`、`options.maxSnapMeters?`（75） |
| 返回值 | `ResolvedRouteEndpoint` |
| 失败情况 | **抛出** `EndpointError` |
| 什么时候调用 | 规划前预检查 |
| 是否封装 | **是**（转成不抛错的结果） |
| 错误 / 警告 | 8 种 `EndpointError.code` |

```ts
import { resolveRouteEndpoint, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(resolveRouteEndpoint(graph, { buildingId: '01-050' }).nodeIds.length); // 4
```

### EndpointError {#endpoint-error}

| | |
|---|---|
| 用途 | 端点无法解析时的错误 |
| 导入 | `import { EndpointError } from 'umn-campus-map/routing';` |
| 签名 | `class EndpointError extends Error { readonly code: EndpointErrorCode; readonly params: RouteErrorParams }` |
| 参数 | — |
| 返回值 | — |
| 失败情况 | `name` 为 `'Error'`；`params` 是消息里的值（建筑、楼层、坐标等），用来生成其他语言的文字，见 [formatRouteError](#format-route-text) |
| 什么时候调用 | `catch` 中用 `instanceof` 判断 |
| 是否封装 | — |
| 错误 / 警告 | `unknown-node`、`unknown-access-point`、`access-point-not-in-graph`、`unknown-building`、`floor-not-in-network`、`building-has-no-entrance`、`point-off-network`、`empty-endpoint` |

```ts
import { EndpointError, resolveRouteEndpoint, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
try {
	resolveRouteEndpoint(graph, { buildingId: 'nope' });
} catch (error) {
	if (error instanceof EndpointError) console.log(error.code); // unknown-building
}
```

## 室外路线 Provider {#outdoor}

### createLocalOutdoorRoutingProvider {#create-local-outdoor-routing-provider}

| | |
|---|---|
| 用途 | 打包 OSM 步行路网上的室外路线 |
| 导入 | `import { createLocalOutdoorRoutingProvider } from 'umn-campus-map/routing';` |
| 签名 | `createLocalOutdoorRoutingProvider(graph, options?: { maxSnapMeters?: number; preferences?: Partial<HybridRoutePreferences> }): OutdoorRoutingProvider` |
| 参数 | `graph`、`maxSnapMeters?`（60）、`preferences?` |
| 返回值 | `OutdoorRoutingProvider`（`id: local-osm`） |
| 失败情况 | `plan` 拒绝：非 walking、60 m 内无道路、路网不连通 |
| 什么时候调用 | 自己组合 fallback 链；阶段 4 已自动包含 |
| 是否封装 | 否 |
| 错误 / 警告 | `local-osm: …`；`snap-distance` 警告 |

```ts
import { createLocalOutdoorRoutingProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const local = createLocalOutdoorRoutingProvider(graph);
const leg = await local.plan({ origin: { lat: 44.9745, lng: -93.2327 }, destination: { lat: 44.9777, lng: -93.2346 } });
console.log(local.id, Math.round(leg.distanceMeters)); // local-osm …
```

### createRemoteOutdoorRoutingProvider {#create-remote-outdoor-routing-provider}

| | |
|---|---|
| 用途 | 任意路线服务（经你的后端转发） |
| 导入 | `import { createRemoteOutdoorRoutingProvider } from 'umn-campus-map/routing';` |
| 签名 | `createRemoteOutdoorRoutingProvider(options: RemoteProviderOptions<OutdoorRoutingRequest, RemoteOutdoorRoute>): OutdoorRoutingProvider` |
| 参数 | `providerId`、`endpoint`、`requestMapper?`、`responseMapper`、`fetcher?` |
| 返回值 | `OutdoorRoutingProvider` |
| 失败情况 | HTTP 非 2xx、映射错误、`checkProviderLeg` 拒绝 |
| 什么时候调用 | 有更好的室外路线服务时 |
| 是否封装 | 是：Key 只在后端 |
| 错误 / 警告 | `<id>: HTTP <n>`；`external-provider` 警告 |

```ts
import { createRemoteOutdoorRoutingProvider, type RemoteOutdoorRoute } from 'umn-campus-map/routing';

const remote = createRemoteOutdoorRoutingProvider({
	providerId: 'campus-routing-api',
	endpoint: '/api/walking-route',
	responseMapper: (json) => json as RemoteOutdoorRoute
});
console.log(remote.id);
```

### createFallbackOutdoorRoutingProvider {#create-fallback-outdoor-routing-provider}

| | |
|---|---|
| 用途 | 依次尝试，第一个成功的生效 |
| 导入 | `import { createFallbackOutdoorRoutingProvider } from 'umn-campus-map/routing';` |
| 签名 | `createFallbackOutdoorRoutingProvider(providers: OutdoorRoutingProvider[]): OutdoorRoutingProvider` |
| 参数 | `providers` |
| 返回值 | `OutdoorRoutingProvider`（`id` 用 `>` 连接） |
| 失败情况 | 全部失败时拒绝 |
| 什么时候调用 | 远程优先、本地兜底 |
| 是否封装 | 否 |
| 错误 / 警告 | `no outdoor routing provider answered (…)` |

```ts
import { createFallbackOutdoorRoutingProvider, createLocalOutdoorRoutingProvider, type OutdoorRoutingProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
declare const remote: OutdoorRoutingProvider;
console.log(createFallbackOutdoorRoutingProvider([remote, createLocalOutdoorRoutingProvider(graph)]).id);
```

### checkProviderLeg {#check-provider-leg}

| | |
|---|---|
| 用途 | 拒绝不可用的 Provider 结果 |
| 导入 | `import { checkProviderLeg } from 'umn-campus-map/routing';` |
| 签名 | `checkProviderLeg(leg: PlannedRouteLeg, providerId: string): void` |
| 参数 | `leg`、`providerId` |
| 返回值 | `void` |
| 失败情况 | 抛错：无几何、距离非法、外部直线 > 40 m、无 `providerId` |
| 什么时候调用 | 自己实现 Provider 时 |
| 是否封装 | 否 |
| 错误 / 警告 | 见外部 Provider 页 |

```ts
import { checkProviderLeg, type PlannedRouteLeg } from 'umn-campus-map/routing';

declare const leg: PlannedRouteLeg;
try {
	checkProviderLeg(leg, 'my-provider');
} catch (error) {
	console.log((error as Error).message);
}
```

## 建筑搜索 {#search}

### createLocalBuildingSearchProvider {#create-local-building-search-provider}

| | |
|---|---|
| 用途 | 本地精确 + 模糊建筑搜索 |
| 导入 | `import { createLocalBuildingSearchProvider } from 'umn-campus-map/routing';` |
| 签名 | `createLocalBuildingSearchProvider(index: CampusMapIndex \| null, options?: LocalBuildingSearchOptions): BuildingSearchProvider` |
| 参数 | `index`、`options.graph?`、`options.aliases?`、`options.providerId?` |
| 返回值 | `BuildingSearchProvider` |
| 失败情况 | 不拒绝；空查询返回 `[]` |
| 什么时候调用 | 搜索框 |
| 是否封装 | 建议（加 graph、别名、远程） |
| 错误 / 警告 | 无 |

```ts
import { createLocalBuildingSearchProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const search = createLocalBuildingSearchProvider(null, { graph });
console.log((await search.search({ query: 'keller' }))[0]?.buildingId); // 01-165
```

### createRemoteBuildingSearchProvider {#create-remote-building-search-provider}

| | |
|---|---|
| 用途 | 任意搜索服务 |
| 导入 | `import { createRemoteBuildingSearchProvider } from 'umn-campus-map/routing';` |
| 签名 | `createRemoteBuildingSearchProvider(options: RemoteProviderOptions<BuildingSearchRequest, BuildingSearchResult[]>): BuildingSearchProvider` |
| 参数 | RemoteProviderOptions |
| 返回值 | `BuildingSearchProvider`（结果 `matchType: external`） |
| 失败情况 | HTTP 错误、映射不是数组时拒绝 |
| 什么时候调用 | 本地搜不到时 |
| 是否封装 | 是：经后端 |
| 错误 / 警告 | `<id>: responseMapper must return an array` |

```ts
import { createRemoteBuildingSearchProvider, type BuildingSearchResult } from 'umn-campus-map/routing';

const remote = createRemoteBuildingSearchProvider({
	providerId: 'campus-search',
	endpoint: '/api/building-search',
	requestMapper: (request, endpoint) => ({ url: `${endpoint}?q=${encodeURIComponent(request.query)}` }),
	responseMapper: (json) => json as BuildingSearchResult[]
});
console.log(remote.id);
```

### createFallbackBuildingSearchProvider {#create-fallback-building-search-provider}

| | |
|---|---|
| 用途 | 返回第一个非空结果 |
| 导入 | `import { createFallbackBuildingSearchProvider } from 'umn-campus-map/routing';` |
| 签名 | `createFallbackBuildingSearchProvider(providers, onError?): BuildingSearchProvider` |
| 参数 | `providers`、`onError?(providerId, error)` |
| 返回值 | `BuildingSearchProvider` |
| 失败情况 | **不拒绝**：失败的 Provider 被跳过，全部失败返回 `[]` |
| 什么时候调用 | 本地 → 远程 |
| 是否封装 | 提供 `onError` |
| 错误 / 警告 | 无 |

```ts
import { createFallbackBuildingSearchProvider, type BuildingSearchProvider } from 'umn-campus-map/routing';

declare const local: BuildingSearchProvider;
declare const remote: BuildingSearchProvider;
const search = createFallbackBuildingSearchProvider([local, remote], (id, error) => console.warn(id, error));
console.log(search.id);
```

### searchResultToEndpoint {#search-result-to-endpoint}

| | |
|---|---|
| 用途 | 搜索结果 → 端点（不用标注点坐标） |
| 导入 | `import { searchResultToEndpoint } from 'umn-campus-map/routing';` |
| 签名 | `searchResultToEndpoint(result: BuildingSearchResult): HybridRouteEndpoint` |
| 参数 | `result` |
| 返回值 | `HybridRouteEndpoint`：`buildingId`（有 `accessPointId` 时为 `undefined`）、`accessPointId`、`nodeId`、`floor`、`label` |
| 失败情况 | 不抛错 |
| 什么时候调用 | 用户选中搜索结果时 |
| 是否封装 | 加上用户选的楼层 |
| 错误 / 警告 | 无 |

```ts
import { searchResultToEndpoint, type BuildingSearchResult } from 'umn-campus-map/routing';

declare const result: BuildingSearchResult;
console.log(searchResultToEndpoint(result)); // { buildingId: '01-165', label: 'Keller Hall' }
```

## 位置匹配 {#position}

### matchPositionToRoute {#match-position-to-route}

| | |
|---|---|
| 用途 | 位置相对路线：最近边、距离、楼层、置信度、是否重规划 |
| 导入 | `import { matchPositionToRoute } from 'umn-campus-map/routing';` |
| 签名 | `matchPositionToRoute(graph, position: DevicePosition, route: PlannedRoute, options?: { onRouteMeters?: number }): RouteMatch` |
| 参数 | `graph`、`position`、`route`、`onRouteMeters?`（25） |
| 返回值 | `RouteMatch` |
| 失败情况 | 不抛错；无几何时 `distanceToRouteMeters: Infinity` |
| 什么时候调用 | 每个节流后的定位 |
| 是否封装 | **是**（节流、持续偏离、冷却） |
| 错误 / 警告 | `notes` 中的英文说明 |

```ts
import { matchPositionToRoute, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
declare const route: PlannedRoute;
const match = matchPositionToRoute(graph, { lat: 44.9745, lng: -93.2327, accuracyMeters: 8 }, route);
console.log(match.onRoute, match.shouldReroute, match.confidence);
```

### findNearestRouteNode {#find-nearest-route-node}

| | |
|---|---|
| 用途 | 最近的有边节点（考虑楼层 / 建筑） |
| 导入 | `import { findNearestRouteNode } from 'umn-campus-map/routing';` |
| 签名 | `findNearestRouteNode(graph, position: DevicePosition, options?: { maxDistanceMeters?: number }): RouteNode \| null` |
| 参数 | `graph`、`position`、`maxDistanceMeters?`（默认无上限） |
| 返回值 | `RouteNode \| null` |
| 失败情况 | 不抛错 |
| 什么时候调用 | 没有路线时显示“你在哪附近” |
| 是否封装 | 传距离上限 |
| 错误 / 警告 | 无 |

```ts
import { findNearestRouteNode, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(findNearestRouteNode(graph, { lat: 44.9745, lng: -93.2327 }, { maxDistanceMeters: 50 })?.id); // osm:1702073762
```

### createLocalMapMatcherProvider {#create-local-map-matcher-provider}

| | |
|---|---|
| 用途 | 以 Provider 形式包装匹配 |
| 导入 | `import { createLocalMapMatcherProvider } from 'umn-campus-map/routing';` |
| 签名 | `createLocalMapMatcherProvider(graph, currentRoute: () => PlannedRoute \| null): MapMatcherProvider` |
| 参数 | `graph`、`currentRoute()` |
| 返回值 | `MapMatcherProvider`（`id: local`，有 `matchTrace`） |
| 失败情况 | 不拒绝 |
| 什么时候调用 | 需要统一 Provider 接口时 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { createLocalMapMatcherProvider, type PlannedRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
let current: PlannedRoute | null = null;
const matcher = createLocalMapMatcherProvider(graph, () => current);
console.log((await matcher.match({ lat: 44.9745, lng: -93.2327 })).notes); // ['No route to match against.']
```

## 路线状态 {#status}

### getRouteStatus {#get-route-status}

| | |
|---|---|
| 用途 | 某线段 / 连接器 / 访问点的状态 |
| 导入 | `import { getRouteStatus } from 'umn-campus-map/routing';` |
| 签名 | `getRouteStatus(graph: RouteGraph, targetId: string): RouteStatus \| undefined` |
| 参数 | `graph`、`targetId` |
| 返回值 | `RouteStatus \| undefined` |
| 失败情况 | 不抛错 |
| 什么时候调用 | 线段详情 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { getRouteStatus, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(getRouteStatus(graph, 'routes:1')?.status); // open
```

### getRouteStatusFreshness {#get-route-status-freshness}

| | |
|---|---|
| 用途 | 状态更新时间、是否过期 |
| 导入 | `import { getRouteStatusFreshness } from 'umn-campus-map/routing';` |
| 签名 | `getRouteStatusFreshness(graph: RouteGraph, now?: Date): { updatedAt: string \| null; staleAfterSeconds: number \| null; stale: boolean }` |
| 参数 | `graph`、`now?` |
| 返回值 | `{ updatedAt, staleAfterSeconds, stale }` |
| 失败情况 | 不抛错 |
| 什么时候调用 | 显示数据日期 |
| 是否封装 | 否 |
| 错误 / 警告 | `stale` 只看 manifest 获取时间 |

```ts
import { getRouteStatusFreshness, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log(getRouteStatusFreshness(graph).staleAfterSeconds); // 604800
```

### applyRouteStatuses {#apply-route-statuses}

| | |
|---|---|
| 用途 | 在新图上应用状态 |
| 导入 | `import { applyRouteStatuses } from 'umn-campus-map/routing';` |
| 签名 | `applyRouteStatuses(graph: RouteGraph, statuses: RouteStatus[]): RouteGraph` |
| 参数 | `graph`、`statuses` |
| 返回值 | 新 `RouteGraph`（空数组时返回原图） |
| 失败情况 | 不抛错；未知目标被忽略 |
| 什么时候调用 | 定时刷新时 |
| 是否封装 | 是（定时 + 基于原始图） |
| 错误 / 警告 | 无 |

```ts
import { applyRouteStatuses, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const next = applyRouteStatuses(graph, [{ targetType: 'segment', targetId: 'routes:1', status: 'closed', source: 'test', updatedAt: new Date().toISOString() }]);
console.log(next === graph); // false
```

### createLocalRouteStatusProvider {#create-local-route-status-provider}

| | |
|---|---|
| 用途 | 打包快照 |
| 导入 | `import { createLocalRouteStatusProvider } from 'umn-campus-map/routing';` |
| 签名 | `createLocalRouteStatusProvider(graph: RouteGraph): RouteStatusProvider` |
| 参数 | `graph` |
| 返回值 | `RouteStatusProvider`（`id: local-snapshot`） |
| 失败情况 | 不拒绝 |
| 什么时候调用 | fallback 链末尾 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { createLocalRouteStatusProvider, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
console.log((await createLocalRouteStatusProvider(graph).getStatuses()).length); // 1175
```

### createRemoteRouteStatusProvider {#create-remote-route-status-provider}

| | |
|---|---|
| 用途 | 远程状态源 |
| 导入 | `import { createRemoteRouteStatusProvider } from 'umn-campus-map/routing';` |
| 签名 | `createRemoteRouteStatusProvider(options: RemoteProviderOptions<{ buildingId?: string; segmentIds?: string[] }, RouteStatus[]>): RouteStatusProvider` |
| 参数 | RemoteProviderOptions |
| 返回值 | `RouteStatusProvider` |
| 失败情况 | HTTP 错误、非数组、缺少 `updatedAt` 时拒绝 |
| 什么时候调用 | 有实时状态源时 |
| 是否封装 | 是：经后端 |
| 错误 / 警告 | `<id>: status for <targetId> has no updatedAt` |

```ts
import { createRemoteRouteStatusProvider, type RouteStatus } from 'umn-campus-map/routing';

const remote = createRemoteRouteStatusProvider({ providerId: 'status-api', endpoint: '/api/route-status', responseMapper: (json) => json as RouteStatus[] });
console.log(remote.id);
```

### createFallbackRouteStatusProvider {#create-fallback-route-status-provider}

| | |
|---|---|
| 用途 | 第一个成功的结果（空数组也算） |
| 导入 | `import { createFallbackRouteStatusProvider } from 'umn-campus-map/routing';` |
| 签名 | `createFallbackRouteStatusProvider(providers: RouteStatusProvider[]): RouteStatusProvider` |
| 参数 | `providers` |
| 返回值 | `RouteStatusProvider` |
| 失败情况 | 全部失败时拒绝 |
| 什么时候调用 | 远程 → 快照 |
| 是否封装 | 否 |
| 错误 / 警告 | `no route status provider answered (…)` |

```ts
import { createFallbackRouteStatusProvider, type RouteStatusProvider } from 'umn-campus-map/routing';

declare const remote: RouteStatusProvider;
declare const local: RouteStatusProvider;
console.log(createFallbackRouteStatusProvider([remote, local]).id);
```

## 地图组件和显示数据 {#map}

### CampusMap {#campus-map}

| | |
|---|---|
| 用途 | Leaflet 地图：底图、Gopher Way 图层、路线、位置 |
| 导入 | `import { CampusMap } from 'umn-campus-map';` |
| 签名 | `component CampusMap(props: CampusMapProps)` |
| 参数 | 见 CampusMap 集成页的 props 表 |
| 返回值 | — |
| 失败情况 | Gopher Way 数据加载失败时 `onStatusChange('error')` |
| 什么时候调用 | 地图页面 |
| 是否封装 | 可包一层设置默认 props |
| 错误 / 警告 | 无 |

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
</script>

<div style="height: 60vh">
	<CampusMap variant="fill" gopherWaySources={bundledGopherWaySources} gopherWayMode />
</div>
```

### ROUTE_MODE_COLORS / ROUTE_MODE_LABELS {#route-mode-colors}

| | |
|---|---|
| 用途 | 路线段的默认颜色和英文标签（与不传 `theme`、`labels` 时的地图一致） |
| 导入 | `import { ROUTE_MODE_COLORS, ROUTE_MODE_LABELS } from 'umn-campus-map';` |
| 签名 | `const ROUTE_MODE_COLORS: Record<PlannedLegMode, string>; const ROUTE_MODE_LABELS: Record<PlannedLegMode, string>` |
| 参数 | 无（常量） |
| 返回值 | `Record<PlannedLegMode, string>` |
| 失败情况 | — |
| 什么时候调用 | 图例、步骤列表 |
| 是否封装 | 其他语言用 `CAMPUS_MAP_LABELS_ZH_CN.routeModes` 或自己的标签 |
| 错误 / 警告 | 无 |

```ts
import { ROUTE_MODE_COLORS, ROUTE_MODE_LABELS } from 'umn-campus-map';

console.log(ROUTE_MODE_COLORS['gopher-way'], ROUTE_MODE_LABELS['gopher-way']); // #7a0019 Gopher Way
```

### CAMPUS_MAP_LABELS_ZH_CN / DEFAULT_LABELS / resolveLabels {#labels}

| | |
|---|---|
| 用途 | 地图文字：英文默认值、简体中文、补全部分覆盖 |
| 导入 | `import { CAMPUS_MAP_LABELS_ZH_CN, DEFAULT_LABELS, resolveLabels } from 'umn-campus-map';` |
| 签名 | `const DEFAULT_LABELS: CampusMapLabels; const CAMPUS_MAP_LABELS_ZH_CN: CampusMapLabels; resolveLabels(overrides?: CampusMapLabelOverrides \| null, networkName?: string \| null): CampusMapLabels` |
| 参数 | `overrides`：要替换的部分；`networkName`：把文字里的 “Gopher Way” 换成这个名称（包括 `overrides` 里的文字） |
| 返回值 | 完整的 `CampusMapLabels`，缺的部分用英文补上 |
| 失败情况 | — |
| 什么时候调用 | 通常直接把常量或部分覆盖传给 `labels`；在地图外复用同样的文字时调用 `resolveLabels` |
| 是否封装 | 其他语言可以仿照 `CAMPUS_MAP_LABELS_ZH_CN` 写一份 |
| 错误 / 警告 | 无 |

```ts
import { CAMPUS_MAP_LABELS_ZH_CN, DEFAULT_LABELS, resolveLabels } from 'umn-campus-map';

const labels = resolveLabels({ zoomIn: 'Plus', routeModes: { stairs: 'Treppe' } });
console.log(labels.zoomIn, labels.zoomOut, labels.routeModes.stairs); // Plus Zoom out Treppe
console.log(DEFAULT_LABELS.routeSummary(988, 12)); // 988 m · about 12 min
console.log(CAMPUS_MAP_LABELS_ZH_CN.routeModes.elevator === DEFAULT_LABELS.routeModes.elevator); // false
```

### directionText / failureReasonText / routeErrorText / failedRouteLines {#label-text}

| | |
|---|---|
| 用途 | 用一套 `CampusMapLabels` 生成步骤、失败原因和错误的文字，和 CampusMap 的做法相同，地图外也能用 |
| 导入 | `import { directionText, failureReasonText, routeErrorText, failedRouteLines } from 'umn-campus-map';` |
| 签名 | `directionText(labels, d: RouteDirection): string`；`failureReasonText(labels, r: RouteFailureReason): string`；`routeErrorText(labels, error: PlannedRoute['error']): string`；`failedRouteLines(labels, route: PlannedRoute): string[]` |
| 参数 | `labels`：完整的 `CampusMapLabels`（常量或 `resolveLabels(...)` 的结果） |
| 返回值 | 文字。`failedRouteLines`：有 `reasonDetails` 时用 `labels.failureReasons`，否则有 `error.params` 时用 `labels.routeErrors`，都没有时退回英文的 `reasons` / `error.message` |
| 失败情况 | 不抛错；错误没有 `params` 或代码不认识时返回英文 `message` |
| 什么时候调用 | 自己的路线面板、通知、语音播报 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { CAMPUS_MAP_LABELS_ZH_CN, directionText, failedRouteLines } from 'umn-campus-map';
import type { PlannedRoute } from 'umn-campus-map/routing';

declare const route: PlannedRoute;
if (route.status === 'success') {
	for (const leg of route.legs) {
		const lines = leg.directions?.map((d) => directionText(CAMPUS_MAP_LABELS_ZH_CN, d)) ?? leg.instructions;
		console.log(lines.join(' '));
	}
} else {
	console.log(failedRouteLines(CAMPUS_MAP_LABELS_ZH_CN, route).join('\n'));
}
```

### DEFAULT_THEME / resolveTheme {#theme}

| | |
|---|---|
| 用途 | 地图颜色：UMN 默认配色，补全部分覆盖 |
| 导入 | `import { DEFAULT_THEME, resolveTheme } from 'umn-campus-map';` |
| 签名 | `const DEFAULT_THEME: CampusMapTheme; resolveTheme(overrides?: CampusMapThemeOverrides \| null): CampusMapTheme` |
| 参数 | `overrides`：要替换的颜色 |
| 返回值 | 完整的 `CampusMapTheme`；只给 `primary` 时，Gopher Way 路线段也用它 |
| 失败情况 | — |
| 什么时候调用 | 页面其他部分要和地图同色时 |
| 是否封装 | 可以把学校配色放进一个常量 |
| 错误 / 警告 | 无；颜色值不做检查，直接交给 CSS 和 Leaflet |

```ts
import { DEFAULT_THEME, resolveTheme } from 'umn-campus-map';

const theme = resolveTheme({ primary: '#003366' });
console.log(theme.routeModes['gopher-way'], theme.accent === DEFAULT_THEME.accent); // #003366 true
```

### floorLabel / UNSPECIFIED_FLOOR {#floor-label}

| | |
|---|---|
| 用途 | 楼层编码的英文显示名 |
| 导入 | `import { floorLabel, UNSPECIFIED_FLOOR } from 'umn-campus-map';` |
| 签名 | `floorLabel(code: string): string; const UNSPECIFIED_FLOOR = 'unspecified'` |
| 参数 | `code` |
| 返回值 | `string` |
| 失败情况 | — |
| 什么时候调用 | 英文界面 |
| 是否封装 | 中文界面自己格式化 |
| 错误 / 警告 | 无 |

```ts
import { floorLabel, UNSPECIFIED_FLOOR } from 'umn-campus-map';

console.log(floorLabel('04'), floorLabel('0B'), floorLabel(UNSPECIFIED_FLOOR)); // Floor 4 Level 0B Floor not specified
```

### bundledGopherWaySources {#bundled-gopher-way-sources}

| | |
|---|---|
| 用途 | 四个 Gopher Way 显示图层的 URL |
| 导入 | `import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';` |
| 签名 | `const bundledGopherWaySources: GopherWaySources` |
| 参数 | 无（常量） |
| 返回值 | `GopherWaySources` |
| 失败情况 | — |
| 什么时候调用 | 传给 `CampusMap` 的 `gopherWaySources` |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';

console.log(Object.keys(bundledGopherWaySources)); // ['buildings', 'hallways', 'routes', 'differentLevel']
```

### getBuildingInfo / formatAddress / buildingInfo / buildingInfoSource {#building-info}

| | |
|---|---|
| 用途 | 建筑地址、正式名称、缩写、类型、建成年份、无障碍类别、官方页面和照片 URL |
| 导入 | `import { getBuildingInfo, formatAddress, buildingInfo, buildingInfoSource } from 'umn-campus-map/building-info';` |
| 签名 | `getBuildingInfo(id: string \| null \| undefined): CampusBuildingInfo \| undefined; formatAddress(info): string \| null` |
| 参数 | `id`（`<site>-<building>`） |
| 返回值 | `CampusBuildingInfo \| undefined`；地址字符串或 `null` |
| 失败情况 | 没有记录时 `undefined`。**只有 87 栋**（Gopher Way 建筑），不是路线数据的全部 304 栋 |
| 什么时候调用 | 建筑详情卡片 |
| 是否封装 | 否 |
| 错误 / 警告 | 无 |

```ts
import { formatAddress, getBuildingInfo } from 'umn-campus-map/building-info';

const info = getBuildingInfo('01-165');
console.log(info?.officialName, formatAddress(info)); // Kenneth H Keller Hall 200 Union Street SE, Minneapolis, MN 55455
```

## 类型导出 {#types}

`umn-campus-map/routing` 用 `export type *` 导出 `types.ts` 和 `hybrid-types.ts` 中的全部类型（`RouteNode`、`RouteEdge`、`HybridRouteEndpoint`、`PlannedRoute`、`RouteWarning`、`DevicePosition`、`RouteStatus` 等）；`umn-campus-map` 导出 `CampusMapProps`、`CampusMapIndex`、`CampusBuilding`、`GopherWaySources`、`GopherWayStatus` 等。`EndpointErrorCode` 从 `umn-campus-map/routing` 和 `umn-campus-map/routing/core` 导出。
