---
title: CampusMap 集成
description: CampusMap 组件的全部 props 和回调、Gopher Way 图层、路线绘制、选择和一个完整的页面示例。
sources:
  - src/lib/CampusMap.svelte
  - src/lib/route-layer.ts
  - src/lib/types.ts
  - src/lib/gopher-way-data.ts
---

# CampusMap 集成

`CampusMap` 是 Svelte 5 组件，基于 Leaflet。它显示 OpenStreetMap 底图、四个 Gopher Way 图层、规划好的路线和设备位置。

## 导入 {#import}

```ts
import { CampusMap, type CampusMapIndex, type CampusMapProps } from 'umn-campus-map';
import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';

void [CampusMap, bundledGopherWaySources];
export type { CampusMapIndex, CampusMapProps };
```

- Leaflet 在 `onMount` 中动态导入，所以组件可以出现在 SSR 页面中；地图本身只在浏览器渲染。
- 组件导入了 `leaflet/dist/leaflet.css`，使用方不需要再导入。
- 父元素需要有高度：`variant="fill"` 时填满父元素；默认 `card` 是从 30rem 起的圆角卡片。

## Props {#props}

| Prop | 类型 | 默认 | 说明 |
|---|---|---|---|
| `gopherWaySources` | `GopherWaySources \| null` | `null` | 四个 Gopher Way GeoJSON 的 URL。不传时只有底图，Gopher Way 开关禁用（状态 `unconfigured`） |
| `toolbar` | `Snippet` | — | 渲染在地图卡片底部的工具栏 |
| `label` | `string` | `'UMN Twin Cities Gopher Way map'` | 地图区域的无障碍标签；中文页面应传中文 |
| `variant` | `'card' \| 'fill'` | `'card'` | 布局 |
| `showLegend` | `boolean` | `true` | Gopher Way 模式下显示图例 |
| `maxZoom` | `number` | `22` | 最大缩放级别（13–22）；超过 19 级时底图瓦片放大显示，Gopher Way 图形仍然清晰 |
| `selectable` | `boolean` | `false` | 允许点击建筑、走廊和路线来选择 |
| `gopherWayMode` | `boolean`（可绑定） | `false` | 是否显示 Gopher Way 图层 |
| `selectedBuildingId` | `string \| null`（可绑定） | `null` | 选中的建筑（`CampusBuilding.id`） |
| `selectedFloor` | `string \| null`（可绑定） | `null` | 选中建筑的楼层 |
| `selectedSegmentId` | `string \| null`（可绑定） | `null` | 选中的线段（`GopherWaySegment.id`，与路线数据的 `segmentId` 相同） |
| `focusPadding` | `MapPadding` | `{}` | 地图移动到选中对象时保留的像素边距，例如被侧边面板挡住的部分 |
| `plannedRoute` | `PlannedRoute \| null` | `null` | 要绘制的路线（`planHybridRoute` 的结果） |
| `routeAlternatives` | `PlannedRoute[]` | `[]` | 其他候选路线，灰色虚线画在下面 |
| `currentPosition` | `DevicePosition \| null` | `null` | 设备位置：圆点 + 精度圈 |
| `activeRouteEdgeIds` | `string[]` | `[]` | 高亮的路线边（例如当前步骤） |
| `showRouteInstructions` | `boolean` | `false` | 在地图上显示路线步骤列表（英文） |

## 回调 {#callbacks}

| 回调 | 参数 | 什么时候 |
|---|---|---|
| `onIndexReady` | `(index: CampusMapIndex) => void` | Gopher Way GeoJSON 加载并建立索引后调用一次。`index.buildings`（按名称排序）、`index.segments`、`index.featureCounts` |
| `onStatusChange` | `(status: GopherWayStatus) => void` | Gopher Way 数据状态变化：`unconfigured` / `loading` / `ready` / `error` |
| `onRouteEdgeClick` | `(edgeId, leg, legIndex) => void` | 点击路线线段 |
| `onRouteNodeClick` | `(nodeId) => void` | 点击路线标记（起点、终点、电梯、楼梯、门） |
| `onRouteRendered` | `(route: PlannedRoute \| null) => void` | `plannedRoute` 绘制完成（清除时为 `null`） |

## Gopher Way 图层数据 {#display-data}

`bundledGopherWaySources` 是包内四个文件的 URL：

| 键 | 文件 | 0.8.0 要素数 |
|---|---|---|
| `buildings` | `buildings.geojson` | 89（Polygon） |
| `hallways` | `hallways.geojson` | 845 |
| `routes` | `routes.geojson` | 121（LineString） |
| `differentLevel` | `different-level.geojson` | 27（跨楼层线段，虚线） |

这些是**显示数据**，和路线数据是两套文件。只显示地图、不规划路线时，不需要加载路线数据。

> [!NOTE]
> `types.ts` 中 `GopherWaySources` 的注释说数据“不随包提供，由 host app 提供”。这条注释已经过时：从 0.3.0 起数据随包提供（`umn-campus-map/gopher-way-data`）。如需自托管，把 `dist/data/gopher-way/` 下的四个文件复制到自己的静态目录，传入自己的 URL 即可。

## 路线绘制规则 {#route-drawing}

- 每个路线段按 `ROUTE_MODE_COLORS[leg.mode]` 着色；Gopher Way 段线宽 7，室外 6，其他 5。
- 起点 A、终点 B 标记；电梯、楼梯、门的图标。
- 状态为 `closed` 的线段用红色（`#d1001f`）标出。
- `plannedRoute` 变为新路线（`id` 不同）时，地图缩放到路线范围；同一路线不会反复缩放，用户可以自由平移。
- `plannedRoute` 设为 `null` 清除路线；没有 `plannedRoute` 时组件行为和不支持路线的旧版本完全一样。

## 完整页面示例 {#page-example}

一个 SvelteKit 页面：加载路线图、两个建筑选择、规划、在地图上显示，并处理加载和错误状态。

```svelte
<script lang="ts">
	import { onMount } from 'svelte';
	import { CampusMap, type CampusMapIndex } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import {
		loadRouteGraph,
		planHybridRoute,
		type PlannedRoute,
		type PlannedRouteLeg,
		type RouteGraph
	} from 'umn-campus-map/routing';

	let graph = $state.raw<RouteGraph | null>(null);
	let loadError = $state<string | null>(null);
	let originId = $state('01-050');
	let destinationId = $state('01-068');
	let route = $state.raw<PlannedRoute | null>(null);
	let planning = $state(false);
	let activeEdgeIds = $state<string[]>([]);
	let mapIndex = $state.raw<CampusMapIndex | null>(null);

	const buildings = $derived(
		(graph?.buildings ?? []).filter((b) => b.gopherWay || b.entranceNodeIds.length).toSorted((a, b) => a.name.localeCompare(b.name))
	);

	onMount(() => {
		loadRouteGraph()
			.then((loaded) => (graph = loaded))
			.catch(() => (loadError = '路线数据加载失败，请刷新重试。'));
	});

	async function plan() {
		if (!graph) return;
		planning = true;
		activeEdgeIds = [];
		try {
			route = await planHybridRoute({
				graph,
				origin: { buildingId: originId },
				destination: { buildingId: destinationId },
				allowFullExternalFallback: false
			});
		} finally {
			planning = false;
		}
	}

	function selectLeg(leg: PlannedRouteLeg) {
		activeEdgeIds = leg.edgeIds;
	}
</script>

<div class="layout">
	<aside>
		{#if loadError}
			<p role="alert">{loadError}</p>
		{:else if !graph}
			<p>正在加载路线数据……</p>
		{:else}
			<label>
				起点
				<select bind:value={originId}>
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}</option>
					{/each}
				</select>
			</label>
			<label>
				终点
				<select bind:value={destinationId}>
					{#each buildings as building (building.id)}
						<option value={building.id}>{building.name}</option>
					{/each}
				</select>
			</label>
			<button onclick={plan} disabled={planning}>{planning ? '规划中……' : '规划路线'}</button>
		{/if}

		{#if route?.status === 'success'}
			<p>{route.routeStrategy} · {Math.round(route.distanceMeters)} m</p>
			<ol>
				{#each route.legs as leg, i (i)}
					<li><button onclick={() => selectLeg(leg)}>{leg.mode} · {Math.round(leg.distanceMeters)} m</button></li>
				{/each}
			</ol>
			<p>警告：{route.warnings.map((w) => w.code).join(', ')}</p>
		{:else if route}
			<p role="alert">{route.error?.message}</p>
			<ul>
				{#each route.reasons ?? [] as reason (reason)}
					<li>{reason}</li>
				{/each}
			</ul>
		{/if}
		{#if mapIndex}<small>地图：{mapIndex.buildings.length} 栋 Gopher Way 建筑</small>{/if}
	</aside>

	<div class="map">
		<CampusMap
			variant="fill"
			label="UMN 校园地图"
			gopherWaySources={bundledGopherWaySources}
			gopherWayMode
			plannedRoute={route?.status === 'success' ? route : null}
			activeRouteEdgeIds={activeEdgeIds}
			focusPadding={{ left: 0 }}
			onIndexReady={(index) => (mapIndex = index)}
			onRouteEdgeClick={(_edgeId, leg) => selectLeg(leg)}
		/>
	</div>
</div>

<style>
	.layout {
		display: grid;
		grid-template-columns: 20rem 1fr;
		height: 100vh;
	}
	.map {
		min-height: 0;
	}
	@media (max-width: 800px) {
		.layout {
			grid-template-columns: 1fr;
			grid-template-rows: auto 60vh;
		}
	}
</style>
```

本站的 [路线 Demo](demo) 是这个例子的完整版：搜索、楼层、偏好、警告、设备定位和收藏。

## 选择和索引 {#selection}

- `selectable` 为 `true` 时，用户点击地图上的建筑、走廊或线段会更新绑定的 `selectedBuildingId` / `selectedFloor` / `selectedSegmentId`；地图点击时不会移动地图，外部修改这些值时地图会移到所选对象。
- `onIndexReady` 给出的 `CampusMapIndex` 可以传给 `createLocalBuildingSearchProvider(index, { graph })`，让搜索也覆盖地图索引中的建筑代码。
- `CampusBuilding.id` 与路线数据的 `buildingId` 使用同一套编码（`01-165`、`name:Graduate Hotel`）。

## 常见问题 {#faq}

| 问题 | 原因 / 处理 |
|---|---|
| 地图空白、高度为 0 | 父元素没有高度；`variant="fill"` 需要父元素有明确高度 |
| Gopher Way 开关是灰的 | 没有传 `gopherWaySources`，或加载失败（`onStatusChange` 收到 `error`） |
| 路线不显示 | 传入了失败的路线（`status !== 'success'`）；或者 `plannedRoute` 是同一个对象被修改了（应传新对象） |
| 地图在移动端被面板挡住 | 用 `focusPadding` |
| 底图瓦片加载慢或被拒 | 使用的是 OpenStreetMap 公共瓦片；0.9.0 没有修改瓦片地址的 prop |
