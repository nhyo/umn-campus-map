# umn-campus-map

**简体中文** | [English](README.en.md) | [在线地图](https://umn-campus-map.vercel.app/) | [技术文档](https://umn-campus-map.vercel.app/docs/zh-CN)

> **[在线地图](https://umn-campus-map.vercel.app/)**：打开即可使用的 UMN Campus Explorer，可以搜索建筑、选择楼层、点选 Gopher Way 通道、规划路线。

[![Release](https://img.shields.io/github/v/release/nhyo/umn-campus-map?sort=semver)](https://github.com/nhyo/umn-campus-map/releases/latest)
[![License: MIT](https://img.shields.io/github/license/nhyo/umn-campus-map)](LICENSE)
[![Downloads](https://img.shields.io/github/downloads/nhyo/umn-campus-map/total)](https://github.com/nhyo/umn-campus-map/releases)
[![Svelte 5](https://img.shields.io/badge/Svelte-5-FF3E00?logo=svelte&logoColor=white)](https://svelte.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-types%20included-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Leaflet 1.9](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet&logoColor=white)](https://leafletjs.com/reference-1.9.4.html)

明尼苏达大学双城校区的地图组件和步行路线库，以及基于它的在线地图示例。

本仓库是 [`campus-map-builder`](https://github.com/nhyo/campus-map-builder) 的一个实际数据应用示例：builder 从 UMN 官方地图服务和 OpenStreetMap 抓取原始数据，按 UMN preset 处理并生成标准化的显示数据和路线数据；本项目使用这些生成后的数据，通过组件和在线地图将结果呈现出来。

- **`CampusMap` 组件**（Svelte 5 + Leaflet）：校园地图，可切换的 Gopher Way 图层，选择建筑、楼层和通道，显示路线和设备位置。
- **附带的生成数据**：Gopher Way 图层、建筑基础信息、路线数据（室内路网、入口、电梯和楼梯、OpenStreetMap 室外路网），原始来源是 UMN 官方 ArcGIS 图层和 OpenStreetMap，处理流程由 [`campus-map-builder`](https://github.com/nhyo/campus-map-builder) 完成。
- **路线规划**：Gopher Way 优先的混合路线、建筑搜索、位置匹配、开放状态，可接入外部服务。
- **数据格式规范**：也可以用符合规范的其他园区数据。
- **UMN Campus Explorer**（`src/routes`）：在线地图和技术文档网站。

## 文档

- [中文技术文档](https://umn-campus-map.vercel.app/docs/zh-CN)、[English Documentation](https://umn-campus-map.vercel.app/docs/en-US)：安装、全部 API、数据、路线规划、地图组件、错误和限制、示例。
- [数据来源与覆盖说明](DATA_SOURCES.md)
- [数据生成与交接说明](https://github.com/nhyo/campus-map-builder)

## 安装

本包以 GitHub Release 附件的形式分发，没有发布到 npm 仓库：

```sh
npm install https://github.com/nhyo/umn-campus-map/releases/download/v0.15.1/umn-campus-map-0.15.1.tgz
```

需要 `svelte@^5`。

## 快速开始

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import { planHybridRoute, type PlannedRoute } from 'umn-campus-map/routing';

	let route = $state<PlannedRoute | null>(null);

	async function plan() {
		const result = await planHybridRoute({
			origin: { buildingId: '01-165', floor: '04' }, // Keller Hall 4 楼
			destination: { buildingId: '01-068' } // Centennial Hall
		});
		route = result.status === 'success' ? result : null;
	}
</script>

<button onclick={plan}>规划路线</button>
<CampusMap gopherWaySources={bundledGopherWaySources} plannedRoute={route} showRouteInstructions />
```

更多用法见[快速开始](https://umn-campus-map.vercel.app/docs/zh-CN/getting-started)、[CampusMap 集成](https://umn-campus-map.vercel.app/docs/zh-CN/campus-map)和[混合路线规划](https://umn-campus-map.vercel.app/docs/zh-CN/hybrid-routing)。

> 这不是官方路线：很多室内连接是推断的，开放状态和无障碍情况大多未知。路线结果里的 `warnings` 必须显示给用户。

## 使用 AI

用 AI 编程工具接入或开发本库时，直接让它读 [`AI.md`](AI.md) 就行。这个文件专门写给 AI 看，用法、全部导出、示例、仓库说明和类型声明都在里面。同一个文件也在这两处：

- 安装本包后：`node_modules/umn-campus-map/AI.md`
- 网站上：https://umn-campus-map.vercel.app/AI.md

## 开发

```sh
npm install
npm run dev        # 在线地图和文档，http://localhost:5173/
npm run check      # 类型检查
npm test           # 路线测试（Node 22.18+ / 23.6+）
npm run build      # 构建网站并打包组件
npm pack           # -> umn-campus-map-<version>.tgz
```

全部命令、数据更新和发布步骤见[文档站点](https://umn-campus-map.vercel.app/docs/zh-CN/docs-site)和 [`ai/repo.yaml`](ai/repo.yaml)。

## 许可证

代码采用 [MIT](LICENSE) 许可。附带的地图数据说明见 [DATA_SOURCES.md](DATA_SOURCES.md)。
