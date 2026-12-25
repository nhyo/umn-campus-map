// Writes every `ts` and `svelte` code block of docs/zh-CN into .snippets/ so that
// `npm run check:snippets` can type-check them against the library source in src/lib.
// Blocks marked `ts no-check` are skipped; a block marked `ts file=name.ts` is written
// as name.ts, so other blocks can import it as './name'. English code blocks are the same code
// (see build-en.mjs), so the Chinese pages are enough. The recipes of AI.md (ai/recipes/)
// are copied as recipe-<name>; a recipe with a `// check: off` line is skipped.
//   node scripts/docs/extract-snippets.mjs
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, codeBlocks, pages, readPage } from './blocks.mjs';

const OUT = join(ROOT, '.snippets');
rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT);

const lib = (file) => [`../src/lib/${file}`];
writeFileSync(
	join(OUT, 'tsconfig.json'),
	JSON.stringify(
		{
			compilerOptions: {
				strict: true,
				target: 'es2023',
				module: 'esnext',
				moduleResolution: 'bundler',
				lib: ['es2023', 'dom', 'dom.iterable'],
				types: ['node'],
				noEmit: true,
				skipLibCheck: true,
				allowImportingTsExtensions: true,
				resolveJsonModule: true,
				verbatimModuleSyntax: true,
				paths: {
					'umn-campus-map': lib('index.ts'),
					'umn-campus-map/routing': lib('routing.ts'),
					'umn-campus-map/routing/core': lib('routing-core.ts'),
					'umn-campus-map/gopher-way-data': lib('gopher-way-data.ts'),
					'umn-campus-map/building-info': lib('building-info.ts'),
					'#lib': lib('index.ts'),
					'#lib/*': lib('*'),
					'#site/*': ['../src/site/*']
				}
			},
			include: ['*.ts', '*.svelte', 'ambient.d.ts']
		},
		null,
		'\t'
	) + '\n'
);

// What Vite handles: CSS imports (CampusMap imports leaflet/dist/leaflet.css) and import.meta.env.
writeFileSync(join(OUT, 'ambient.d.ts'), '/// <reference types="vite/client" />\n');

let count = 0;
let skipped = 0;
for (const page of pages('zh-CN')) {
	let n = 0;
	for (const block of codeBlocks(readPage('zh-CN', page))) {
		const [lang, ...flags] = block.info.split(/\s+/);
		if (lang !== 'ts' && lang !== 'svelte') continue;
		n++;
		if (flags.includes('no-check')) {
			skipped++;
			continue;
		}
		const lines = block.value.split('\n');
		const body = lines.slice(1, -1).join('\n');
		const header = `// docs/zh-CN/${page}.md:${block.line + 1}\n`;
		const file = flags.find((flag) => flag.startsWith('file='))?.slice(5).replace(/\.(ts|svelte)$/, '');
		const name = file ?? `${page}-${String(n).padStart(2, '0')}`;
		if (lang === 'ts') writeFileSync(join(OUT, `${name}.ts`), `${header}${body}\n\nexport {};\n`);
		else writeFileSync(join(OUT, `${name}.svelte`), `<!-- docs/zh-CN/${page}.md:${block.line + 1} -->\n${body}\n`);
		count++;
	}
}
const RECIPES = join(ROOT, 'ai', 'recipes');
for (const file of readdirSync(RECIPES).sort()) {
	const text = readFileSync(join(RECIPES, file), 'utf8');
	if (/^\/\/ check: off/m.test(text)) {
		skipped++;
		continue;
	}
	const body = file.endsWith('.ts') ? `${text}
export {};
` : text;
	writeFileSync(join(OUT, `recipe-${file}`), body);
	count++;
}
console.log(`Wrote ${count} snippets to .snippets/ (${skipped} marked no-check).`);
