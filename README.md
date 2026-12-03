# umn-campus-map

**简体中文** | [English](README.en.md)

[![Release](https://img.shields.io/github/v/release/nhyo/umn-campus-map?sort=semver)](https://github.com/nhyo/umn-campus-map/releases/latest)
[![License: MIT](https://img.shields.io/github/license/nhyo/umn-campus-map)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/nhyo/umn-campus-map/total)](https://github.com/nhyo/umn-campus-map/releases)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Leaflet 1.9](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)](https://leafletjs.com/reference-1.9.4.html)

一个 Svelte 5 组件：在 Leaflet 地图上显示明尼苏达大学双城校区（UMN Twin Cities），
并提供可切换的 Gopher Way 图层（连通建筑、室内走廊、路线和跨楼层路段）及其图例。

本包**不含任何地图数据**。四个 Gopher Way GeoJSON 文件由宿主应用提供，再把它们的 URL
传给组件。

## 安装

本包以 GitHub Release 附件（tarball）的形式分发，没有发布到 npm 仓库。请固定版本安装：

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.1.1/umn-campus-map-0.1.1.tgz
```

同伴依赖（peer dependency）：`svelte@^5`。运行时依赖（`leaflet`、`@lucide/svelte`）会自动安装。

## 用法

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

### 参数

| 参数               | 类型               | 说明                                                                 |
| ------------------ | ------------------ | -------------------------------------------------------------------- |
| `gopherWaySources` | `GopherWaySources` | 必填。`buildings`、`hallways`、`routes`、`differentLevel` 四个 URL。 |
| `toolbar`          | `Snippet`          | 可选的底部工具栏。传入后图例会上移，为工具栏留出空间。               |
| `label`            | `string`           | 地图区域的无障碍标签。                                               |

URL 只在组件挂载时读取一次。

### 行为

- Leaflet 在组件挂载后才导入，因此组件可以安全地参与 SSR。
- 先在加载画面后显示普通 OpenStreetMap 底图；四个 GeoJSON 文件并行请求，Gopher Way
  图层在底图显示后才构建，之后每次切换都复用同一图层。
- 组件自带 Leaflet 样式表，无需额外导入 CSS。
- 窄屏下地图卡片高度为 `100dvh`；宽度达到 `30rem` 及以上时变为圆角卡片。

底图瓦片来自 OpenStreetMap，请遵守
[OSM 瓦片使用政策](https://operations.osmfoundation.org/policies/tiles/)。

## 开发

```sh
npm install
npm run dev        # 在 src/routes 中预览
npm run check      # svelte-check
npm run prepack    # svelte-package + publint -> dist/
npm pack           # -> umn-campus-map-<version>.tgz
```

如需在本地预览 Gopher Way 图层，请把 GeoJSON 文件复制到 `static/data/gopher-way/`。
该目录已被 git 忽略，也不会被打进安装包。

## 发布

1. 修改 `package.json` 中的 `version`。
2. 运行 `npm pack` 并检查文件列表。
3. 创建 GitHub Release `v<version>`，上传 `umn-campus-map-<version>.tgz` 作为附件。

## 许可证

[MIT](LICENSE)
