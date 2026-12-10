---
title: 概述
description: umn-campus-map 0.8.0 的技术文档：Gopher Way 优先的校园步行路线、数据、API、限制和最小集成方案。
sources:
  - README.md
  - DATA_SOURCES.md
  - src/lib/routing.ts
---

# UMN-Campus-Map-Project-Integration-Technical-Documentation

[umn-campus-map](https://github.com/nhyo/umn-campus-map) **0.8.0** 是一个校园地图数据与步行路线库：打包了 UMN Twin Cities 的建筑、Gopher Way 和室外步行路网数据，提供搜索、路线规划、位置匹配和一个地图组件。本文档说明要引入哪些数据、调用哪些函数、怎样处理返回值，以及哪些事情要由使用它的应用自己负责。所有 API、字段和默认值都对照 `v0.8.0` 的源码和打包数据核对过；与 README 不一致的地方在相关页面里单独标出。

> [!WARNING]
> umn-campus-map 规划出的路线**不是官方路线**，**不是无障碍保证**，**不是安全保证**，也**不是实时门禁或施工系统**。时间是估算值。`unknown` 不等于可通行。界面必须把每条路线的 `warnings` 显示出来，详见 [错误、警告和限制](errors)。

## 适用范围 {#scope}

| 覆盖 | 不覆盖 |
|---|---|
| UMN Twin Cities：Minneapolis East Bank、West Bank（site `01`）和 St. Paul（site `02`） | 其他校区；校园外的城市导航 |
| 搜索可作为起终点的 304 栋建筑（其中 88 栋连着 Gopher Way） | 房间号、教室级别的室内导航 |
| 建筑、楼层（只限 Gopher Way 楼层）、入口、Gopher Way 节点、坐标作为端点 | GPS 自动判断楼层 |
| Gopher Way 优先；最近接入口加短距离地面步行；明确允许时才用完整室外路线 | 实时关闭、施工、门禁和开放时间 |
| 无障碍、避开楼梯、避开电梯、偏好室内、最长地面步行距离 | 无障碍认证；天气、交通 |
| 设备位置匹配、偏离路线检测、重新规划 | 后台持续导航、语音播报 |
| 收藏、历史、偏好、实时状态 Provider 的接口约定 | 账号系统和服务端存储（由应用实现） |

## 这套文档怎么读 {#how-to-read}

1. 先看 [快速开始](getting-started)：安装、导入入口、第一条路线。
2. 再看 [核心接口](core-api)：六个最常用接口的输入输出，以及一个可以直接复制使用的封装文件。
3. 需要完整的界面时看 [接入架构](architecture)：应用与地图库的职责边界，以及推荐的模块划分。
4. 页面开发时查 [Gopher Way 优先混合路线](hybrid-routing)、[路线结果和地图展示](route-results)、[CampusMap 集成](campus-map)。
5. 上线前对照 [错误、警告和限制](errors)、[测试策略](testing) 和 [上线检查清单](checklist)。
6. 想先看效果：打开 [路线规划交互 Demo](demo)，它完全使用包内数据，不需要任何 API Key。

## 中文 / English 语言切换 {#language}

- 页面顶部右侧的 **中文 / English** 按钮切换语言。中文路径 `/docs/zh-CN/...` 和英文路径 `/docs/en-US/...` 一一对应。
- 切换时保留当前页面、当前章节（锚点）和打开着的搜索词（`?q=`）。
- 选择会记在 `localStorage` 和名为 `docs-lang` 的 cookie 中；打开 `/docs` 时自动进入上次使用的语言，刷新后语言不变。
- 中文和英文是两套独立编写的 Markdown 源文件（`docs/zh-CN/*.md` 与 `docs/en-US/*.md`），不依赖浏览器自动翻译。函数名、类型名、字段名、代码和命令在两种语言中保持原样。
- 某个页面只有一种语言时，侧边栏会标出，页面顶部显示“此页面尚未翻译”，并显示另一种语言的原文。

## 一句话架构 {#at-a-glance}

```mermaid
flowchart LR
  subgraph P[你的应用]
    UI[页面与组件] --> M[src/lib/map/*]
  end
  subgraph L[umn-campus-map 0.8.0]
    R[umn-campus-map/routing] --> D[(打包路线数据)]
    C[CampusMap 组件]
    G[umn-campus-map/gopher-way-data] --> GD[(Gopher Way 图层)]
  end
  M --> R
  UI --> C
  C --> G
  M -. 可选 .-> S[你的后端代理] -. API Key .-> X[外部路线/搜索/状态服务]
```

## 最小集成方案 {#minimal-integration}

只用包内数据、不接任何外部服务时，需要的代码只有下面这些。每个接口的输入和输出见 [核心接口](core-api)，完整示例见 [端到端示例](examples)。

```ts
import { getRouteInstructions, loadRouteGraph, planHybridRoute, type RouteGraph } from 'umn-campus-map/routing';

// 1. 整个页面会话只加载一次路线图；加载失败时清掉缓存，下次调用重试。
let graphPromise: Promise<RouteGraph> | null = null;
export const getGraph = () =>
	(graphPromise ??= loadRouteGraph().catch((error: unknown) => {
		graphPromise = null;
		throw error;
	}));

// 2. 规划：Gopher Way 优先，短距离地面连接，默认不允许完整室外 fallback。
export async function planBetween(originBuildingId: string, destinationBuildingId: string) {
	const graph = await getGraph();
	const route = await planHybridRoute({
		graph,
		origin: { buildingId: originBuildingId },
		destination: { buildingId: destinationBuildingId },
		allowFullExternalFallback: false
	});
	if (route.status !== 'success') {
		// 3. 没有路线：显示 route.error 和 route.reasons，而不是空白地图。
		return { ok: false as const, message: route.error?.message ?? 'No route', reasons: route.reasons ?? [] };
	}
	// 4. 有路线：显示策略、距离、警告和说明；把 route 交给 <CampusMap plannedRoute={route} />。
	return { ok: true as const, route, lines: getRouteInstructions(route) };
}
```

```svelte
<script lang="ts">
	import { CampusMap } from 'umn-campus-map';
	import { bundledGopherWaySources } from 'umn-campus-map/gopher-way-data';
	import type { PlannedRoute } from 'umn-campus-map/routing';

	let { route = null }: { route?: PlannedRoute | null } = $props();
</script>

<div style="height: 70vh">
	<CampusMap variant="fill" gopherWaySources={bundledGopherWaySources} gopherWayMode plannedRoute={route} />
</div>
```

## 版本 {#versions}

| 内容 | 值 |
|---|---|
| 地图库 | `umn-campus-map@0.15.1`（Git 标签 `v0.15.1`） |
| 路线数据 | `manifest.json` 的 `version: 1.0.0`，`generatedAt: 2026-12-03T10:27:10.119Z` |
| 文档 | 与地图库同一版本，随网站一起发布 |

页面顶部的版本按钮显示同样的信息，数值在构建时从本仓库的 `package.json` 和 `src/lib/data/routing/manifest.json` 读取。每个页面底部的“对应源码”链接指向 GitHub 上 `v0.8.0` 标签的文件。
