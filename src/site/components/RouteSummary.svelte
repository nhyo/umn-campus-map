<script lang="ts">
	// Route details: strategy, totals, stages, legs, transitions, notices and warnings,
	// or why there is no route.
	import { ROUTE_MODE_COLORS } from '#lib';
	import type { RouteGraph } from '#lib/routing.js';
	import {
		buildingNamer,
		ERROR_TEXT,
		formatDistance,
		formatDuration,
		gopherWayPercent,
		LEG_LABELS,
		legInstruction,
		NOTICE_TEXT,
		STAGE_LABELS,
		STRATEGY_LABELS,
		TRANSITION_LABELS,
		WARNING_ADVICE,
		type UiLang
	} from '#site/map/route-format.js';
	import type { RoutePlanOutcome } from '#site/map/route-planner.js';

	let {
		lang,
		graph,
		outcome,
		activeLeg = null,
		onLegSelect
	}: {
		lang: UiLang;
		graph: RouteGraph;
		outcome: RoutePlanOutcome;
		activeLeg?: number | null;
		onLegSelect?: (index: number | null) => void;
	} = $props();

	const zh = $derived(lang === 'zh-CN');
	const name = $derived(buildingNamer(graph.buildings));
	const route = $derived(outcome.kind === 'route' ? outcome.route : (outcome.route ?? null));
	const strategy = $derived(route?.routeStrategy ?? 'none');
	const severityLabel = (severity: string) =>
		zh ? ({ error: '错误', warning: '警告', info: '提示' } as Record<string, string>)[severity] : severity;
</script>

<section class="summary" aria-live="polite">
	{#if outcome.kind === 'error'}
		<div class="no-route" role="alert">
			<p class="title">{ERROR_TEXT[lang][outcome.category]}</p>
			<p class="detail"><code>{outcome.category}</code>{#if outcome.code}{' · '}<code>{outcome.code}</code>{/if} — {outcome.message}</p>
			{#if route?.reasons?.length}
				<p class="sub">{zh ? '原因与可行的放宽方式（库返回的英文说明）：' : 'Reasons and relaxations that would work:'}</p>
				<ul>{#each route.reasons as reason (reason)}<li>{reason}</li>{/each}</ul>
			{/if}
		</div>
	{:else}
		<div class="head">
			<span class="strategy strategy-{strategy}">{STRATEGY_LABELS[lang][strategy]}</span>
			{#if outcome.validation.ok}
				<span class="ok">{zh ? '路线校验通过' : 'Route validated'}</span>
			{:else}
				<span class="bad">{zh ? '路线校验失败' : 'Validation failed'}: {outcome.validation.errors.length}</span>
			{/if}
		</div>
		<dl class="totals">
			<div><dt>{zh ? '距离' : 'Distance'}</dt><dd>{formatDistance(outcome.route.distanceMeters, lang)}</dd></div>
			<div><dt>{zh ? '估算时间' : 'Estimated time'}</dt><dd>{formatDuration(outcome.route.estimatedSeconds, lang)}</dd></div>
			<div><dt>{zh ? 'Gopher Way 占比' : 'Gopher Way share'}</dt><dd>{gopherWayPercent(outcome.route)}</dd></div>
			<div><dt>{zh ? '室外距离' : 'Outdoor'}</dt><dd>{formatDistance(outcome.route.summary.outdoorMeters, lang)}</dd></div>
			<div><dt>{zh ? '最长室外段' : 'Longest outdoor'}</dt><dd>{formatDistance(outcome.route.summary.longestOutdoorMeters, lang)}</dd></div>
			<div><dt>{zh ? '换层次数' : 'Floor changes'}</dt><dd>{outcome.route.summary.floorChanges}</dd></div>
		</dl>
		{#if outcome.notices.length}
			<p class="notices">
				{#each outcome.notices as notice (notice)}<span class="notice notice-{notice}">{NOTICE_TEXT[lang][notice]}</span>{/each}
			</p>
		{/if}
		{#if !outcome.validation.ok}
			<ul class="validation">{#each outcome.validation.errors as issue (issue.check + (issue.id ?? '') + issue.message)}<li><code>{issue.check}</code> {issue.message} {issue.id ?? ''}</li>{/each}</ul>
		{/if}

		<h4>{zh ? '路线段' : 'Legs'} ({outcome.route.legs.length})</h4>
		<ol class="legs">
			{#each outcome.route.legs as leg, i (i)}
				<li class:active={activeLeg === i}>
					<button type="button" onclick={() => onLegSelect?.(activeLeg === i ? null : i)}>
						<span class="chip" style="background:{ROUTE_MODE_COLORS[leg.mode]}"></span>
						<span class="leg-body">
							<span class="leg-mode">{LEG_LABELS[lang][leg.mode]} · {formatDistance(leg.distanceMeters, lang)}{#if leg.fromFloor !== leg.toFloor && leg.toFloor} · {leg.fromFloor ?? '?'} → {leg.toFloor}{/if}</span>
							<span class="leg-text">{legInstruction(leg, lang, name)}</span>
							<span class="leg-source"><code>{leg.source}/{leg.providerId}</code> · {zh ? '状态' : 'status'} <code>{leg.status}</code></span>
						</span>
					</button>
				</li>
			{/each}
		</ol>

		{#if outcome.route.transitions.length}
			<h4>{zh ? '楼层转换与进出建筑' : 'Floor changes and building entries'}</h4>
			<ul class="transitions">
				{#each outcome.route.transitions as transition, i (i)}
					<li>
						{TRANSITION_LABELS[lang][transition.type]} — {transition.buildingId ? name(transition.buildingId) : ''}
						{#if transition.fromFloor !== transition.toFloor}({transition.fromFloor ?? '?'} → {transition.toFloor ?? '?'}){/if}
					</li>
				{/each}
			</ul>
		{/if}
	{/if}

	{#if route}
		<details class="stages" open={outcome.kind === 'error'}>
			<summary>{zh ? '规划阶段' : 'Planning stages'} ({route.stages.length})</summary>
			<ul>
				{#each route.stages as stage, i (i)}
					<li><span class="stage-outcome outcome-{stage.outcome}">{STAGE_LABELS[lang][stage.outcome]}</span> {STAGE_LABELS[lang][stage.stage]}{#if stage.note}<small> — {stage.note}</small>{/if}</li>
				{/each}
			</ul>
		</details>
		{#if route.warnings.length}
			<details class="warnings" open>
				<summary>{zh ? '警告与提示' : 'Warnings and notes'} ({route.warnings.length})</summary>
				<ul>
					{#each route.warnings as warning (warning.code + (warning.providerId ?? ''))}
						<li class="sev-{warning.severity}">
							<span class="sev">{severityLabel(warning.severity)}</span>
							<code>{warning.code}</code>
							{WARNING_ADVICE[lang][warning.code]}
							{#if warning.edgeIds?.length}<small>({warning.edgeIds.length} {zh ? '条边' : 'edges'})</small>{/if}
						</li>
					{/each}
				</ul>
			</details>
		{/if}
	{/if}
</section>

<style>
	.summary {
		font-size: 14px;
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		align-items: center;
	}
	.strategy {
		font-weight: 700;
		padding: 3px 10px;
		border-radius: 999px;
		background: color-mix(in srgb, #7a0019 14%, transparent);
	}
	.strategy-gopher-way-with-outdoor-connector {
		background: color-mix(in srgb, #1d64d8 16%, transparent);
	}
	.strategy-full-external-fallback,
	.strategy-outdoor-only {
		background: color-mix(in srgb, var(--warning) 22%, transparent);
	}
	.ok {
		color: var(--tip);
		font-size: 13px;
	}
	.bad {
		color: var(--danger);
		font-size: 13px;
	}
	.totals {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
		gap: 6px;
		margin: 0;
	}
	.totals div {
		padding: 6px 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
	}
	.totals dt {
		font-size: 12px;
		color: var(--muted);
	}
	.totals dd {
		margin: 0;
		font-weight: 650;
	}
	.notices {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin: 0;
	}
	.notice {
		font-size: 12px;
		padding: 2px 8px;
		border-radius: 999px;
		border: 1px solid var(--warning);
		color: var(--warning);
	}
	h4 {
		margin: 8px 0 0;
	}
	.legs {
		margin: 0;
		padding: 0;
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 4px;
	}
	.legs button {
		display: flex;
		gap: 10px;
		width: 100%;
		padding: 6px 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: var(--bg);
		color: var(--text);
		text-align: left;
		font: inherit;
		cursor: pointer;
	}
	.legs li.active button {
		border-color: var(--accent);
		background: color-mix(in srgb, var(--gold) 20%, transparent);
	}
	.chip {
		flex: none;
		width: 6px;
		border-radius: 3px;
	}
	.leg-body {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}
	.leg-mode {
		font-weight: 600;
	}
	.leg-source {
		font-size: 12px;
		color: var(--muted);
	}
	.transitions,
	.stages ul,
	.warnings ul,
	.validation {
		margin: 4px 0;
		padding-left: 18px;
	}
	.stage-outcome {
		font-size: 12px;
		padding: 0 6px;
		border-radius: 4px;
		border: 1px solid var(--border);
	}
	.outcome-found {
		color: var(--tip);
	}
	.outcome-error {
		color: var(--danger);
	}
	.sev {
		font-size: 12px;
		font-weight: 700;
		text-transform: uppercase;
	}
	.sev-error .sev {
		color: var(--danger);
	}
	.sev-warning .sev {
		color: var(--warning);
	}
	.sev-info .sev {
		color: var(--note);
	}
	.no-route {
		padding: 10px 14px;
		border-radius: 10px;
		border: 1px solid var(--danger);
		background: color-mix(in srgb, var(--danger) 8%, transparent);
	}
	.no-route .title {
		margin: 0 0 4px;
		font-weight: 700;
	}
	.detail,
	.sub {
		margin: 4px 0;
		font-size: 13px;
	}
	summary {
		cursor: pointer;
		font-weight: 600;
	}
</style>
