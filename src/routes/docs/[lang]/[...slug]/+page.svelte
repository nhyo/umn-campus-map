<script lang="ts">
	import DocContent from '#site/docs/components/DocContent.svelte';
	import PrevNext from '#site/docs/components/PrevNext.svelte';
	import Toc from '#site/docs/components/Toc.svelte';
	import { LANG_NAMES, SITE_TITLE, t } from '#site/docs/i18n.js';
	import { pagePath } from '#site/docs/nav.js';

	let { data } = $props();
	const doc = $derived(data.page);
	const s = $derived(t(data.lang));
	const sourceUrl = (path: string) => `${data.version.repositoryUrl}/blob/${data.version.sourceRef}/${path}`;
</script>

<svelte:head>
	<title>{doc.title} · {SITE_TITLE}</title>
	<meta name="description" content={doc.description} />
	<link rel="alternate" hreflang="zh-CN" href={pagePath(data.base, 'zh-CN', doc.slug)} />
	<link rel="alternate" hreflang="en-US" href={pagePath(data.base, 'en-US', doc.slug)} />
</svelte:head>

<main id="content" class="content" tabindex="-1">
	<article>
		{#if doc.fallback}
			<aside class="callout callout-warning" role="status">
				<p class="callout-title">{s.fallbackTitle}</p>
				<p>{s.fallbackBody} ({LANG_NAMES[doc.contentLang]})</p>
			</aside>
		{/if}
		<div lang={doc.contentLang}>
			<DocContent html={doc.html} lang={data.lang} />
		</div>
		<footer class="page-meta">
			{#if doc.sources.length}
				<p>
					<strong>{s.viewSource}:</strong>
					{#each doc.sources as path, i (path)}
						{#if i > 0}<span aria-hidden="true"> · </span>{/if}<a href={sourceUrl(path)} target="_blank" rel="noopener noreferrer"><code>{path}</code></a>
					{/each}
				</p>
			{/if}
			<p><strong>{s.pageSource}:</strong> <code>{doc.file}</code></p>
		</footer>
		<PrevNext lang={data.lang} base={data.base} previous={data.neighbours.previous} next={data.neighbours.next} />
	</article>
	<aside class="toc-column"><Toc lang={data.lang} toc={doc.toc} /></aside>
</main>
