<script lang="ts">
	import { CampusMap, type GopherWaySources } from '#lib';

	// Local preview only. The GeoJSON files are not part of this repository:
	// copy them into static/data/gopher-way/ (ignored by git) to preview the layer.
	const gopherWaySources: GopherWaySources = {
		buildings: '/data/gopher-way/buildings.geojson',
		hallways: '/data/gopher-way/hallways.geojson',
		routes: '/data/gopher-way/routes.geojson',
		differentLevel: '/data/gopher-way/different-level.geojson'
	};
</script>

<svelte:head>
	<title>umn-campus-map preview</title>
</svelte:head>

<main>
	<CampusMap {gopherWaySources}>
		{#snippet toolbar()}
			<div class="demo-toolbar">Toolbar snippet</div>
		{/snippet}
	</CampusMap>
</main>

<style>
	:global(body) {
		margin: 0;
		font-family: system-ui, sans-serif;
	}

	main {
		max-width: 30rem;
		margin: 0 auto;
	}

	.demo-toolbar {
		padding: 1rem;
		border-radius: 1rem;
		color: #fff;
		background: rgb(122 0 25 / 94%);
		text-align: center;
		font-weight: 700;
	}
</style>
