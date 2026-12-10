<script lang="ts">
	import { BookOpen, ExternalLink } from '@lucide/svelte';
	import { resolve } from '$app/paths';
	import type { CampusMapIndex, GopherWayStatus } from '#lib';
	import { buildingInfo, buildingInfoSource } from '#lib/building-info.js';
	import { officialLinks, usesBundledData } from './config.js';

	let {
		status,
		index,
		dataConfigured
	}: { status: GopherWayStatus; index: CampusMapIndex | null; dataConfigured: boolean } = $props();

	const listed = $derived(index?.buildings.filter((building) => building.inCoverage) ?? []);
	const outside = $derived(index?.buildings.filter((building) => !building.inCoverage) ?? []);
	const withoutCode = $derived(listed.filter((building) => !building.code));
	const floorsWithoutPlan = $derived(
		listed.reduce(
			(count, building) =>
				count +
				building.floors.filter((floor) => !floor.hasOutline && floor.hallwayCount === 0).length,
			0
		)
	);
</script>

<section class="block" aria-labelledby="data-status">
	<h2 id="data-status">Data status</h2>
	{#if status === 'unconfigured'}
		<p class="note warn">
			Gopher Way data is not configured for this site, so only the campus base map is shown. Use
			the official Gopher Way map below for indoor routes.
		</p>
	{:else if status === 'loading'}
		<p class="note" aria-live="polite">Loading Gopher Way data…</p>
	{:else if status === 'error'}
		<p class="note warn" role="alert">
			The Gopher Way data could not be loaded. The base map still works; try again later or use
			the official map below.
		</p>
	{:else if index}
		<p class="note">
			{listed.length} buildings, {index.featureCounts.hallways} hallway areas,
			{index.featureCounts.routes} route lines and {index.featureCounts.differentLevel}
			different-level lines are loaded.
		</p>
	{/if}
</section>

<section class="block" aria-labelledby="legend-title">
	<h2 id="legend-title">Legend</h2>
	<ul class="legend">
		<li><span class="swatch area"></span>Connected building (Gopher Way mode)</li>
		<li><span class="swatch hallway"></span>Indoor hallway</li>
		<li><span class="swatch line"></span>Gopher Way route</li>
		<li><span class="swatch line dashed"></span>Different-level segment</li>
		<li><span class="swatch selected-area"></span>Selected building floor</li>
		<li><span class="swatch selected-line"></span>Selected segment</li>
	</ul>
</section>

<section class="block" aria-labelledby="coverage-title">
	<h2 id="coverage-title">Coverage</h2>
	<p>
		The map covers the whole Twin Cities campus: Minneapolis East Bank and West Bank, and St. Paul.
		Search lists the buildings of the loaded Gopher Way data whose footprint lies in that area.
	</p>
	{#if index && outside.length}
		<p>
			{outside.length} more buildings in the data lie outside the map area (for example
			{outside
				.slice(0, 2)
				.map((building) => building.name)
				.join(' and ')}) and are not listed.
		</p>
	{/if}
</section>

<section class="block" aria-labelledby="gaps-title">
	<h2 id="gaps-title">Known gaps</h2>
	<ul class="gaps">
		<li>
			Opening hours, entrances, detailed accessibility information and walking times are not
			shown here. Each building links to its official page for hours and access; check the
			official maps for the rest.
		</li>
		<li>
			Segments are shown one at a time. The data does not say which segments connect, so lines
			that cross on the map are not treated as connected.
		</li>
		{#if index}
			<li>
				{floorsWithoutPlan} building floors have route lines but no building outline or hallways
				in the data.
			</li>
			{#if withoutCode.length}
				<li>
					{withoutCode.length} buildings have no standard building/floor code and are matched by
					name: {withoutCode.map((building) => building.name).join(', ')}.
				</li>
			{/if}
		{/if}
		<li>Lengths are measured from the drawn lines and are approximate.</li>
		<li>The data is a snapshot and may differ from the current official map.</li>
	</ul>
</section>

<section class="block" aria-labelledby="docs-title">
	<h2 id="docs-title">Technical documentation</h2>
	<p class="small">
		How to use umn-campus-map in an app: data, routing API, Gopher Way-first planning,
		providers, device navigation, CampusMap props, errors and an interactive route demo.
	</p>
	<ul class="links">
		<li>
			<a href={resolve('/docs/[lang]/[...slug]', { lang: 'zh-CN', slug: '' })} data-sveltekit-reload lang="zh-CN">
				<BookOpen size={14} aria-hidden="true" />
				中文技术文档
			</a>
		</li>
		<li>
			<a href={resolve('/docs/[lang]/[...slug]', { lang: 'en-US', slug: '' })} data-sveltekit-reload>
				<BookOpen size={14} aria-hidden="true" />
				English documentation
			</a>
		</li>
	</ul>
</section>

<section class="block" aria-labelledby="sources-title">
	<h2 id="sources-title">Sources</h2>
	<p>
		This map is an example application of
		<a href="https://github.com/nhyo/campus-map-builder" target="_blank" rel="noreferrer"
			>campus-map-builder</a
		>. The builder processes UMN map snapshots into the generated display and routing data used
		 here; this site presents that result.
	</p>
	<ul class="links">
		<li>
			Base map:
			<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
				© OpenStreetMap contributors
			</a>
			(<a
				href="https://operations.osmfoundation.org/policies/tiles/"
				target="_blank"
				rel="noreferrer">tile usage policy</a
			>)
		</li>
		<li>
			Gopher Way layers: {#if !dataConfigured}not configured{:else if usesBundledData}the GeoJSON
				snapshot bundled with
				<a href="https://github.com/nhyo/umn-campus-map" target="_blank" rel="noreferrer"
					>umn-campus-map</a
				>{:else}GeoJSON files configured by the site operator{/if}, with fields
			<code>SITE_BUILDING_FLOOR</code>, <code>BLDG_NAME_LABEL</code> and <code>OBJECTID</code>
			(<a
				href="https://github.com/nhyo/umn-campus-map/blob/main/DATA_SOURCES.md"
				target="_blank"
				rel="noreferrer">data notes</a
			>).
		</li>
		<li>
			Building information ({buildingInfo.length} buildings: official name, abbreviation, address,
			type, year built, accessibility category, photo and official page): the
			<a href={buildingInfoSource.source} target="_blank" rel="noreferrer"
				>University of Minnesota building layer</a
			>
			behind campusmaps.umn.edu, retrieved {buildingInfoSource.retrievedAt}.
		</li>
	</ul>
	<h3>Official University of Minnesota maps</h3>
	<ul class="links">
		{#each officialLinks as link (link.href)}
			<li>
				<a href={link.href} target="_blank" rel="noreferrer">
					{link.label}
					<ExternalLink size={14} aria-hidden="true" />
				</a>
			</li>
		{/each}
	</ul>
	<p class="small">
		This site is an independent project and is not an official University of Minnesota service.
	</p>
</section>

<style>
	.block {
		display: grid;
		gap: 0.5rem;
	}

	h2 {
		margin: 0;
		font-size: 0.95rem;
	}

	h3 {
		margin: 0.25rem 0 0;
		font-size: 0.85rem;
	}

	p {
		margin: 0;
	}

	.note {
		padding: 0.6rem 0.75rem;
		border-radius: 0.6rem;
		background: #f6f2ee;
	}

	.note.warn {
		color: #7a0019;
		background: #fbecef;
	}

	ul {
		display: grid;
		gap: 0.4rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.gaps {
		padding-left: 1.1rem;
		list-style: disc;
	}

	.legend li {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.swatch {
		flex: none;
		width: 1.6rem;
		height: 0.85rem;
		border-radius: 0.2rem;
	}

	.area {
		border: 1px solid #f5a800;
		background: rgb(255 204 51 / 45%);
	}

	.hallway {
		border: 1px solid #8f8587;
		background: #fff;
	}

	.line,
	.selected-line {
		height: 0;
		border-top: 0.3rem solid #7a0019;
		border-radius: 999px;
	}

	.dashed {
		border-top-style: dashed;
	}

	.selected-area {
		border: 2px solid #7a0019;
		background: rgb(255 204 51 / 70%);
	}

	.selected-line {
		box-shadow: 0 0 0 0.25rem #ffcc33;
	}

	a {
		color: #7a0019;
		font-weight: 650;
	}

	.links a {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
	}

	code {
		font-size: 0.8em;
	}

	.small {
		color: #6b6164;
		font-size: 0.8rem;
	}
</style>
