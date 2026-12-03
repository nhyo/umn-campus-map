---
title: 完整示例
description: 12 个可以直接复制的示例：从最小规划到搜索、楼层、无障碍、室外上限、完整 fallback、Provider、实时状态、设备定位、收藏和端到端页面。
sources:
  - src/lib/routing.ts
  - examples/hybrid-routing/plan-route.mjs
---

# 完整示例

除特别说明外，示例都只使用包内数据，不需要 API Key。示例中的 `getRouteGraph()` 来自本站的 `src/site/map/route-data.ts`（缓存的 `loadRouteGraph()`，见 [数据加载](data-loading#cache)）；不用这个模块时，换成自己缓存的 `loadRouteGraph()` 即可。数字是 0.8.0 打包数据的实测值。

## 1. 最小规划 {#minimal}

```ts
import { getRouteInstructions, planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });

if (route.status === 'success') {
	console.log(route.routeStrategy, Math.round(route.distanceMeters)); // gopher-way-with-outdoor-connector 988
	getRouteInstructions(route).forEach((line) => console.log(line));
} else {
	console.log(route.status, route.error?.message, route.reasons);
}
```

## 2. 搜索建筑后规划 {#search-then-plan}

```ts
import { createLocalBuildingSearchProvider, planHybridRoute, searchResultToEndpoint } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const search = createLocalBuildingSearchProvider(null, { graph, aliases: { '01-165': ['KHKH'] } });

const [from] = await search.search({ query: 'keller hall', limit: 1 });
const [to] = await search.search({ query: 'williamson', limit: 1 });
if (!from || !to) throw new Error('Building not found');

const route = await planHybridRoute({ graph, origin: searchResultToEndpoint(from), destination: searchResultToEndpoint(to) });
console.log(from.name, '→', to.name, route.routeStrategy, Math.round(route.distanceMeters)); // Keller Hall → Williamson Hall gopher-way-only 434
```

## 3. 指定 Gopher Way 楼层 {#floor}

```ts
import { EndpointError, planHybridRoute, resolveRouteEndpoint } from 'umn-campus-map/routing';
import { gopherWayFloors } from '#site/map/route-endpoints.js';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
console.log(gopherWayFloors(graph, '01-165')); // ['02', '04']

try {
	resolveRouteEndpoint(graph, { buildingId: '01-165', floor: '99' });
} catch (error) {
	if (error instanceof EndpointError) console.log(error.code); // floor-not-in-network
}

const route = await planHybridRoute({
	graph,
	origin: { buildingId: '01-165', floor: '04' },
	destination: { buildingId: '01-152' }
});
console.log(route.floors.slice(0, 3)); // ['01-165:04', '01-265:02', '01-265:0B']
console.log(route.transitions.map((t) => t.type)); // 含 'elevator'、'floor-name-change' 和占位节点的 'unknown'
```

## 4. 无障碍路线（宽松与严格） {#accessible}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const base = { graph, origin: { buildingId: '01-165', floor: '04' }, destination: { buildingId: '01-152' } };

// 宽松（默认）：unknown 当作可通行，结果带 unknown-accessibility 警告
const lenient = await planHybridRoute({ ...base, preferences: { requireAccessible: true } });
console.log(lenient.status, lenient.warnings.some((w) => w.code === 'unknown-accessibility')); // success true

// 严格：只用已知无障碍的边
const strict = await planHybridRoute({ ...base, preferences: { requireAccessible: true, allowUnknownAccessibility: false } });
console.log(strict.status, strict.reasons);
// no-route ['A full outdoor route is not allowed …', 'A route exists if you allow edges whose accessibility is unknown.', 'A route exists if you drop the accessibility requirement.']
```

UI 必须把宽松模式的结果显示为“无障碍未经确认”，而不是“无障碍路线”。

## 5. 避开楼梯或电梯 {#stairs-elevators}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const trip = { graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } };

const noStairs = await planHybridRoute({ ...trip, preferences: { avoidStairs: true } });
const noElevators = await planHybridRoute({ ...trip, preferences: { avoidElevators: true } });
console.log(Math.round(noStairs.distanceMeters), noStairs.legs.some((l) => l.mode === 'stairs')); // 988 false
console.log(Math.round(noElevators.distanceMeters), noElevators.legs.some((l) => l.mode === 'elevator')); // 1415 false
```

## 6. 限制最长室外步行并处理“放宽建议” {#max-outdoor}

```ts
import { planHybridRoute, type PlannedRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();

async function plan(maxOutdoorDistanceMeters: number): Promise<PlannedRoute> {
	return planHybridRoute({
		graph,
		origin: { buildingId: '01-050' },
		destination: { buildingId: '01-068' },
		preferences: { maxOutdoorDistanceMeters }
	});
}

const tight = await plan(100);
console.log(tight.status); // no-route
const hint = tight.reasons?.find((r) => r.startsWith('A route exists if you allow outdoor walks up to'));
const suggested = Number(hint?.match(/up to (\d+) m/)?.[1]);
if (suggested) {
	// UI：显示按钮“允许室外步行到 200 m”，用户点击后：
	const relaxed = await plan(suggested);
	console.log(relaxed.status, relaxed.summary.longestOutdoorMeters); // success 176
}
```

## 7. 用户明确允许完整室外路线 {#full-fallback}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const request = { graph, origin: { buildingId: '02-322' }, destination: { buildingId: '01-165' } };

const first = await planHybridRoute(request);
if (first.status === 'no-route') {
	// UI：显示 reasons，并提供“允许完整室外路线（不经过 Gopher Way）”的复选框
	const userAllowed = true;
	if (userAllowed) {
		const outdoor = await planHybridRoute({ ...request, allowFullExternalFallback: true });
		console.log(outdoor.routeStrategy, Math.round(outdoor.distanceMeters)); // full-external-fallback 4826
		console.log(outdoor.warnings.find((w) => w.code === 'no-gopher-way')?.message);
	}
}
```

## 8. 远程室外 Provider + 本地后备（需要 project 后端） {#remote-provider}

```ts
import { createRemoteOutdoorRoutingProvider, planHybridRoute, type RemoteOutdoorRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';

const graph = await getRouteGraph();
const remote = createRemoteOutdoorRoutingProvider({
	providerId: 'campus-routing-api',
	endpoint: '/api/walking-route', // project 后端；外部服务的 Key 只保存在后端
	requestMapper: (request, endpoint) => ({
		url: endpoint,
		init: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(request) }
	}),
	responseMapper: (json) => json as RemoteOutdoorRoute,
	fetcher: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) })
});

const route = await planHybridRoute({
	graph,
	origin: { buildingId: '02-322' },
	destination: { buildingId: '01-165' },
	allowFullExternalFallback: true,
	providers: { outdoorRouting: [remote] } // 失败时阶段 4 自动用本地 OSM
});
console.log(route.providerIds, route.warnings.filter((w) => w.code === 'provider-error').map((w) => w.message));
```

## 9. 定时刷新实时状态（需要 project 状态接口） {#status-refresh}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';
import { createStatusProvider, refreshRouteStatuses, type StatusRefresh } from '#site/map/route-status.js';

const baseGraph = await getRouteGraph();
const provider = createStatusProvider(baseGraph, '/api/route-status'); // 不传第二个参数时只用打包快照
let current: StatusRefresh = await refreshRouteStatuses(baseGraph, provider);

const timer = setInterval(async () => {
	current = await refreshRouteStatuses(baseGraph, provider); // 总是基于原始图
}, 5 * 60_000);

const route = await planHybridRoute({ graph: current.graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' } });
const notes = [...route.warnings, ...(current.warning ? [current.warning] : [])].map((w) => w.code);
console.log(notes);
clearInterval(timer);
```

## 10. 设备定位、偏离和重新规划 {#tracking}

```ts
import { planHybridRoute, type HybridRouteEndpoint, type PlannedRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';
import { startLocationTracking } from '#site/map/location-tracker.js';

const graph = await getRouteGraph();
const destination: HybridRouteEndpoint = { buildingId: '01-068' };
let route: PlannedRoute | null = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination });
let manual: { buildingId?: string; floor?: string } | null = null; // 用户在“我在哪”里选择

const stop = startLocationTracking({
	graph,
	getRoute: () => route,
	getManualFloor: () => manual,
	onMatch: (match) => console.log(match.onRoute, match.distanceToRouteMeters, match.confidence),
	onReroute: async (position) => {
		route = await planHybridRoute({ graph, origin: { lat: position.lat, lng: position.lng, label: 'Current location' }, destination });
	},
	onError: (error) => console.warn(error.message)
});

manual = { buildingId: 'name:Graduate Hotel', floor: '02' };
// 离开页面或结束导航时：
stop();
```

## 11. 收藏地点、保存路线和历史 {#favorites}

```ts
import { planHybridRoute } from 'umn-campus-map/routing';
import { getRouteGraph } from '#site/map/route-data.js';
import { createRouteStorage } from '#site/map/route-storage.js';

const graph = await getRouteGraph();
const storage = createRouteStorage(); // 默认 localStorage
storage.addFavorite('实验室', { buildingId: '01-165', floor: '04', label: 'Keller Hall' });

const origin = { buildingId: '01-050', label: 'The Barn' };
const destination = { buildingId: '01-068', label: 'Centennial Hall' };
const preferences = { maxOutdoorDistanceMeters: 250 };
const route = await planHybridRoute({ graph, origin, destination, preferences });

const common = { origin, destination, preferences, allowFullExternalFallback: false, dataVersion: graph.manifest.version };
storage.addHistory({ ...common, distanceMeters: route.distanceMeters, routeStrategy: route.routeStrategy });
storage.saveRoute({ ...common, name: '去 Centennial Hall' });

// 打开保存的路线：用保存的请求重新规划
const [saved] = storage.load().savedRoutes;
const reopened = await planHybridRoute({ graph, origin: saved.origin, destination: saved.destination, preferences: saved.preferences });
console.log(reopened.status, saved.dataVersion === graph.manifest.version);
```

## 12. 端到端：SvelteKit 路线页面 {#end-to-end}

完整的 Svelte 页面（加载、选择建筑、规划、显示结果和地图、错误处理）见 [CampusMap 集成 · 完整页面示例](campus-map#page-example)。它把前面的步骤串起来：

```mermaid
sequenceDiagram
  participant U as 用户
  participant P as 页面组件
  participant M as src/lib/map
  participant L as umn-campus-map
  U->>P: 打开路线页
  P->>M: getRouteGraph()
  M->>L: loadRouteGraph()（一次）
  L-->>P: RouteGraph
  U->>P: 选择起点 / 终点 / 偏好
  P->>M: planRouteForUi(graph, request)
  M->>L: resolveRouteEndpoint ×2
  M->>L: planHybridRoute
  M->>L: validatePlannedRoute
  M-->>P: { kind: 'route' | 'error', … }
  P->>L: <CampusMap plannedRoute={route} />
  P-->>U: 策略、距离、警告、地图
```

本站的 [路线 Demo](demo) 是这个流程的完整实现，源码在 `src/site/components/RouteDemo.svelte`。
