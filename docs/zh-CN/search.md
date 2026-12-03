---
title: 建筑搜索
description: 本地建筑搜索、远程搜索 Provider、fallback 组合，以及把搜索结果转换成路线端点。
sources:
  - src/lib/routing/search.ts
  - src/lib/routing/hybrid-types.ts
---

# 建筑搜索

## 搜索链 {#chain}

```mermaid
flowchart LR
  Q[用户输入] --> L[本地搜索<br/>createLocalBuildingSearchProvider]
  L -- 有结果 --> R[BuildingSearchResult 列表]
  L -- 空 --> X[远程搜索（可选）<br/>createRemoteBuildingSearchProvider]
  X -- 有结果 --> R
  X -- 失败 / 空 --> N[无结果]
  R --> E[searchResultToEndpoint]
  E --> P[planHybridRoute 的 origin / destination]
```

## createLocalBuildingSearchProvider {#local}

```ts
import { createLocalBuildingSearchProvider, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const search = createLocalBuildingSearchProvider(null, {
	graph,
	aliases: { '01-165': ['KHKH', 'CS building'] }
});

const results = await search.search({ query: 'keller', limit: 5 });
console.log(results[0]);
// { buildingId: '01-165', name: 'Keller Hall', providerId: 'local', matchType: 'fuzzy',
//   score: 0.95, lat: 44.974546, lng: -93.2326, label: 'Keller Hall' }
```

| 参数 | 类型 | 说明 |
|---|---|---|
| `index` | `CampusMapIndex \| null` | `CampusMap` 的 `onIndexReady` 给出的索引（88 栋 Gopher Way 建筑，带建筑代码）。可以传 `null`。 |
| `options.graph` | `RouteGraph` | 加入 `buildings.json` 的全部 304 栋建筑。**project 应总是传入**，否则只能搜到 Gopher Way 建筑。 |
| `options.aliases` | `Record<string, string[]>` | 建筑 ID → 别名（缩写、旧名、中文名）。只对已有的建筑 ID 生效。 |
| `options.providerId` | `string` | 默认 `'local'`。 |

匹配规则（源码 `search.ts`）：

1. 查询和名称都会规范化：小写、去掉变音符号、非字母数字变成空格。
2. **精确匹配**：规范化后的查询与某个 ID、建筑代码、名称或别名**完全相等**，返回 `matchType: 'exact'`、`score: 1`。所以 `keller` 不是精确匹配（名称是 `keller hall`），`keller hall` 和 `01-165` 才是。
3. **模糊匹配**：所有查询词都出现在该建筑的词表中时命中；分数 `min(0.95, 0.6 + 前缀加分 0.2 + 查询长度 / (词表长度 + 20))`，按分数和名称排序。
4. `limit` 默认 8；`campus` 只保留该 site（例如 `'01'`、`'02'`）的建筑。

> [!NOTE]
> 中文查询（例如“凯勒楼”）只能通过 `aliases` 命中：规范化会把非 ASCII 字母数字替换成空格，所以中文别名会变成空字符串而**无法匹配**。需要中文搜索时，project 应在调用前把中文名映射成建筑 ID 或英文名，或者自己实现一个 `BuildingSearchProvider`。

## createRemoteBuildingSearchProvider {#remote}

接入任何搜索服务（校园 API、Mapbox、Google Places……）。地图库只负责调用和整理结果；**URL、Key 和请求格式都由 project 提供**。

```ts
import { createRemoteBuildingSearchProvider, type BuildingSearchResult } from 'umn-campus-map/routing';

interface CampusSearchHit {
	code: string; // 例如 '01-165'
	title: string;
	score: number;
}

const remoteSearch = createRemoteBuildingSearchProvider({
	providerId: 'campus-search',
	endpoint: '/api/building-search', // project 自己的后端，Key 留在服务端
	requestMapper: (request, endpoint) => ({
		url: `${endpoint}?q=${encodeURIComponent(request.query)}&limit=${request.limit ?? 8}`
	}),
	responseMapper: (json): BuildingSearchResult[] =>
		(json as CampusSearchHit[]).map((hit) => ({
			buildingId: hit.code,
			name: hit.title,
			providerId: 'campus-search',
			matchType: 'external',
			score: hit.score
		}))
});

void remoteSearch;
```

- `responseMapper` 必须返回数组，否则抛出 `campus-search: responseMapper must return an array`。
- 没有字符串 `buildingId` 的结果会被丢掉；返回的结果统一改为 `matchType: 'external'` 和该 `providerId`。
- HTTP 非 2xx 时抛出 `campus-search: HTTP 500`。
- `buildingId` 必须是路线数据里的 ID（如 `01-165`）。远程服务给出的 ID 体系不同时，在 `responseMapper` 里映射。

## createFallbackBuildingSearchProvider {#fallback}

```ts
import {
	createFallbackBuildingSearchProvider,
	createLocalBuildingSearchProvider,
	type BuildingSearchProvider
} from 'umn-campus-map/routing';

declare const local: ReturnType<typeof createLocalBuildingSearchProvider>;
declare const remote: BuildingSearchProvider;

const search = createFallbackBuildingSearchProvider([local, remote], (providerId, error) => {
	console.warn(`search provider ${providerId} failed`, error);
});
console.log(search.id); // 'local>campus-search'
```

- 按顺序调用，返回**第一个非空结果**。本地有结果时不会调用远程服务。
- 某个 Provider 抛错时调用 `onError` 并继续下一个；全部失败或为空时返回 `[]`，**不会抛错**。所以 UI 要区分“没有结果”和“远程服务坏了”时，必须提供 `onError`。

## searchResultToEndpoint {#to-endpoint}

```ts
import { searchResultToEndpoint, type BuildingSearchResult } from 'umn-campus-map/routing';

declare const result: BuildingSearchResult;
const endpoint = searchResultToEndpoint(result);
// Keller Hall → { buildingId: '01-165', label: 'Keller Hall' }（undefined 字段省略）
void endpoint;
```

返回 `HybridRouteEndpoint`：

| 输出字段 | 来源 |
|---|---|
| `buildingId` | `result.buildingId`，**但结果带 `accessPointId` 时为 `undefined`** |
| `accessPointId` | `result.accessPointId` |
| `nodeId` | `result.nodeId` |
| `floor` | `result.floor` |
| `label` | `result.label ?? result.name` |

> [!IMPORTANT]
> 结果中的 `lat` / `lng` 是**建筑标注点**（包围盒中心），只能用来在地图上标出位置。`searchResultToEndpoint` 不会把它们放进端点；project 也不应该自己用 `{ lat, lng }` 作为建筑的起终点，否则路线会从最近的室外道路开始，而不是从建筑的入口或 Gopher Way 节点开始。

> [!NOTE]
> README 写的是 `searchResultToEndpoint` 返回 `{ buildingId, floor?, accessPointId? }`。实际实现还会带上 `nodeId` 和 `label`，并且在有 `accessPointId` 时把 `buildingId` 设为 `undefined`（因为端点按 `nodeId → accessPointId → buildingId` 的顺序解析）。

## 加上用户选择的楼层 {#floor}

本地搜索结果没有 `floor`。用户在 Gopher Way 建筑里另选了楼层时，把它合并进端点（本站 `route-endpoints.ts` 的 `endpointFromSearch`）：

```ts
import { searchResultToEndpoint, type BuildingSearchResult, type HybridRouteEndpoint } from 'umn-campus-map/routing';

export function endpointFromSearch(result: BuildingSearchResult, floor?: string): HybridRouteEndpoint {
	const endpoint = searchResultToEndpoint(result);
	return floor && endpoint.buildingId ? { ...endpoint, floor } : endpoint;
}
```

可选楼层只能来自该建筑的 Gopher Way 节点，见 [端点解析](endpoints#floors)。

## UI 建议 {#ui}

- 输入时防抖 150–250 ms；本地搜索是同步计算（包在 Promise 里），304 栋建筑很快。
- 显示 `name` 和 `buildingId`；Gopher Way 建筑可以加标记（`graph.buildings` 中 `gopherWay: true`）。
- 没有结果时提示“试试建筑全名或代码（如 01-165）”。
- 不要在用户选中结果之前就开始规划。
