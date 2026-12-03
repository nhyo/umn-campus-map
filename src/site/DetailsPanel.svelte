<script lang="ts">
	import { ExternalLink, X } from '@lucide/svelte';
	import type { CampusBuilding, GopherWaySegment } from '#lib';
	import { buildingInfoSource, formatAddress, getBuildingInfo } from '#lib/building-info.js';
	import { formatLength, LAYER_FILES, LAYER_LABELS } from './config.js';

	let {
		building,
		segmentsById,
		selectedFloor = $bindable(),
		selectedSegmentId = $bindable(),
		onClose
	}: {
		building: CampusBuilding;
		segmentsById: Map<string, GopherWaySegment>;
		selectedFloor: string | null;
		selectedSegmentId: string | null;
		onClose: () => void;
	} = $props();

	const floor = $derived(building.floors.find((entry) => entry.code === selectedFloor));
	const floorSegments = $derived(
		(floor?.segmentIds ?? [])
			.map((id) => segmentsById.get(id))
			.filter((segment): segment is GopherWaySegment => !!segment)
	);
	const segment = $derived(selectedSegmentId ? segmentsById.get(selectedSegmentId) : undefined);
	const hasPlan = $derived(!!floor && (floor.hasOutline || floor.hallwayCount > 0));
	const info = $derived(getBuildingInfo(building.code));
	const address = $derived(formatAddress(info));
	let photoFailed = $state(false);
	$effect(() => {
		void info?.photoUrl;
		photoFailed = false;
	});
	const totalSegments = $derived(
		building.floors.reduce((count, entry) => count + entry.segmentIds.length, 0)
	);
</script>

<article class="details" aria-labelledby="building-name">
	<header>
		<div>
			<h2 id="building-name">{building.name}</h2>
			<p class="meta">
				{building.floors.length}
				{building.floors.length === 1 ? 'floor' : 'floors'} in the data · {totalSegments} Gopher Way
				{totalSegments === 1 ? 'segment' : 'segments'}
				{#if building.code}· data ID {building.code}{/if}
			</p>
		</div>
		<button type="button" class="icon" onclick={onClose} aria-label="Clear selection">
			<X size={20} />
		</button>
	</header>

	{#if info}
		<section class="info" aria-labelledby="info-title">
			<h3 id="info-title" class="visually-hidden">Building information</h3>
			<div class="info-body">
				{#if info.photoUrl && !photoFailed}
					<img
						class="photo"
						src={info.photoUrl}
						alt={`Exterior of ${info.name ?? building.name}`}
						loading="lazy"
						referrerpolicy="no-referrer"
						onerror={() => (photoFailed = true)}
					/>
				{/if}
				<dl>
					{#if info.officialName && info.officialName !== building.name}
						<div class="wide"><dt>Official name</dt><dd>{info.officialName}</dd></div>
					{/if}
					{#if info.abbreviation}
						<div><dt>Abbreviation</dt><dd>{info.abbreviation}</dd></div>
					{/if}
					{#if address}
						<div class="wide"><dt>Address</dt><dd>{address}</dd></div>
					{/if}
					{#if info.buildingType}
						<div><dt>Type</dt><dd>{info.buildingType}</dd></div>
					{/if}
					{#if info.yearBuilt}
						<div><dt>Built</dt><dd>{info.yearBuilt}</dd></div>
					{/if}
					{#if info.accessibility}
						<div><dt>Accessibility</dt><dd>{info.accessibility}</dd></div>
					{/if}
				</dl>
			</div>
			{#if info.detailPageUrl}
				<a class="official" href={info.detailPageUrl} target="_blank" rel="noreferrer">
					Hours, access and accessibility on the official building page
					<ExternalLink size={14} aria-hidden="true" />
				</a>
			{/if}
			<p class="source">
				Building information from the University of Minnesota building layer, retrieved
				{buildingInfoSource.retrievedAt}.
			</p>
		</section>
	{/if}

	<fieldset class="floors">
		<legend>Floor</legend>
		<div class="chips">
			{#each building.floors as entry (entry.code)}
				<button
					type="button"
					class="chip"
					class:no-plan={!entry.hasOutline && entry.hallwayCount === 0}
					aria-pressed={entry.code === selectedFloor}
					onclick={() => {
						selectedFloor = entry.code;
						selectedSegmentId = null;
					}}
				>
					{entry.label}
				</button>
			{/each}
		</div>
	</fieldset>

	{#if floor}
		<dl class="facts">
			<div>
				<dt>Building outline</dt>
				<dd>{floor.hasOutline ? 'Yes' : 'Not in the data'}</dd>
			</div>
			<div>
				<dt>Hallway areas</dt>
				<dd>{floor.hallwayCount}</dd>
			</div>
			<div>
				<dt>Segments</dt>
				<dd>{floor.segmentIds.length}</dd>
			</div>
		</dl>

		{#if !hasPlan}
			<p class="note">
				There is no floor plan for {floor.label} in the data. Only the Gopher Way segments
				recorded on this floor are shown.
			</p>
		{/if}

		<section aria-labelledby="segments-title">
			<h3 id="segments-title">Gopher Way segments on {floor.label}</h3>
			{#if floorSegments.length}
				<ul class="segments">
					{#each floorSegments as item (item.id)}
						<li>
							<button
								type="button"
								class="segment"
								aria-pressed={item.id === selectedSegmentId}
								onclick={() => (selectedSegmentId = item.id === selectedSegmentId ? null : item.id)}
							>
								<span class="swatch" class:dashed={item.layer === 'differentLevel'}></span>
								<span>{LAYER_LABELS[item.layer]}</span>
								<span class="len">≈ {formatLength(item.lengthMeters)}</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="muted">No Gopher Way segments are recorded on this floor.</p>
			{/if}
		</section>
	{/if}

	{#if segment}
		<section class="segment-details" aria-labelledby="segment-title" aria-live="polite">
			<h3 id="segment-title">Segment details</h3>
			<dl>
				<div><dt>Building</dt><dd>{segment.buildingName}</dd></div>
				<div><dt>Floor</dt><dd>{floor?.label ?? segment.floor}</dd></div>
				<div><dt>Type</dt><dd>{LAYER_LABELS[segment.layer]}</dd></div>
				<div><dt>Length</dt><dd>≈ {formatLength(segment.lengthMeters)} (measured from the line)</dd></div>
				<div>
					<dt>Source</dt>
					<dd>
						<code>{LAYER_FILES[segment.layer]}</code>, OBJECTID {segment.objectId ?? 'n/a'}, <code
							>SITE_BUILDING_FLOOR</code
						>
						{segment.siteBuildingFloor ?? 'n/a'}
					</dd>
				</div>
			</dl>
			<p class="muted">
				The data does not record which segments this one connects to, so no connections are shown.
			</p>
		</section>
	{/if}
</article>

<style>
	.details {
		display: grid;
		gap: 0.85rem;
	}

	header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
	}

	h2 {
		margin: 0;
		font-size: 1.2rem;
		line-height: 1.25;
	}

	h3 {
		margin: 0 0 0.45rem;
		font-size: 0.9rem;
	}

	.meta,
	.muted {
		margin: 0.2rem 0 0;
		color: #6b6164;
		font-size: 0.82rem;
	}

	.icon {
		display: grid;
		flex: none;
		width: 2.25rem;
		height: 2.25rem;
		place-items: center;
		border: 0;
		border-radius: 999px;
		color: #4b4244;
		background: #f1ecea;
		cursor: pointer;
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		margin-bottom: 0.4rem;
		font-size: 0.82rem;
		font-weight: 700;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.chip {
		min-height: 2.25rem;
		padding: 0 0.8rem;
		border: 1px solid #d8d2d3;
		border-radius: 999px;
		color: #211a1c;
		background: #fff;
		font: inherit;
		font-size: 0.85rem;
		font-weight: 650;
		cursor: pointer;
	}

	.chip.no-plan {
		border-style: dashed;
	}

	.chip[aria-pressed='true'] {
		border-color: #7a0019;
		color: #fff;
		background: #7a0019;
	}

	.facts {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
		margin: 0;
	}

	.facts div {
		padding: 0.5rem 0.6rem;
		border-radius: 0.6rem;
		background: #f6f2ee;
	}

	dt {
		color: #6b6164;
		font-size: 0.75rem;
	}

	dd {
		margin: 0.1rem 0 0;
		font-weight: 700;
	}

	.note {
		margin: 0;
		padding: 0.6rem 0.75rem;
		border-radius: 0.6rem;
		color: #5b3b00;
		background: #fff4d6;
		font-size: 0.88rem;
	}

	.segments {
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.segment {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		width: 100%;
		min-height: 2.75rem;
		padding: 0 0.75rem;
		border: 1px solid #e3dcdd;
		border-radius: 0.6rem;
		color: inherit;
		background: #fff;
		font: inherit;
		font-size: 0.9rem;
		text-align: left;
		cursor: pointer;
	}

	.segment[aria-pressed='true'] {
		border-color: #7a0019;
		box-shadow: inset 0 0 0 1px #7a0019;
		background: #fff9e8;
	}

	.swatch {
		flex: none;
		width: 1.5rem;
		border-top: 0.3rem solid #7a0019;
		border-radius: 999px;
	}

	.swatch.dashed {
		border-top-style: dashed;
	}

	.len {
		margin-left: auto;
		color: #6b6164;
		font-size: 0.82rem;
	}

	.segment-details {
		padding: 0.75rem;
		border: 1px solid #f5d27a;
		border-radius: 0.75rem;
		background: #fffaf0;
	}

	.segment-details dl {
		display: grid;
		gap: 0.4rem;
		margin: 0 0 0.5rem;
	}

	.segment-details dd {
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	code {
		font-size: 0.85em;
	}

	.info {
		display: grid;
		gap: 0.5rem;
	}

	.info-body {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
	}

	.photo {
		flex: none;
		width: 5.5rem;
		height: 4.25rem;
		border-radius: 0.5rem;
		object-fit: cover;
		background: #f6f2ee;
	}

	.info dl {
		display: grid;
		flex: 1;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.4rem 0.75rem;
		min-width: 0;
		margin: 0;
	}

	.info dl div.wide {
		grid-column: 1 / -1;
	}

	.info dd {
		margin: 0;
		font-size: 0.88rem;
		font-weight: 600;
		overflow-wrap: anywhere;
	}

	.official {
		justify-self: start;
		color: #7a0019;
		font-size: 0.88rem;
		font-weight: 650;
	}

	.official :global(svg) {
		margin-left: 0.2rem;
		vertical-align: -0.1rem;
	}

	.source {
		margin: 0;
		color: #6b6164;
		font-size: 0.75rem;
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	@media (max-width: 480px) {
		.photo {
			width: 4.5rem;
			height: 3.5rem;
		}
	}
</style>
