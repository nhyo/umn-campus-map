<script lang="ts">
	import { t, type Lang } from '../i18n.js';
	import { pagePath } from '../nav.js';

	type Link = { slug: string; title: string } | null;
	let { lang, base, previous, next }: { lang: Lang; base: string; previous: Link; next: Link } = $props();
</script>

<nav class="prev-next" aria-label="{t(lang).previous} / {t(lang).next}">
	{#if previous}
		<a class="prev" href={pagePath(base, lang, previous.slug)} rel="prev"><span>← {t(lang).previous}</span><strong>{previous.title}</strong></a>
	{:else}<span></span>{/if}
	{#if next}
		<a class="next" href={pagePath(base, lang, next.slug)} rel="next"><span>{t(lang).next} →</span><strong>{next.title}</strong></a>
	{/if}
</nav>
