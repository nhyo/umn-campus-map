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
| `showZoomControls` | `boolean` | `true` | 显示放大、缩小按钮 |
| `showModeToggle` | `boolean` | `true` | 显示切换校园地图和 Gopher Way 地图的按钮；隐藏后仍可用 `bind:gopherWayMode` 切换 |
| `showModeBadge` | `boolean` | `true` | Gopher Way 模式下显示“Gopher Way mode”标签 |
| `networkName` | `string` | `'Gopher Way'` | 内置文字里通道网络的名称，例如别的学校的连廊或地下通道。可以随时修改 |
| `labels` | `CampusMapLabelOverrides` | 英文 | 地图上的文字，可以只传一部分，其余保持英文；传 `CAMPUS_MAP_LABELS_ZH_CN` 即为中文。可以随时修改 |
| `theme` | `CampusMapThemeOverrides` | UMN 酒红和金色 | 控件和地图图形的颜色，可以只传一部分。可以随时修改 |
| `maxZoom` | `number` | `22` | 最大缩放级别（`minZoom`–22）；超过 `maxNativeZoom` 时底图瓦片放大显示，Gopher Way 图形仍然清晰。可以随时修改 |
| `tileUrl` | `string` | OSM 公共瓦片 | 底图瓦片地址模板。OSM 公共瓦片有使用政策，正式部署应换成自己的瓦片服务 |
| `tileAttribution` | `string` | 默认瓦片时是 OSM 署名，自定义瓦片时为空 | 底图署名（HTML）。换瓦片时要写上服务商要求的署名 |
| `maxNativeZoom` | `number` | `19` | 瓦片服务实际提供的最高级别；更高的级别把这一级的瓦片放大显示 |
| `bounds` | `MapBounds \| null` | UMN 双城校区 | 地图能移动的范围 `[西南角, 东北角]`；中心点在范围外的建筑，在索引里标记为 `inCoverage: false`。`null` 表示不限制 |
| `center` | `LatLngTuple` | `[44.974, -93.234]` | 初始中心点 `[纬度, 经度]` |
| `initialZoom` | `number` | `16` | 初始缩放级别 |
| `minZoom` | `number` | `13` | 最小缩放级别（0–22） |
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
| `showRouteInstructions` | `boolean` | `false` | 在地图上显示路线步骤列表。标题、长度和每步的说明都按 `labels` 显示（说明由 `leg.directions` 生成；没有 `directions` 的段显示英文 `leg.instructions`）。找不到路线时的原因和错误也按 `labels` 显示 |

`tileUrl`、`tileAttribution`、`maxNativeZoom`、`bounds`、`center`、`initialZoom` 和 `minZoom` 只在地图创建时读取一次，之后修改要重新挂载组件（例如放进 `{#key}`）。不合法的值（例如超出范围的坐标）会退回默认值。

## 回调 {#callbacks}

| 回调 | 参数 | 什么时候 |
|---|---|---|
| `onIndexReady` | `(index: CampusMapIndex) => void` | Gopher Way GeoJSON 加载并建立索引后调用一次。`index.buildings`（按名称排序）、`index.segments`、`index.featureCounts` |
| `onStatusChange` | `(status: GopherWayStatus) => void` | Gopher Way 数据状态变化：`unconfigured` / `loading` / `ready` / `error` |
| `onRouteEdgeClick` | `(edgeId, leg, legIndex) => void` | 点击路线线段 |
| `onRouteNodeClick` | `(nodeId) => void` | 点击路线标记（起点、终点、电梯、楼梯、门） |
| `onRouteRendered` | `(route: PlannedRoute \| null) => void` | `plannedRoute` 绘制完成（清除时为 `null`） |
| `onMapReady` | `(context: CampusMapReadyContext) => void \| (() => void)` | Leaflet 地图创建后、Gopher Way 数据加载前调用一次。`context` 里有 `map`、`leaflet` 和 `baseLayer`，可以加自己的图层、控件和事件；返回的函数在组件销毁时调用。不要对 `map` 调用 `remove()`，地图由组件管理 |

## 底图、范围和地图实例 {#map-setup}

`CampusMap` 默认显示 UMN 双城校区和 OpenStreetMap 公共瓦片。换成自己的瓦片服务、改变地图范围，或者在地图上加自己的图层和控件，都不需要修改地图库：

```svelte
<script lang="ts">
	import { CampusMap, type CampusMapReadyContext } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';

	// Keep the template in a string: in markup, {z} would be a Svelte expression.
	const tiles = 'https://tiles.example.edu/{z}/{x}/{y}.png';

	// Add a scale bar; the returned function removes it when the map goes.
	function addScaleBar({ map, leaflet }: CampusMapReadyContext) {
		const scale = leaflet.control.scale({ imperial: false }).addTo(map);
		return () => scale.remove();
	}
</script>

<CampusMap
	gopherWaySources={bundledGopherWaySources}
	tileUrl={tiles}
	tileAttribution="&copy; Example Tiles"
	maxNativeZoom={20}
	bounds={[
		[44.958, -93.262],
		[44.996, -93.16]
	]}
	center={[44.974, -93.234]}
	initialZoom={16}
	minZoom={13}
	onMapReady={addScaleBar}
/>
```

- `onMapReady` 拿到的是真正的 Leaflet 地图，可以使用 Leaflet 的全部接口。内置图层放在名字以 `campus` 开头的 pane 里，自己的图层不要使用这些 pane。
- 瓦片地址里的 `{z}`、`{x}`、`{y}` 在 Svelte 标记里会被当成表达式，所以要先放进字符串变量，再写 `tileUrl={tiles}`。
- 回调里抛出的错误只会打印到控制台，不会影响地图本身。
- 只想限制最大缩放时用 `maxZoom` 就够了，不需要 `onMapReady`。

## 控件、文字和颜色 {#look}

内置控件可以分别隐藏，地图上的文字和颜色也可以替换，用来适配其他语言和其他学校的配色：

```svelte
<script lang="ts">
	import { CAMPUS_MAP_LABELS_ZH_CN, CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
</script>

<CampusMap
	gopherWaySources={bundledGopherWaySources}
	labels={CAMPUS_MAP_LABELS_ZH_CN}
	theme={{ primary: '#003366', accent: '#ffb81c', buildingOutline: '#d99a00' }}
	showZoomControls={false}
	showModeBadge={false}
	gopherWayMode
/>
```

- `labels` 可以只传要改的部分，例如 `{ zoomIn: '…' }`；`routeModes` 和 `transitions` 里也可以只传几项。带参数的文字是函数，例如 `routeSummary(meters, minutes)`。完整的键见 `CampusMapLabels` 类型。
- `CAMPUS_MAP_LABELS_ZH_CN` 是内置的简体中文文字；只想改其中几项时，展开它再覆盖：`{ ...CAMPUS_MAP_LABELS_ZH_CN, zoomIn: '…' }`。
- 路线步骤、找不到路线的原因和错误由这几组键生成：`directions`（每种步骤 `kind` 一个函数 `(d, labels) => string`）、`failureReasons`（每种原因一个函数）、`routeErrors`（每个错误代码一个函数 `(params, labels) => string`）、`endpointNames`（`origin`、`destination`、`waypoint(i)`）和 `errorAt(endpoint, text)`（拼出“起点：…”）。它们也可以只传几项，其余用英文补上，例如：

```ts
import { CAMPUS_MAP_LABELS_ZH_CN, type CampusMapLabelOverrides } from 'umn-campus-map';

const labels: CampusMapLabelOverrides = {
	...CAMPUS_MAP_LABELS_ZH_CN,
	directions: {
		'take-elevator': (d, l) => `Lift: ${d.fromFloor ? l.floor(d.fromFloor) : l.floorUnknown} → ${d.toFloor ? l.floor(d.toFloor) : l.floorUnknown}`
	}
};
```

  英文默认值就是库自己的 `instructions` / `reasons` / `error.message`。数据和字段见 [路线结果：结构化步骤](route-results#directions)；在地图外生成同样的文字用 [directionText 等函数](api#label-text)。
- `theme` 的键：`primary`（按钮、标签、Gopher Way 路线、选中轮廓）、`onPrimary`（`primary` 上的文字）、`accent`（相连建筑、选中高亮）、`buildingOutline`、`hallwayFill`、`hallwayOutline` 和 `routeModes`（各类路线段的颜色）。只改 `primary` 时，Gopher Way 路线段也跟着变，除非另外给了 `routeModes['gopher-way']`。
- 颜色同时以 CSS 变量提供：`--campus-primary`、`--campus-on-primary`、`--campus-accent` 等，写在地图根元素上，`toolbar` 里的内容也可以使用。
- `labels` 和 `theme` 改变时，地图上的文字、Gopher Way 图层、选中高亮和路线都会立即更新。
- `networkName` 把内置文字（包括 `labels` 传入的文字）里的 “Gopher Way” 换成别的名称，例如 `networkName="Skyway"` 时按钮是 “Show Skyway map”。数据里的名称见 `manifest.network.name`（[数据格式规范](data-spec#routing)），可以用 `networkNameOf(data)` 取出再传给地图。
- 地图区域本身的无障碍名称仍由 `label` 设置。

## Gopher Way 图层数据 {#display-data}

`bundledGopherWaySources` 是包内四个文件的 URL：

| 键 | 文件 | 0.15.1 要素数 |
|---|---|---|
| `buildings` | `buildings.geojson` | 89（Polygon） |
| `hallways` | `hallways.geojson` | 845 |
| `routes` | `routes.geojson` | 121（LineString） |
| `differentLevel` | `different-level.geojson` | 27（跨楼层线段，虚线） |

这些是**显示数据**，和路线数据是两套文件。只显示地图、不规划路线时，不需要加载路线数据。

> [!NOTE]
> `types.ts` 中 `GopherWaySources` 的注释说数据“不随包提供，由 host app 提供”。这条注释已经过时：从 0.3.0 起数据随包提供（`umn-campus-map/gopher-way-data`）。如需自托管，把 `dist/data/gopher-way/` 下的四个文件复制到自己的静态目录，传入自己的 URL 即可。

## 路线绘制规则 {#route-drawing}

- 每个路线段按 `theme.routeModes[leg.mode]` 着色（默认即 `ROUTE_MODE_COLORS`）；Gopher Way 段线宽 7，室外 6，其他 5。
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
| 底图瓦片加载慢或被拒 | 默认使用 OpenStreetMap 公共瓦片；用 `tileUrl` 和 `tileAttribution` 换成自己的瓦片服务，见[底图、范围和地图实例](#map-setup) |
