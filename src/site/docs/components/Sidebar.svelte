<script lang="ts">
	import { page } from '$app/state';
	import { t, type Lang } from '../i18n.js';
	import { pagePath } from '../nav.js';
	import { docsState } from '../state.svelte.js';
	import type { NavGroup } from '#site/docs/content.server.js';

	let { lang, nav, base }: { lang: Lang; nav: NavGroup[]; base: string } = $props();
	const current = $derived(page.url.pathname.replace(/\/$/, ''));
</script>

<nav class="sidebar" class:open={docsState.sidebarOpen} aria-label={t(lang).menu}>
	<button type="button" class="sidebar-close icon-button" onclick={() => (docsState.sidebarOpen = false)} aria-label={t(lang).closeMenu}>✕</button>
	{#each nav as group (group.id)}
		<p class="nav-group">{group.title}</p>
		<ul>
			{#each group.items as item (item.slug)}
				{@const href = pagePath(base, lang, item.slug)}
				<li>
					<a {href} aria-current={current === href ? 'page' : undefined} onclick={() => (docsState.sidebarOpen = false)}>
						{item.title}{#if item.fallback}<span class="badge-fallback">{lang === 'zh-CN' ? 'EN' : '中'}</span>{/if}
					</a>
				</li>
			{/each}
		</ul>
	{/each}
</nav>
{#if docsState.sidebarOpen}
	<button type="button" class="sidebar-backdrop" aria-label={t(lang).closeMenu} onclick={() => (docsState.sidebarOpen = false)}></button>
{/if}
