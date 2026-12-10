---
title: 数据加载和缓存
description: bundledRouteDataSources、loadRouteData、loadRouteGraph 的使用方式，缓存、取消、自托管和失败处理。
sources:
  - src/lib/routing/loader.ts
  - src/lib/routing/fetch.ts
  - src/lib/routing-core.ts
  - src/lib/routing/parse.ts
  - src/lib/routing/validate.ts
  - src/lib/routing/graph.ts
---

# 数据加载和缓存

## 加载流程 {#flow}

```mermaid
flowchart LR
  A[bundledRouteDataSources<br/>9 个文件 URL] --> B[loadRouteData<br/>并行 fetch + parseRouteData]
  B --> C[RouteData]
  C --> D[buildRouteGraph<br/>建立索引和邻接表]
  D --> E[RouteGraph]
  B -.-> F[loadRouteGraph = loadRouteData + buildRouteGraph]
  F --> E
  E --> G[planHybridRoute / 搜索 / 匹配]
```

一般只需要调用 `loadRouteGraph()`。`loadRouteData()` 和 `parseRouteData()` 只在需要检查原始数据（例如运行 `validateRouteData`）或从别的地方拿到 JSON 时使用。

## 推荐做法：整个页面会话只加载一次 {#cache}

`loadRouteGraph()` 每次调用都会重新下载并解析全部文件，构建 30 758 个节点、45 265 条边的索引。**不要在每次规划时调用它**。把返回的 Promise 缓存在模块里：

```ts
import { loadRouteGraph, type RouteGraph } from 'umn-campus-map/routing';

let cached: Promise<RouteGraph> | null = null;

export function getRouteGraph(): Promise<RouteGraph> {
	cached ??= loadRouteGraph().catch((error: unknown) => {
		cached = null; // 失败的加载不缓存，下次调用重试
		throw error;
	});
	return cached;
}
```

本站的 `src/site/map/route-data.ts` 是更完整的版本：支持自托管数据源、`AbortSignal`，并把失败包装成 `RouteDataError`（`code: 'data-load-error'`）。

> [!NOTE]
> `planHybridRoute()` 在没有传 `graph` 时也会自己加载并缓存一张图（模块级变量）。但这张缓存不能清除，也不能和应用的其他代码共用，所以应当总是自己加载并显式传入 `graph`。

## 并行加载 {#parallel}

`loadRouteData()` 内部用 `Promise.all` 同时请求所有文件，任何一个请求失败（网络错误或 HTTP 非 2xx）整个调用就失败，错误信息形如：

```text
Routing data request for https://…/edges.geojson failed with status 404
```

数据和 `CampusMap` 的 Gopher Way 图层是两套独立文件，可以同时加载：

```ts
import { loadRouteGraph } from 'umn-campus-map/routing';

// 用户打开路线面板时开始加载；地图组件自己加载显示图层。
const graphPromise = loadRouteGraph();
// ……此时可以先渲染表单和地图……
const graph = await graphPromise;
console.log(graph.buildings?.length); // 304
```

## 文件大小和 Gopher Way-only 模式 {#size}

| 文件 | 约大小 | 可省略 |
|---|---|---|
| `outdoor-network.json` | 2.8 MB（gzip 约 1 MB） | 可以：省略后只能规划纯 Gopher Way 路线，阶段 2–4 找不到室外连接 |
| `edges.geojson` | 1.9 MB | 不可以 |
| `nodes.geojson` | 0.9 MB | 不可以 |
| `access-points.geojson` | 0.6 MB | 不可以 |
| `vertical-connectors.geojson` | 0.4 MB | 不可以 |
| `route-status.json` | 0.4 MB | 不可以 |
| `segment-attributes.json` | 0.2 MB | 不可以 |
| `buildings.json` | 0.1 MB | 可以，但 `graph.buildings` 为空：建筑入口改为扫描 `type: 'entrance'` 节点得到，本地搜索只剩地图索引里的 Gopher Way 建筑，`building-has-no-entrance` 与 `unknown-building` 也无法区分 |
| `manifest.json` | 14 KB | 不可以 |

合计约 7.3 MB（未压缩）。

```ts
import { bundledRouteDataSources, loadRouteGraph, type RouteDataSources } from 'umn-campus-map/routing';

const indoorOnly: RouteDataSources = { ...bundledRouteDataSources };
delete indoorOnly.outdoorNetwork;
const graph = await loadRouteGraph({ sources: indoorOnly });
```

## 取消加载 {#abort}

`LoadRouteDataOptions.signal` 会传给每个 `fetch`。组件卸载或用户关闭面板时可以中止：

```ts
import { loadRouteGraph } from 'umn-campus-map/routing';

const controller = new AbortController();
const pending = loadRouteGraph({ signal: controller.signal });
controller.abort(); // pending 以 AbortError 拒绝
await pending.catch((error: unknown) => console.log((error as Error).name)); // 'AbortError'
```

> [!WARNING]
> 如果多个组件共用同一个缓存的 Promise，不要让其中一个组件的 `signal` 中止共享的加载。本站的 `getRouteGraph()` 在加载被中止时会清空缓存，下一个调用者会重新开始加载。

## 自托管数据文件 {#self-hosting}

默认情况下，`bundledRouteDataSources` 是 `new URL('../data/routing/…', import.meta.url)` 生成的地址，Vite 构建时会把文件复制进产物（带哈希的文件名）。以下情况需要自托管：

- 想把数据放到 CDN 或对象存储上；
- 运行环境不支持 `import.meta.url` 资源（例如某些服务端运行时）；
- 想让数据更新独立于前端发布。

做法：把 `node_modules/umn-campus-map/dist/data/routing/` 下的 9 个文件原样复制到自己的静态目录，然后传入 `sources`：

```ts
import { loadRouteGraph, type RouteDataSources } from 'umn-campus-map/routing';

const base = 'https://cdn.example.edu/umn-campus-map/0.15.1/routing';
const sources: RouteDataSources = {
	manifest: `${base}/manifest.json`,
	nodes: `${base}/nodes.geojson`,
	edges: `${base}/edges.geojson`,
	accessPoints: `${base}/access-points.geojson`,
	verticalConnectors: `${base}/vertical-connectors.geojson`,
	segmentAttributes: `${base}/segment-attributes.json`,
	routeStatus: `${base}/route-status.json`,
	outdoorNetwork: `${base}/outdoor-network.json`,
	buildings: `${base}/buildings.json`
};

const graph = await loadRouteGraph({ sources });
```

> [!IMPORTANT]
> 9 个文件必须来自同一个版本（`manifest.json` 的 `version` 和 `generatedAt` 相同）。混用版本时边会引用不存在的节点，`validateRouteData` 会报 `edge-node-references` 错误。目录名里带上库版本号（如 `/0.15.1/`）可以避免缓存混版。

数据来源说明：所有地图数据只在 umn-campus-map 仓库中维护；使用方只复制发布版本的文件，不修改它们。

### 不打包 UMN 数据 {#core-entry}

只要从 `umn-campus-map/routing` 导入，打包的 9 个文件就会进入构建产物，即使你传了自己的 `sources`。如果数据全部来自自己的服务器，或者用的是别的园区的数据集，改从 `umn-campus-map/routing/core` 导入：导出的名字相同，但 `sources` 必填，构建产物里不会有 UMN 的文件。详见 [API 参考：两个入口](api#entries)。

```ts
import { loadRouteGraph, type RouteDataSources } from 'umn-campus-map/routing/core';

declare const sources: RouteDataSources;
const graph = await loadRouteGraph({ sources });
```

## 校验数据 {#validate}

`validateRouteData(data)` 对 `RouteData`（不是 `RouteGraph`，但 `RouteGraph` 继承了 `RouteData`，也可以传入）做完整性检查。适合放在 CI 或自托管上传脚本里，不需要在用户的浏览器里运行。

```ts
import { loadRouteData, validateRouteData } from 'umn-campus-map/routing';

const data = await loadRouteData();
const report = validateRouteData(data);
console.log(report.ok, report.errors.length, report.warnings.length); // true 0 8
for (const warning of report.warnings) console.log(warning.check, warning.message, warning.id);
// needs-manual-review placeholder node transition:44.976934,-93.235020 …
```

0.15.1 的打包数据：`ok: true`，0 个错误，8 个 `needs-manual-review` 警告（8 个 `transition:*` 占位节点）。

`ValidateOptions.knownSegmentIds` 可以传入显示数据中所有线要素的 ID（`routes:<featureId>`、`differentLevel:<featureId>`），用来检查路线数据和显示数据是否对应。

## 其他底层函数 {#low-level}

| 函数 | 什么时候用 |
|---|---|
| `parseRouteData(raw)` | 已经自己拿到了 9 个文件的 JSON（例如从 IndexedDB 缓存读出），不想再 fetch。参数是 `RawRouteData`：键名与 `RouteDataSources` 相同，值是解析后的 JSON。 |
| `buildRouteGraph(data)` | 对 `RouteData` 建索引。修改了边（例如自己过滤）之后重新建图时用。 |
| `parseOutdoorNetwork(value)` | 只解析 `outdoor-network.json`，返回 `{ nodes, edges }`。`parseRouteData` 已经调用它。 |
| `decodePolyline(encoded, precision = 6)` | 解码室外边的 polyline6 几何，返回 `[lng, lat][]`。 |
| `TWIN_CITIES_BOUNDS` | `{ south: 44.95, west: -93.27, north: 45.0, east: -93.15 }`，校验坐标范围用；也可以用于判断设备位置是否在覆盖范围内。 |

## 失败处理 {#failures}

| 情况 | 表现 | 应用应该 |
|---|---|---|
| 网络错误 / 离线 | `fetch` 抛出 `TypeError` | 显示“数据加载失败，重试”；不缓存失败 |
| 文件 404 / 500 | `Error('Routing data request for … failed with status 404')` | 同上；检查自托管路径 |
| JSON 格式错误 | `response.json()` 抛出 `SyntaxError` | 同上；检查 CDN 是否返回了 HTML 错误页 |
| 中止 | `AbortError` | 静默处理，不显示错误 |
| 解析后数据不完整 | 不会抛错，但规划时找不到节点 | 在 CI 中运行 `validateRouteData` |

本站把这些情况统一成 `data-load-error`，见 [错误、警告和限制](errors#categories)。

## 在 Node 或服务端加载 {#server}

Node 的全局 `fetch` 不支持 `file://`。在 Node 脚本、测试或服务端加载时，传入能读本地文件的 `fetch`，见 [快速开始](getting-started#node)。服务端如果要规划路线，应在进程启动时加载一次图并复用，不要每个请求加载一次。
