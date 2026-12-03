<script lang="ts">
	import RouteDemo from '#site/components/RouteDemo.svelte';
	import PrevNext from '#site/docs/components/PrevNext.svelte';
	import { SITE_TITLE } from '#site/docs/i18n.js';
	import { SVELTE_PAGES } from '#site/docs/nav.js';

	let { data } = $props();
	const meta = $derived(SVELTE_PAGES.demo[data.lang]);
	const zh = $derived(data.lang === 'zh-CN');
</script>

<svelte:head>
	<title>{meta.title} · {SITE_TITLE}</title>
	<meta name="description" content={meta.description} />
</svelte:head>

<main id="content" class="content content-wide" tabindex="-1">
	<article>
		<div class="prose">
			<h1>{meta.title}</h1>
			<p>{meta.description}</p>
			{#if zh}
				<aside class="callout callout-warning" role="note">
					<p class="callout-title">警告</p>
					<p>
						Demo 只使用包内打包的数据：Gopher Way 路线图、OpenStreetMap 室外路网和打包状态快照。没有调用任何外部路线服务，也没有实时开放、施工或门禁状态。
						路线不是官方路线，不是无障碍或安全保证；时间是项目估算值。
					</p>
				</aside>
			{:else}
				<aside class="callout callout-warning" role="note">
					<p class="callout-title">Warning</p>
					<p>
						The demo uses only the data bundled with the package: the Gopher Way routing graph, the OpenStreetMap outdoor network and the bundled status snapshot. No external routing service is called and there is no live open, construction or door-access status.
						Routes are not official and are no accessibility or safety guarantee; times are project estimates.
					</p>
				</aside>
			{/if}
		</div>
		<RouteDemo lang={data.lang} />
		<div class="prose">
			{#if zh}
				<p>
					Demo 由文档推荐的 project 模块搭成：本仓库中的 <code>src/site/map/*.ts</code> 和 <code>src/site/components/*.svelte</code>（在 project 中对应 <code>src/lib/map/</code> 和 <code>src/lib/components/</code>），见
					<a href="{data.base}/docs/zh-CN/architecture">Project 架构</a>。
				</p>
			{:else}
				<p>
					The demo is built from the project modules these docs recommend: <code>src/site/map/*.ts</code> and <code>src/site/components/*.svelte</code> in this repository (<code>src/lib/map/</code> and <code>src/lib/components/</code> in a project); see
					<a href="{data.base}/docs/en-US/architecture">Project architecture</a>.
				</p>
			{/if}
		</div>
		<PrevNext lang={data.lang} base={data.base} previous={data.neighbours.previous} next={data.neighbours.next} />
	</article>
</main>
