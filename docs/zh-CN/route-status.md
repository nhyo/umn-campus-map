---
title: 路线状态
description: 打包的状态快照、getRouteStatus、getRouteStatusFreshness、applyRouteStatuses、状态 Provider 和刷新调度。
sources:
  - src/lib/routing/status.ts
  - src/lib/routing/types.ts
---

# 路线状态

## 打包的状态不是实时状态 {#snapshot}

> [!WARNING]
> 0.8.0 的 `route-status.json` 有 1 175 条状态，**全部是 `open`**，来源都是项目规则 `project rule: every connection is open in both directions (no live status is used)`。UMN 没有公开的 Gopher Way 实时开放 / 关闭数据。所以每条路线都有 `assumed-open` 警告，project 不能把路线显示成“已确认开放”。

一条状态记录：

```json
{
	"targetType": "segment",
	"targetId": "routes:1",
	"segmentId": "routes:1",
	"status": "open",
	"reason": "project rule: every connection is open in both directions (no live status is used)",
	"source": "project rule: every connection is open in both directions (no live status is used)",
	"updatedAt": "2026-12-03T10:27:10.119Z"
}
```

`RouteStatus` 字段：`targetType`（`segment` / `vertical-connector` / `access-point`）、`targetId`、`segmentId?`、`status`（`open` / `closed` / `restricted` / `unknown`）、`restriction?`（`partial-closure` / `card` / `hours` / `other`）、`reason?`、`startsAt?`、`endsAt?`、`requiresCard?`、`accessible?`、`coveredFraction?`、`matchMethod?`、`matchConfidence?`、`needsManualReview?`、`source`、`sourceUrl?`、`sourceUpdatedAt?`、`updatedAt`（必需）。

## 读取状态 {#read}

```ts
import { getRouteStatus, getRouteStatusFreshness, loadRouteGraph } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
console.log(getRouteStatus(graph, 'routes:1')?.status); // 'open'
console.log(getRouteStatusFreshness(graph));
// { updatedAt: '2026-12-03T10:27:10.119Z', staleAfterSeconds: 604800, stale: false }
console.log(getRouteStatusFreshness(graph, new Date('2027-01-01T00:00:00Z')).stale); // true
```

- `getRouteStatus(graph, targetId)`：返回该目标的状态或 `undefined`。
- `getRouteStatusFreshness(graph, now = new Date())`：`updatedAt` 是 `manifest.sourceRetrievedAt`（或 `generatedAt`）与所有状态 `updatedAt` 中最晚的时间；`stale` 只比较 **manifest 的获取时间**与 `staleAfterSeconds`（0.8.0 为 604 800 秒 = 7 天）。

> [!NOTE]
> `stale` 不看远程状态的 `updatedAt`。也就是说，应用了新的远程状态后，只要打包数据超过 7 天，`stale` 仍然是 `true`，`planHybridRoute` 仍会加一条 `stale-status`（`info`）警告。project 如果接入了可靠的实时状态，可以根据自己的刷新时间判断是否显示这条警告。

## 应用状态 {#apply}

`applyRouteStatuses(graph, statuses)` 返回一张**新图**（原图不变；`statuses` 为空时直接返回原图）：

- `segment` 状态：改变该线段的所有边；
- `access-point` 状态：改变该入口节点相连的边（室外道路边除外）；
- `vertical-connector` 状态：改变经过其节点的边；
- 被改变的边：`status` 为新值，`temporarilyClosed` 为 `status === 'closed'`，`statusSource` 为 `'route status provider'`；
- `routeStatus` 列表中同一 `targetId` 的旧记录被替换。

```ts
import { applyRouteStatuses, loadRouteGraph, planHybridRoute } from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const closedGraph = applyRouteStatuses(graph, [
	{
		targetType: 'segment',
		targetId: 'differentLevel:7',
		segmentId: 'differentLevel:7',
		status: 'closed',
		reason: 'Construction',
		source: 'facilities feed',
		updatedAt: new Date().toISOString()
	}
]);

const route = await planHybridRoute({
	graph: closedGraph,
	origin: { buildingId: '01-165' },
	destination: { buildingId: '01-152' }
});
console.log(route.routeStrategy, Math.round(route.distanceMeters));
// gopher-way-with-outdoor-connector 474（不关闭时是 gopher-way-only 434）
```

实测：关闭 Keller Hall → Williamson Hall 纯 Gopher Way 路线经过的 `differentLevel:7` 后，规划器改走短距离室外连接（474.2 m）。设置 `avoidClosedSegments: false` 时，仍然走原路线（434 m），并带 `closed` 警告。

> [!IMPORTANT]
> `applyRouteStatuses` 会重建整张图（`buildRouteGraph`），对 45 000 条边需要一些时间。**不要在每次规划时调用**。

## 状态 Provider {#providers}

```ts
import {
	createFallbackRouteStatusProvider,
	createLocalRouteStatusProvider,
	createRemoteRouteStatusProvider,
	loadRouteGraph,
	type RouteStatus
} from 'umn-campus-map/routing';

const graph = await loadRouteGraph();
const remote = createRemoteRouteStatusProvider({
	providerId: 'project-status-api',
	endpoint: '/api/route-status', // project 自己的后端
	requestMapper: (request, endpoint) => ({
		url: request.buildingId ? `${endpoint}?building=${encodeURIComponent(request.buildingId)}` : endpoint
	}),
	responseMapper: (json) => json as RouteStatus[]
});
const status = createFallbackRouteStatusProvider([remote, createLocalRouteStatusProvider(graph)]);
console.log(status.id); // 'project-status-api>local-snapshot'
```

| 工厂 | 行为 |
|---|---|
| `createLocalRouteStatusProvider(graph)` | 返回打包快照（`id: 'local-snapshot'`），可按 `buildingId` / `segmentIds` 过滤 |
| `createRemoteRouteStatusProvider(options)` | `responseMapper` 必须返回数组；每项必须有 `updatedAt`，否则抛错 `<id>: status for <targetId> has no updatedAt`；空 `source` 用 `providerId` 填充 |
| `createFallbackRouteStatusProvider(providers)` | 依次尝试，返回第一个**成功**的结果（空数组也算成功）；全部失败时抛出 `no route status provider answered (…)` |

## 两种接入方式 {#integration}

### 方式 A：交给 planHybridRoute（简单） {#per-plan}

```ts no-check
const route = await planHybridRoute({ graph, origin, destination, providers: { routeStatus: status } });
```

每次规划都会调用 `getStatuses()` 并 `applyRouteStatuses()` 重建图。Provider 抛错时**不会失败**，而是用原图并加一条 `stale-status` 警告（`severity: 'warning'`），消息例如：

```text
Live status unavailable (timeout); using the bundled snapshot from 2026-12-03T10:27:10.119Z.
```

适合规划不频繁、状态接口很快的场景。

### 方式 B：定时刷新（推荐） {#scheduled}

project 按自己的节奏（例如每 5 分钟，或页面重新可见时）获取状态并应用，规划时传入已应用状态的图。下面是本站 `src/site/map/route-status.ts` 的简化版：

```ts
import {
	applyRouteStatuses,
	getRouteStatusFreshness,
	type RouteGraph,
	type RouteStatusProvider,
	type RouteWarning
} from 'umn-campus-map/routing';

export interface StatusRefresh {
	graph: RouteGraph;
	warning?: RouteWarning;
	providerId: string;
	refreshedAt: string;
}

export async function refreshRouteStatuses(base: RouteGraph, provider: RouteStatusProvider): Promise<StatusRefresh> {
	const refreshedAt = new Date().toISOString();
	try {
		const graph = applyRouteStatuses(base, await provider.getStatuses());
		const freshness = getRouteStatusFreshness(graph);
		return {
			graph,
			providerId: provider.id,
			refreshedAt,
			warning: freshness.stale
				? { code: 'stale-status', severity: 'info', message: `Status data is from ${freshness.updatedAt}.` }
				: undefined
		};
	} catch (error) {
		return {
			graph: base,
			providerId: provider.id,
			refreshedAt,
			warning: { code: 'stale-status', severity: 'warning', message: (error as Error).message, providerId: provider.id }
		};
	}
}
```

```ts no-check
let current = await refreshRouteStatuses(baseGraph, status);
setInterval(async () => {
	current = await refreshRouteStatuses(baseGraph, status); // 总是基于原始图，避免状态叠加
}, 5 * 60_000);
// 规划时：planHybridRoute({ graph: current.graph, … })，并把 current.warning 显示在路线旁边
```

> [!TIP]
> 每次刷新都从**原始图**（`baseGraph`）开始应用，而不是在上一次的结果上再应用：这样一个线段重新开放、远程不再返回它时，状态能恢复为快照值。

## 状态与 UI {#ui}

| 情况 | 显示 |
|---|---|
| 只有打包快照 | “开放状态未接入实时数据，按开放处理”（`assumed-open`） |
| 远程状态成功 | 显示状态更新时间；路线经过 `restricted` 时显示原因 |
| 远程状态失败 | “实时状态暂不可用，使用 {日期} 的快照”（`stale-status` warning） |
| 用户选择允许关闭线段 | 每个关闭段红色标出，并在摘要中提示 |
