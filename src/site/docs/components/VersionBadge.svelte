<script lang="ts">
	import { t, type Lang } from '../i18n.js';
	import type { VersionInfo } from '#site/docs/content.server.js';

	let { lang, version }: { lang: Lang; version: VersionInfo } = $props();
	const s = $derived(t(lang));
	const date = (iso: string | null) => (iso ? iso.slice(0, 10) : '—');
</script>

<details class="version">
	<summary title={s.version}>v{version.libraryVersion}</summary>
	<div class="version-panel">
		<dl>
			<dt>{s.libraryVersion}</dt>
			<dd><code>umn-campus-map@{version.libraryVersion}</code></dd>
			<dt>{s.dataVersion}</dt>
			<dd><code>manifest {version.dataVersion}</code></dd>
			<dt>{s.dataGenerated}</dt>
			<dd>{date(version.dataGeneratedAt)}</dd>
			<dt>{s.docsVersion}</dt>
			<dd>{version.docsVersion}</dd>
		</dl>
		<p>{s.versionNote}</p>
		<a href="{version.repositoryUrl}/tree/{version.sourceRef}" target="_blank" rel="noopener noreferrer">{s.github} · {version.sourceRef}</a>
	</div>
</details>
