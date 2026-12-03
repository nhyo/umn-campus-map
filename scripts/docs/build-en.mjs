// Fills the code blocks of docs/en-US pages from the Chinese pages.
// The Nth code block (or `@@CODE@@` line) of docs/en-US/<page>.md becomes the Nth
// code block of docs/zh-CN/<page>.md with code-strings.mjs applied. Running it
// again is safe. Prints Chinese text left in English code blocks.
//   node scripts/docs/build-en.mjs [page ...]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CJK, DOCS, codeBlocks, joinParts, pages, readPage, splitBlocks, translateCode } from './blocks.mjs';

const only = process.argv.slice(2);
let problems = 0;
for (const page of pages('en-US')) {
	if (only.length && !only.includes(page)) continue;
	const zh = codeBlocks(readPage('zh-CN', page));
	const parts = splitBlocks(readPage('en-US', page));
	const slots = parts.filter((part) => part.type !== 'text');
	if (slots.length !== zh.length) {
		console.error(`${page}: ${zh.length} code blocks in zh-CN, ${slots.length} in en-US`);
		problems++;
		continue;
	}
	let n = 0;
	for (const part of parts) {
		if (part.type === 'text') continue;
		part.value = translateCode(zh[n++].value);
		part.type = 'code';
	}
	const out = joinParts(parts);
	writeFileSync(join(DOCS, 'en-US', `${page}.md`), out);
	for (const block of codeBlocks(out)) {
		block.value.split('\n').forEach((line, i) => {
			if (CJK.test(line)) {
				console.error(`${page}.md:${block.line + i}: ${line.trim()}`);
				problems++;
			}
		});
	}
}
if (problems) {
	console.error(`${problems} problem(s)`);
	process.exit(1);
}
console.log('English code blocks are up to date.');
