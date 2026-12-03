# umn-campus-map

**简体中文** | [English](README.en.md) | [在线地图](https://umn-campus-map.vercel.app/)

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

## 安装组件

本包以 GitHub Release 附件（tarball）的形式分发，没有发布到 npm 仓库。请固定版本安装：

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.5.0/umn-campus-map-0.5.0.tgz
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

`planRoute` 用 Dijkstra 求代价最小的路线（默认按估算时间，`optimize: 'distance'` 按距离）。
关闭的路段永远不用；受限（部分关闭）路段和 `unknown` 占位连接默认不用；可以给 `inferred` 连接、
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
  `reasons` 中说明。无障碍、门禁和方向没有数据时都是 `unknown`，不会默认为可通行。
- 还导出 `loadRouteData()`、`parseRouteData()`、`parseOutdoorNetwork()`、`decodePolyline()`、
  `buildRouteGraph()`、`isOutdoorEdge()`、`reachableFrom()`、
  `validateRouteData()`、`bundledRouteDataSources` 和全部类型（`RouteNode`、`RouteEdge`、
  `AccessPointProperties`、`VerticalConnectorProperties`、`SegmentAttributes`、`RouteStatus`、
  `RouteDataManifest` 等）。
- 还没有路线规划的界面。

### 使用自己的数据（与 0.1.x 相同）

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
| `selectable`         | `boolean`                         | 是否允许点按建筑、走廊和路线进行选择，默认 `false`。                     |
| `gopherWayMode`      | `boolean`（可绑定）               | Gopher Way 模式开关。                                                    |
| `selectedBuildingId` | `string \| null`（可绑定）        | 当前建筑的 `CampusBuilding.id`。                                         |
| `selectedFloor`      | `string \| null`（可绑定）        | 当前楼层代码，例如 `04`、`0B`。                                          |
| `selectedSegmentId`  | `string \| null`（可绑定）        | 当前通道的 `GopherWaySegment.id`，例如 `routes:60`。                     |
| `focusPadding`       | `MapPadding`                      | 地图移到选中项时需要避开的区域（像素），例如被底部面板遮挡的高度。       |
| `onIndexReady`       | `(index: CampusMapIndex) => void` | 数据加载并建立索引后调用一次。                                           |
| `onStatusChange`     | `(status: GopherWayStatus) => void` | 数据状态变化时调用：`unconfigured`、`loading`、`ready`、`error`。      |

导出的类型：`CampusMapProps`、`GopherWaySources`、`GopherWayStatus`、`CampusMapIndex`、
`CampusBuilding`、`CampusFloor`、`GopherWaySegment`、`GopherWaySegmentLayer`、`MapPadding`；
另导出 `floorLabel()` 和常量 `UNSPECIFIED_FLOOR`。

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
- 图例、覆盖范围、已知缺失项、数据来源和 UMN 官方地图链接。

## 开发

```sh
npm run dev        # 独立站 / 组件预览
npm run check      # svelte-check
npm run build      # 构建独立站并打包组件
npm run prepack    # svelte-package + publint -> dist/
npm pack           # -> umn-campus-map-<version>.tgz
npm run data:buildings   # 从 UMN 建筑图层重新抓取建筑基础信息
npm run data:routing:fetch      # 抓取路线数据所需的官方 ArcGIS 图层 -> data/sources/arcgis/
npm run data:routing:osm        # 抓取 OpenStreetMap 室外道路和入口 -> data/sources/osm/
npm run data:routing:build      # 生成 src/lib/data/routing/
npm run data:routing:validate   # 校验路线数据（需要 Node 22.18+ / 23.6+）
```

## 发布

1. 修改 `package.json` 中的 `version`。
2. 运行 `npm pack` 并检查文件列表。
3. 创建 GitHub Release `v<version>`，上传 `umn-campus-map-<version>.tgz` 作为附件。

## 许可证

代码采用 [MIT](LICENSE) 许可。附带的地图数据说明见 [DATA_SOURCES.md](DATA_SOURCES.md)。
