// Shared helpers of the docs scripts: find fenced code blocks in a Markdown page
// and turn a Chinese code block into its English form.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CODE_STRINGS } from './code-strings.mjs';

export const ROOT = join(import.meta.dirname, '..', '..');
export const DOCS = join(ROOT, 'docs');
export const LANGS = ['zh-CN', 'en-US'];
export const PLACEHOLDER = '@@CODE@@';
export const CJK = /[　-〿㐀-鿿＀-￯]/;

export const pages = (lang) =>
	readdirSync(join(DOCS, lang))
		.filter((name) => name.endsWith('.md'))
		.map((name) => name.slice(0, -3));

export const readPage = (lang, page) => readFileSync(join(DOCS, lang, `${page}.md`), 'utf8').replace(/\r\n/g, '\n');

/**
 * Splits a page into text and code-block parts. A code block part keeps its
 * fences; a line that is only `@@CODE@@` (optionally indented) is a placeholder part.
 */
export function splitBlocks(source) {
	const lines = source.split('\n');
	const parts = [];
	let text = [];
	for (let i = 0; i < lines.length; i++) {
		const line = lines[i];
		const open = /^(\s*)(`{3,}|~{3,})(.*)$/.exec(line);
		if (line.trim() === PLACEHOLDER) {
			parts.push({ type: 'text', value: text.join('\n') });
			text = [];
			parts.push({ type: 'placeholder', line: i + 1 });
			continue;
		}
		if (!open) {
			text.push(line);
			continue;
		}
		const fence = open[2];
		const block = [line];
		let j = i + 1;
		for (; j < lines.length; j++) {
			block.push(lines[j]);
			const close = /^\s*(`{3,}|~{3,})\s*$/.exec(lines[j]);
			if (close && close[1][0] === fence[0] && close[1].length >= fence.length) break;
		}
		parts.push({ type: 'text', value: text.join('\n') });
		text = [];
		parts.push({ type: 'code', value: block.join('\n'), info: open[3].trim(), line: i + 1 });
		i = j;
	}
	parts.push({ type: 'text', value: text.join('\n') });
	return parts;
}

export const codeBlocks = (source) => splitBlocks(source).filter((part) => part.type === 'code');

export function joinParts(parts) {
	let out = '';
	parts.forEach((part, index) => {
		if (index > 0) out += '\n';
		out += part.value;
	});
	return out;
}

/** The English form of a Chinese code block. */
export function translateCode(code) {
	let out = code;
	for (const [zh, en] of CODE_STRINGS) out = out.split(zh).join(en);
	return out;
}
