// Markdown → HTML for the docs pages (runs at build time, during prerendering).
// - headings take an explicit anchor: `## Title {#anchor}`; the same anchors are used
//   in both languages, so switching language keeps the section;
// - fenced code is highlighted with highlight.js and gets a copy button;
// - `> [!WARNING]` blockquotes become callouts; ```mermaid blocks become diagrams;
// - relative links are resolved against /docs/<lang>/.
import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import css from 'highlight.js/lib/languages/css';
import diff from 'highlight.js/lib/languages/diff';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import plaintext from 'highlight.js/lib/languages/plaintext';
import powershell from 'highlight.js/lib/languages/powershell';
import typescript from 'highlight.js/lib/languages/typescript';
import xml from 'highlight.js/lib/languages/xml';
import { Lexer, Marked, type Token, type Tokens } from 'marked';
import { t, type Lang } from './i18n.js';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('css', css);
hljs.registerLanguage('diff', diff);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('json', json);
hljs.registerLanguage('plaintext', plaintext);
hljs.registerLanguage('powershell', powershell);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('xml', xml);

const LANGUAGE_ALIASES: Record<string, string> = {
	ts: 'typescript',
	typescript: 'typescript',
	js: 'javascript',
	mjs: 'javascript',
	javascript: 'javascript',
	json: 'json',
	jsonc: 'json',
	sh: 'bash',
	bash: 'bash',
	shell: 'bash',
	powershell: 'powershell',
	ps1: 'powershell',
	html: 'xml',
	xml: 'xml',
	// No Svelte grammar ships with highlight.js; HTML highlighting reads well enough.
	svelte: 'xml',
	css: 'css',
	diff: 'diff',
	text: 'plaintext',
	txt: 'plaintext'
};

export interface TocEntry {
	id: string;
	text: string;
	depth: 2 | 3;
}

export interface SearchSection {
	/** Anchor of the section (empty for the text before the first heading). */
	id: string;
	heading: string;
	text: string;
}

export interface RenderedMarkdown {
	html: string;
	toc: TocEntry[];
	sections: SearchSection[];
	/** Anchors of every heading, for the language sync check. */
	anchors: string[];
	/** Language of every fenced code block, in order (sync check). */
	codeLanguages: string[];
}

const ANCHOR = /\s*\{#([a-z0-9][a-z0-9-]*)\}\s*$/;

export const escapeHtml = (text: string) =>
	text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const stripTags = (html: string) =>
	html
		.replace(/<[^>]+>/g, '')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&');

/** ASCII slug; headings without `{#anchor}` and no ASCII text get `section-<n>`. */
function slugify(text: string, used: Set<string>): string {
	let slug = text
		.toLowerCase()
		.replace(/[`*_~]/g, '')
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-+|-+$/g, '');
	if (!slug) slug = `section-${used.size + 1}`;
	let unique = slug;
	for (let i = 2; used.has(unique); i += 1) unique = `${slug}-${i}`;
	return unique;
}

type HeadingWithAnchor = Tokens.Heading & { anchorId?: string };

/** Moves a trailing `{#anchor}` of a heading into `anchorId`. */
function stripAnchor(token: Token) {
	if (token.type !== 'heading') return;
	const heading = token as HeadingWithAnchor;
	const match = heading.text.match(ANCHOR);
	if (!match) return;
	heading.anchorId = match[1];
	heading.text = heading.text.replace(ANCHOR, '');
	heading.tokens = Lexer.lexInline(heading.text);
}

/** Turns a token list into plain text for the search index. */
function plainText(tokens: Token[]): string {
	const parts: string[] = [];
	for (const token of tokens) {
		switch (token.type) {
			case 'code':
				// Identifiers in code are worth finding; long code is trimmed.
				parts.push(token.lang === 'mermaid' ? '' : (token as Tokens.Code).text.slice(0, 1200));
				break;
			case 'table': {
				const table = token as Tokens.Table;
				parts.push(table.header.map((c) => c.text).join(' '));
				for (const row of table.rows) parts.push(row.map((c) => c.text).join(' '));
				break;
			}
			case 'list':
				for (const item of (token as Tokens.List).items) parts.push(plainText(item.tokens));
				break;
			case 'html':
				break;
			default:
				if ('tokens' in token && Array.isArray(token.tokens)) parts.push(plainText(token.tokens));
				else if ('text' in token && typeof token.text === 'string') parts.push(token.text);
		}
	}
	return parts
		.join(' ')
		.replace(/[#>*_`|[\]]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

/**
 * Renders one page. `base` is the app's base path, used to resolve relative links.
 */
export function renderMarkdown(source: string, lang: Lang, base: string): RenderedMarkdown {
	const strings = t(lang);
	const toc: TocEntry[] = [];
	const anchors: string[] = [];
	const codeLanguages: string[] = [];
	const used = new Set<string>();

	const marked = new Marked({
		gfm: true,
		renderer: {
			heading(token) {
				const heading = token as HeadingWithAnchor;
				const inner = this.parser.parseInline(heading.tokens);
				if (heading.depth === 1) return `<h1>${inner}</h1>\n`;
				const id = heading.anchorId ?? slugify(heading.text, used);
				used.add(id);
				anchors.push(id);
				if (heading.depth === 2 || heading.depth === 3) {
					toc.push({ id, text: stripTags(inner), depth: heading.depth });
				}
				return (
					`<h${heading.depth} id="${id}">${inner}` +
					`<a class="anchor" href="#${id}" aria-label="${escapeHtml(strings.anchorLink)}">#</a>` +
					`</h${heading.depth}>\n`
				);
			},
			code({ text, lang: info }) {
				const [language = 'text', ...flags] = (info ?? '').trim().split(/\s+/).filter(Boolean);
				// ```ts file=name.ts shows the file name next to the language.
				const file = flags.find((flag) => flag.startsWith('file='))?.slice(5);
				codeLanguages.push(language);
				if (language === 'mermaid') {
					return (
						`<div class="mermaid-block" data-mermaid>` +
						`<div class="mermaid-render" aria-hidden="true"></div>` +
						`<details><summary>${escapeHtml(strings.mermaidSource)}</summary>` +
						`<pre class="mermaid-source"><code>${escapeHtml(text)}</code></pre></details></div>\n`
					);
				}
				const grammar = LANGUAGE_ALIASES[language] ?? 'plaintext';
				const highlighted = hljs.highlight(text, { language: grammar, ignoreIllegals: true }).value;
				return (
					`<div class="code-block">` +
					`<div class="code-head"><span class="code-lang">${escapeHtml(file ? `${language} · ${file}` : language)}</span>` +
					`<button type="button" class="copy-button" data-copy data-label="${escapeHtml(strings.copy)}" ` +
					`data-done="${escapeHtml(strings.copied)}" data-fail="${escapeHtml(strings.copyFailed)}">${escapeHtml(strings.copy)}</button></div>` +
					`<pre><code class="hljs language-${escapeHtml(grammar)}">${highlighted}</code></pre></div>\n`
				);
			},
			blockquote({ tokens }) {
				const body = this.parser.parse(tokens);
				const match = body.match(/^<p>\[!(NOTE|TIP|WARNING|DANGER|IMPORTANT)\]\s*/);
				if (!match) return `<blockquote>${body}</blockquote>\n`;
				const kind = match[1] as keyof typeof strings.callout;
				const rest = body.slice(match[0].length).replace(/^<\/p>\s*/, '');
				return (
					`<aside class="callout callout-${kind.toLowerCase()}" role="note">` +
					`<p class="callout-title">${escapeHtml(strings.callout[kind])}</p>` +
					`${rest.startsWith('<') ? rest : `<p>${rest}`}</aside>\n`
				);
			},
			table(token) {
				const head = token.header
					.map((cell, i) => `<th${token.align[i] ? ` style="text-align:${token.align[i]}"` : ''}>${this.parser.parseInline(cell.tokens)}</th>`)
					.join('');
				const rows = token.rows
					.map(
						(row) =>
							`<tr>${row
								.map((cell, i) => `<td${token.align[i] ? ` style="text-align:${token.align[i]}"` : ''}>${this.parser.parseInline(cell.tokens)}</td>`)
								.join('')}</tr>`
					)
					.join('\n');
				return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>\n`;
			},
			link({ href, title, tokens }) {
				const inner = this.parser.parseInline(tokens);
				const external = /^[a-z]+:/i.test(href);
				let target = href;
				if (!external && !href.startsWith('/') && !href.startsWith('#')) {
					target = `${base}/docs/${lang}/${href.replace(/^\.\//, '')}`.replace(/\/(#|$)/, '$1');
				} else if (href.startsWith('/')) {
					target = `${base}${href}`;
				}
				const titleAttr = title ? ` title="${escapeHtml(title)}"` : '';
				const rel = external ? ' rel="noopener noreferrer" target="_blank"' : '';
				return `<a href="${escapeHtml(target)}"${titleAttr}${rel}>${inner}</a>`;
			}
		}
	});

	const tokens = marked.lexer(source);
	// Strip `{#anchor}` from headings before rendering and indexing.
	marked.walkTokens(tokens, stripAnchor);
	const html = marked.parser(tokens);

	// Search sections: text between h2 / h3 headings.
	const sections: SearchSection[] = [];
	let current: SearchSection = { id: '', heading: '', text: '' };
	let buffer: Token[] = [];
	const flush = () => {
		current.text = plainText(buffer);
		if (current.text || current.id) sections.push(current);
		buffer = [];
	};
	for (const token of tokens) {
		if (token.type === 'heading' && (token.depth === 2 || token.depth === 3)) {
			flush();
			const heading = token as HeadingWithAnchor;
			const id = heading.anchorId ?? '';
			current = { id, heading: plainText(heading.tokens), text: '' };
		} else if (!(token.type === 'heading' && token.depth === 1)) {
			buffer.push(token);
		}
	}
	flush();
	// Headings without explicit anchors got generated ids: copy them from the TOC.
	for (const section of sections) {
		if (!section.id && section.heading) section.id = toc.find((e) => e.text === section.heading)?.id ?? '';
	}

	return { html, toc, sections, anchors, codeLanguages };
}
