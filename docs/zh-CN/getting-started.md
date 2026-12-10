---
title: 快速开始
description: 安装 umn-campus-map 0.15.1、导入入口、依赖要求和第一条 Gopher Way 优先路线。
sources:
  - package.json
  - src/lib/index.ts
  - src/lib/routing.ts
  - src/lib/gopher-way-data.ts
  - examples/hybrid-routing/plan-route.mjs
---

# 快速开始

## 安装 {#install}

umn-campus-map **没有发布到 npm registry**。0.15.1 以 GitHub Release 附件的形式发布（`umn-campus-map-0.15.1.tgz`，约 1.8 MB），里面是构建好的 `dist/`：

```powershell
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz
```

安装后 `package.json` 中会出现：

```json
{
	"dependencies": {
		"umn-campus-map": "https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz"
	}
}
```

> [!WARNING]
> 不要用 `npm install github:nhyo/umn-campus-map#v0.15.1`。仓库的 `.gitignore` 忽略了 `dist/`，而 `prepare` 脚本只运行 `svelte-kit sync`，从 Git 安装得到的包没有可导入的 `dist/`。

## 依赖要求 {#requirements}

| 依赖 | 要求 | 说明 |
|---|---|---|
| `svelte` | `^5.0.0`（peer） | `CampusMap` 是 Svelte 5 组件（runes）。 |
| `leaflet` | `^1.9.4`（包的 dependency，自动安装） | `CampusMap` 在 `onMount` 中动态导入，SSR 安全。 |
| `@lucide/svelte` | 包的 dependency，自动安装 | 地图上的图标。 |
| 打包工具 | 支持 `new URL('./file', import.meta.url)` | Vite、webpack 5、Rollup 会把数据文件复制进构建产物。SvelteKit（Vite）无需配置。 |
| `@types/geojson` | 建议安装到 devDependencies | 路线几何类型来自 `geojson`。 |

地图库**不依赖**任何第三方地图 SDK、路线 SDK 或 API Key。

## 导入入口 {#entry-points}

| 入口 | 内容 | 什么时候导入 |
|---|---|---|
| `umn-campus-map` | `CampusMap` 组件、`ROUTE_MODE_COLORS`、`ROUTE_MODE_LABELS`、`floorLabel`、`UNSPECIFIED_FLOOR` 和地图类型 | 显示地图的页面 |
| `umn-campus-map/gopher-way-data` | `bundledGopherWaySources`：四个 Gopher Way 图层文件的 URL | 显示 Gopher Way 图层时传给 `gopherWaySources` |
| `umn-campus-map/routing` | 全部路线函数、Provider、类型和 `bundledRouteDataSources` | 规划路线、搜索建筑、匹配位置 |
| `umn-campus-map/routing/core` | 和 `umn-campus-map/routing` 相同，但不含 `bundledRouteDataSources`，也不引用打包的数据文件；`graph` / `sources` 必须自己传 | 使用自己的数据集，或者不想把 UMN 路线数据（约 7 MB）打进网站，见 [两个入口](api#entries) |
| `umn-campus-map/building-info` | `buildingInfo`、`getBuildingInfo()`、`formatAddress()` | 显示建筑地址、照片、官方页面链接 |

另外，`package.json` 的 `exports` 还允许直接引用数据文件：`umn-campus-map/data/gopher-way/*.geojson`、`umn-campus-map/data/routing/*.geojson`、`umn-campus-map/data/routing/*.json`。一般不需要，见 [数据加载和缓存](data-loading#self-hosting)。

```ts
import { CampusMap, ROUTE_MODE_COLORS, type CampusMapIndex } from 'umn-campus-map';
import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
import { getBuildingInfo } from 'umn-campus-map/building-info';
import { loadRouteGraph, planHybridRoute, type PlannedRoute } from 'umn-campus-map/routing';

void [CampusMap, ROUTE_MODE_COLORS, bundledGopherWaySources, getBuildingInfo, loadRouteGraph, planHybridRoute];
export type { CampusMapIndex, PlannedRoute };
```

> [!NOTE]
> 只导入 `umn-campus-map` 不会加载路线数据；路线代码和数据只有在导入 `umn-campus-map/routing` 并调用 `loadRouteGraph()` 时才会进入页面。

## 第一条路线 {#first-route}

下面从 The Barn（`01-050`）规划到 Centennial Hall（`01-068`）。两栋楼都不在 Gopher Way 上，规划器会先走到最近的 Gopher Way 入口，再沿 Gopher Way 走，最后走出到终点。

```ts
import { getRouteInstructions, loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-050' },
	destination: { buildingId: '01-068' },
	preferences: { maxOutdoorDistanceMeters: 350 },
	allowFullExternalFallback: false
});

if (route.status === 'success') {
	console.log(route.routeStrategy); // 'gopher-way-with-outdoor-connector'
	console.log(Math.round(route.distanceMeters), 'm'); // 988 m（0.15.1 打包数据）
	console.log(`${Math.round(route.summary.gopherWayShare * 100)}% Gopher Way`); // 32%
	for (const line of getRouteInstructions(route)) console.log(line);
} else {
	console.log(route.status, route.error?.message, route.reasons);
}
```

用 0.15.1 打包数据运行的实际结果：

```text
Status:   success
Strategy: gopher-way-with-outdoor-connector
Distance: 988 m, about 17 min, 32% Gopher Way
  outdoor-connector    171 m  local/local-osm        The Barn → University Avenue Ramp 入口
  entrance              88 m  local/local-gopher-way
  gopher-way …               local/local-gopher-way  University Avenue Ramp → McNamara → Graduate Hotel → Washington Ave Ramp
  elevator …                 local/local-gopher-way
  entrance              22 m  local/local-gopher-way
  outdoor-connector    291 m  local/local-osm        Public Safety Bldg 出口 → Centennial Hall
```

## 在 Node 中运行 {#node}

浏览器里 `loadRouteGraph()` 用全局 `fetch` 读取打包文件。Node 的 `fetch` 不能读 `file://` URL，需要传入自己的 `fetch`（地图库的 `examples/hybrid-routing/plan-route.mjs` 就是这样做的）：

```ts
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRouteGraph } from 'umn-campus-map/routing';

const fileFetch: typeof fetch = async (input) => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	const text = await readFile(fileURLToPath(url), 'utf8');
	return new Response(text, { headers: { 'content-type': 'application/json' } });
};

const graph = await loadRouteGraph({ fetch: fileFetch });
console.log(graph.nodes.length, graph.edges.length); // 30758 45265
```

## SvelteKit 注意事项 {#sveltekit}

- `CampusMap` 可以在 SSR 页面中使用：Leaflet 在 `onMount` 里才导入。
- `loadRouteGraph()` 会请求约 7 MB 的 JSON（其中室外路网 `outdoor-network.json` 约 2.8 MB；HTTP 压缩后小很多）。应在浏览器端、用户打开路线功能时再加载，不要放进每个页面的 `load` 函数。
- 不要在服务端的 `+page.server.ts` 里为每个请求调用 `loadRouteGraph()`：服务端运行时 `bundledRouteDataSources` 是 `file://` 地址，需要自定义 `fetch`，并且每次都会重新解析 30 000+ 个节点。
- 页面结构建议见 [接入架构](architecture)，完整页面示例见 [CampusMap 集成](campus-map#page-example)。

## 下一步 {#next}

- [核心接口](core-api)：六个最常用接口，以及一个可以直接复制使用的封装文件。
- [接入架构](architecture)：哪些逻辑放在应用里，哪些交给地图库。
- [数据模型](data-model)：每个数据文件和字段，尤其是 `true | false | 'unknown'` 三态字段。
- [Gopher Way 优先混合路线](hybrid-routing)：规划阶段和偏好。
