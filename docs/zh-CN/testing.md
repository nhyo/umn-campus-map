---
title: 测试策略
description: project 应该测试什么、怎样在 Node 中加载真实数据、用假 Provider 测失败路径、位置跟踪的时间注入，以及地图库自身已有的测试。
sources:
  - tests/hybrid.test.mjs
  - tests/real-data.test.mjs
  - tests/register.mjs
---

# 测试策略

## 分层 {#layers}

| 层 | 测什么 | 用什么数据 | 工具 |
|---|---|---|---|
| 地图库 | 规划算法、Provider、匹配、数据规则 | 小型夹具 + 打包数据 | 地图库自己的测试（project 不需要重复） |
| project 模块（`src/lib/map/*`） | 错误分类、缓存、预检查、节流、存储 | 打包的真实数据 + 假 Provider | `node:test` 或 Vitest |
| 组件 | 加载 / 错误 / 无路线 / 成功四种状态的渲染 | 固定的 `PlannedRoute` 对象 | `@testing-library/svelte` 或 Playwright 组件测试 |
| 端到端 | 搜索 → 规划 → 地图显示 → 切换偏好 | 真实页面 | Playwright |

> [!NOTE]
> 本文档站点目前**没有** project 模块或组件的自动化测试；它有的是文档检查（中英文页面和锚点一致、代码块类型检查）、`svelte-check` 和构建时的预渲染检查，见 [文档站点](docs-site#checks)。下面的测试代码是推荐写法。

## 地图库已有的测试 {#library-tests}

地图库仓库的 `npm test`（`node --import ./tests/register.mjs --test tests/*.test.mjs`）包括：

- `tests/hybrid.test.mjs`（小型夹具图）：纯 Gopher Way、楼层和楼梯转换、建筑不解析为中心点；室外连接、选择室外段更短的入口对、按步行距离列出入口、Provider 只走本地无法步行的一侧；无路线的解释、避开关闭的入口、全部关闭时 `no-route`、楼梯永远不算无障碍且 `unknown` 默认算无障碍、Provider 失败时仍返回 `no-route`、无效输入；完整 fallback 只在允许时使用并被标出、远程失败时回退到本地；远程 Provider 映射且 Key 不进包、拒绝直线、搜索本地优先；位置匹配和室内楼层不确定、应用状态。
- `tests/real-data.test.mjs`（打包数据）：数据检查通过；Keller Hall 楼层之间的纯 Gopher Way 路线；“建筑 A → 短距离步行 → Gopher Way → 短距离步行 → 建筑 B”；St. Paul → Minneapolis 不允许时不交给外部路线；项目规则（全部双向开放、连接路网缺口、入口连接到 Gopher Way 建筑的每层、没有标注入口的建筑取最近点、电梯和楼梯连接每层、不通过入口换层）；兼容性（`planRoute` 仍可用、没有室外路网和建筑列表时仍可用）。

project 不需要重复这些测试；升级地图库版本时，在地图库仓库运行一次即可。

## 在 Node 中加载真实数据 {#node-data}

```ts
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRouteGraph, type RouteGraph } from 'umn-campus-map/routing';

const fileFetch: typeof fetch = async (input) => {
	const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
	return new Response(await readFile(fileURLToPath(url), 'utf8'));
};

let graph: Promise<RouteGraph> | null = null;
/** One graph for the whole test run (loading takes about a second). */
export const testGraph = () => (graph ??= loadRouteGraph({ fetch: fileFetch }));
```

## project 模块应该测的 {#what-to-test}

### 规划封装 {#planner-tests}

```ts no-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planRouteForUi } from '#site/map/route-planner.js';
import { testGraph } from './graph.js';

test('route between two non-Gopher Way buildings', async () => {
	const outcome = await planRouteForUi(await testGraph(), {
		origin: { buildingId: '01-050' },
		destination: { buildingId: '01-068' }
	});
	assert.equal(outcome.kind, 'route');
	if (outcome.kind !== 'route') return;
	assert.equal(outcome.route.routeStrategy, 'gopher-way-with-outdoor-connector');
	assert.ok(outcome.validation.ok);
	assert.ok(outcome.route.summary.longestOutdoorMeters <= 350);
});

test('unknown origin is reported as origin-not-found', async () => {
	const outcome = await planRouteForUi(await testGraph(), {
		origin: { buildingId: 'nope' },
		destination: { buildingId: '01-068' }
	});
	assert.deepEqual([outcome.kind, outcome.kind === 'error' && outcome.category], ['error', 'origin-not-found']);
});

test('St. Paul to Minneapolis is no-path unless the full fallback is allowed', async () => {
	const graph = await testGraph();
	const request = { origin: { buildingId: '02-322' }, destination: { buildingId: '01-165' } };
	const strict = await planRouteForUi(graph, request);
	assert.equal(strict.kind === 'error' && strict.category, 'no-path');
	const allowed = await planRouteForUi(graph, { ...request, allowFullExternalFallback: true });
	assert.equal(allowed.kind === 'route' && allowed.route.routeStrategy, 'full-external-fallback');
	assert.ok(allowed.kind === 'route' && allowed.notices.includes('non-gopher-way'));
});

test('strict accessibility explains itself', async () => {
	const outcome = await planRouteForUi(await testGraph(), {
		origin: { buildingId: '01-165', floor: '04' },
		destination: { buildingId: '01-152' },
		preferences: { requireAccessible: true, allowUnknownAccessibility: false }
	});
	assert.equal(outcome.kind, 'error');
	assert.ok(outcome.kind === 'error' && outcome.route?.reasons?.some((r) => r.includes('accessibility is unknown')));
});
```

### 失败的 Provider {#provider-tests}

不要在测试里请求真实的外部服务。用 `fetcher` 注入假响应：

```ts
import { createRemoteOutdoorRoutingProvider, planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const failing = createRemoteOutdoorRoutingProvider({
	providerId: 'remote',
	endpoint: 'https://routing.invalid/route',
	fetcher: async () => new Response('unavailable', { status: 503 }),
	responseMapper: (json) => json as never
});

const route = await planHybridRoute({
	graph,
	origin: { buildingId: '02-322' },
	destination: { buildingId: '01-165' },
	allowFullExternalFallback: true,
	providers: { outdoorRouting: failing }
});
// 期望：仍然成功（本地 OSM），providerIds 为 ['local-osm']，并有 provider-error 警告
console.log(route.status, route.providerIds, route.warnings.some((w) => w.code === 'provider-error'));
```

状态 Provider 失败：

```ts
import { planHybridRoute, type RouteGraph, type RouteStatusProvider } from 'umn-campus-map/routing';

declare const graph: RouteGraph;
const down: RouteStatusProvider = { id: 'status-api', getStatuses: async () => Promise.reject(new Error('timeout')) };
const route = await planHybridRoute({ graph, origin: { buildingId: '01-050' }, destination: { buildingId: '01-068' }, providers: { routeStatus: down } });
console.log(route.warnings.find((w) => w.code === 'stale-status')?.severity); // 'warning'
```

### 位置跟踪 {#tracker-tests}

本站的 `createRouteFollower` 接受注入的时间 `update(position, now)`，不需要真的等待：

```ts no-check
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRouteFollower } from '#site/map/location-tracker.js';

test('reroutes only after 10 s off the route', async () => {
	const graph = await testGraph();
	const route = /* a PlannedRoute from planHybridRoute */ await planned();
	let reroutes = 0;
	const follower = createRouteFollower({ graph, getRoute: () => route, onReroute: () => reroutes++ });
	const off = { lat: 44.9775, lng: -93.2270, accuracyMeters: 8 }; // about 120 m off
	follower.update(off, 0);
	follower.update({ ...off, lat: off.lat + 0.0001 }, 5_000);
	assert.equal(reroutes, 0);
	follower.update({ ...off, lat: off.lat + 0.0002 }, 10_000);
	assert.equal(reroutes, 1);
});
```

### 存储 {#storage-tests}

`createRouteStorage(backend)` 接受内存实现：

```ts no-check
const memory = new Map<string, string>();
const storage = createRouteStorage({ read: (k) => memory.get(k) ?? null, write: (k, v) => void memory.set(k, v) });
storage.setPreferences({ requireAccessible: true, allowFullExternalFallback: true });
assert.deepEqual(storage.load().preferences, { requireAccessible: true }); // fallback 不被保存
```

## 组件测试要点 {#component-tests}

- 用固定的 `PlannedRoute` JSON（从真实规划结果保存一份）作为夹具，不要每次都规划。
- 至少覆盖：加载中、数据加载失败、`no-route`（显示 `reasons`）、`invalid-input`（错误标在对应输入框）、成功（策略、距离、警告都显示）、`full-external-fallback`（醒目提示）。
- `CampusMap` 依赖 Leaflet 和浏览器布局；在 jsdom 中只检查它收到的 props，地图渲染放到 Playwright 中验证。

## 升级地图库时 {#upgrades}

1. 读新版本的 CHANGELOG 和 `DATA_SOURCES.md`。
2. 在 CI 中运行 `validateRouteData`，比较 `checked` 计数的变化。
3. 重新运行 project 的规划测试：建筑 ID、楼层、距离的断言可能需要更新（数据会变）。
4. 断言策略和类别，而不是精确距离；需要距离时用范围（例如 900–1100 m）。
5. 更新本文档中的版本号和实测数字。
