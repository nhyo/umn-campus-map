// Checks the bilingual docs in docs/zh-CN and docs/en-US:
// - every page in src/site/docs/nav.ts exists in both languages (Svelte pages excepted);
// - every heading has a {#anchor}, and both languages have the same anchors;
// - English code blocks equal the Chinese ones with code-strings.mjs applied, with no Chinese left;
// - internal links point to pages and anchors that exist.
//   node scripts/docs/check-docs.mjs
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CJK, DOCS, LANGS, ROOT, codeBlocks, readPage, splitBlocks, translateCode } from './blocks.mjs';

const nav = readFileSync(join(ROOT, 'src/site/docs/nav.ts'), 'utf8');
const navSlugs = [...nav.matchAll(/slugs:\s*\[([^\]]*)\]/g)].flatMap((m) =>
	[...m[1].matchAll(/'([^']*)'/g)].map((s) => s[1])
);
const sveltePages = new Set(
	[...(nav.match(/SVELTE_PAGES[\s\S]*?=\s*\{([\s\S]*)\};/)?.[1] ?? '').matchAll(/^\t(\w[\w-]*):\s*\{/gm)].map((m) => m[1])
);
const fileOf = (slug) => (slug === '' ? 'index' : slug);

const problems = [];
const report = (where, message) => problems.push(`${where}: ${message}`);

/** Text of a page outside code blocks and front matter, with inline code removed. */
function prose(source) {
	return splitBlocks(source.replace(/^---\n[\s\S]*?\n---\n/, ''))
		.filter((part) => part.type === 'text')
		.map((part) => part.value.replace(/``[^`]*``|`[^`\n]*`/g, ''))
		.join('\n');
}

function anchors(source) {
	const ids = [];
	for (const line of prose(source).split('\n')) {
		const heading = /^(#{2,4})\s+(.*)$/.exec(line);
		if (!heading) continue;
		const id = /\{#([\w-]+)\}\s*$/.exec(heading[2]);
		if (id) ids.push(id[1]);
		else ids.push(null);
	}
	return ids;
}

const pages = new Map();
for (const slug of navSlugs) {
	if (sveltePages.has(slug)) continue;
	for (const lang of LANGS) {
		const file = join(DOCS, lang, `${fileOf(slug)}.md`);
		if (!existsSync(file)) {
			report(`docs/${lang}/${fileOf(slug)}.md`, 'missing');
			continue;
		}
		const source = readPage(lang, fileOf(slug));
		if (!/^---\n(?:[\s\S]*?\n)?title: .+/.test(source)) report(`docs/${lang}/${fileOf(slug)}.md`, 'no title in front matter');
		pages.set(`${lang}/${slug}`, { source, anchors: anchors(source) });
	}
}

for (const slug of navSlugs) {
	if (sveltePages.has(slug)) continue;
	const zh = pages.get(`zh-CN/${slug}`);
	const en = pages.get(`en-US/${slug}`);
	if (!zh || !en) continue;
	const page = `${fileOf(slug)}.md`;
	for (const [lang, entry] of [['zh-CN', zh], ['en-US', en]]) {
		const missing = entry.anchors.filter((id) => id === null).length;
		if (missing) report(`docs/${lang}/${page}`, `${missing} heading(s) without {#anchor}`);
		const seen = new Set();
		for (const id of entry.anchors) {
			if (id && seen.has(id)) report(`docs/${lang}/${page}`, `duplicate anchor #${id}`);
			seen.add(id);
		}
	}
	const zhIds = zh.anchors.filter(Boolean).join(' ');
	const enIds = en.anchors.filter(Boolean).join(' ');
	if (zhIds !== enIds) report(page, `anchors differ\n  zh-CN: ${zhIds}\n  en-US: ${enIds}`);

	const zhCode = codeBlocks(zh.source);
	const enCode = codeBlocks(en.source);
	if (zhCode.length !== enCode.length) {
		report(page, `${zhCode.length} code blocks in zh-CN, ${enCode.length} in en-US`);
	} else {
		zhCode.forEach((block, i) => {
			if (translateCode(block.value) !== enCode[i].value)
				report(`docs/en-US/${page}:${enCode[i].line}`, `code block ${i + 1} differs from zh-CN (run node scripts/docs/build-en.mjs)`);
		});
	}
	for (const block of enCode) {
		block.value.split('\n').forEach((line, i) => {
			if (CJK.test(line)) report(`docs/en-US/${page}:${block.line + i}`, `Chinese text in a code block: ${line.trim()}`);
		});
	}
}

// Internal links: [text](slug#anchor), [text](#anchor). External, absolute and file links are skipped.
for (const [key, entry] of pages) {
	const [lang, slug] = [key.slice(0, 5), key.slice(6)];
	const page = `docs/${lang}/${fileOf(slug)}.md`;
	// Mermaid: ASCII ( ) inside an unquoted node label X[...] or X{...} is shape syntax
	// and breaks the diagram (full-width （） are fine). Quote the label or drop them.
	for (const block of codeBlocks(entry.source)) {
		if (block.info !== 'mermaid') continue;
		block.value.split('\n').forEach((line, i) => {
			const labels = [
				...line.matchAll(/[\w-]\[(?!["([/\\])([^\]]*)\]/g),
				...line.matchAll(/[\w-]\{(?!["{])([^}]*)\}/g)
			];
			if (labels.some((m) => /[()]/.test(m[1])))
				report(`${page}:${block.line + i}`, `Mermaid label with unquoted ( ): ${line.trim()}`);
		});
	}
	for (const match of prose(entry.source).matchAll(/\]\(([^)\s]+)\)/g)) {
		const target = match[1];
		if (/^[a-z]+:|^\/|^\./i.test(target)) continue;
		const [path, anchor] = target.split('#');
		const targetSlug = path === '' ? slug : path;
		if (!navSlugs.includes(targetSlug)) {
			report(page, `link to unknown page ${target}`);
			continue;
		}
		if (!anchor) continue;
		if (sveltePages.has(targetSlug)) {
			report(page, `link to an anchor of a Svelte page ${target}`);
			continue;
		}
		const linked = pages.get(`${lang}/${targetSlug}`);
		if (linked && !linked.anchors.includes(anchor)) report(page, `link to missing anchor ${target}`);
	}
}

if (problems.length) {
	console.error(problems.join('\n'));
	console.error(`\n${problems.length} problem(s)`);
	process.exit(1);
}
console.log(`Docs OK: ${pages.size / 2} pages in ${LANGS.join(' and ')}, anchors, code blocks and links match.`);
