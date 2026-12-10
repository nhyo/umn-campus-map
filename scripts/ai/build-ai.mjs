// Builds AI.md: the whole package in one file for AI agents, made of code blocks only.
//   1. facts.yaml      ai/facts.yaml (hand-written: behaviour, deployment, pitfalls)
//   2. generated.yaml  read from the build: entries and their exports, the code / kind
//                      unions of routes, defaults and constants, data files
//   3. recipes/*       ai/recipes/ (type-checked by npm run check:snippets)
//   4. repo.yaml       ai/repo.yaml (hand-written: developing this repository)
//   5. api.d.ts        every declaration file of dist/, JSDoc included
// Needs dist/ (svelte-package). Also checks that the paths of ai/repo.yaml exist and
// that its `commands` are exactly the package.json scripts.
//   node scripts/ai/build-ai.mjs           write AI.md
//   node scripts/ai/build-ai.mjs --check   exit 1 when AI.md is not what it would write
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIST = join(ROOT, 'dist');
const OUT = join(ROOT, 'AI.md');
const check = process.argv.includes('--check');
const problems = [];

if (!existsSync(join(DIST, 'routing-core.d.ts'))) {
	console.error('dist/ is missing: run svelte-package first (npm run prepack).');
	process.exit(1);
}

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const version = pkg.version;
const posix = (path) => relative(ROOT, path).replaceAll('\\', '/');

// --- exports and types, from the declaration files ---------------------------------

const ENTRIES = Object.entries(pkg.exports)
	.filter(([, target]) => typeof target === 'object' && target.types)
	.map(([key, target]) => ({
		name: key === '.' ? pkg.name : `${pkg.name}/${key.slice(2)}`,
		file: join(ROOT, target.types)
	}));

const program = ts.createProgram(
	ENTRIES.map((entry) => entry.file),
	{ strict: true, noEmit: true, skipLibCheck: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 }
);
const checker = program.getTypeChecker();

const resolved = (symbol) => (symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol);

function exportsOf(file) {
	const source = program.getSourceFile(file);
	const groups = { components: [], functions: [], classes: [], values: [], types: [] };
	for (const symbol of checker.getExportsOfModule(checker.getSymbolAtLocation(source))) {
		const target = resolved(symbol);
		const name = symbol.getName();
		const flags = target.flags;
		const fromSvelte = target.declarations?.some((d) => d.getSourceFile().fileName.endsWith('.svelte.d.ts'));
		if (fromSvelte && flags & ts.SymbolFlags.Value) groups.components.push(name);
		else if (flags & ts.SymbolFlags.Function) groups.functions.push(name);
		else if (flags & ts.SymbolFlags.Class) groups.classes.push(name);
		else if (flags & ts.SymbolFlags.Value) groups.values.push(name);
		else groups.types.push(name);
	}
	for (const list of Object.values(groups)) list.sort();
	return Object.fromEntries(Object.entries(groups).filter(([, list]) => list.length));
}

const core = ENTRIES.find((entry) => entry.name.endsWith('/routing/core'));
function declaredType(name) {
	const symbol = checker.getExportsOfModule(checker.getSymbolAtLocation(program.getSourceFile(core.file))).find((s) => s.getName() === name);
	if (!symbol) throw new Error(`${name} is not exported from ${core.name}`);
	return checker.getDeclaredTypeOfSymbol(resolved(symbol));
}
const literals = (type) =>
	(type.isUnion() ? type.types : [type]).filter((t) => t.isStringLiteral()).map((t) => t.value);
const propertyType = (type, name) => {
	const property = checker.getPropertyOfType(checker.getNonNullableType(type), name);
	return checker.getNonNullableType(checker.getTypeOfSymbol(property));
};
const fieldsOf = (type, skip) =>
	checker
		.getPropertiesOfType(type)
		.filter((p) => !skip.includes(p.getName()))
		.map((p) => p.getName() + (p.flags & ts.SymbolFlags.Optional ? '?' : ''));
/** `{ kind: fields }` for a union of objects told apart by `discriminant`. */
function byKind(type, discriminant) {
	const map = {};
	for (const member of type.isUnion() ? type.types : [type]) {
		const [kind] = literals(propertyType(member, discriminant));
		map[kind] = fieldsOf(member, [discriminant]);
	}
	return map;
}

const warning = declaredType('RouteWarning');
const warningParams = declaredType('RouteWarningParams');
const leg = declaredType('PlannedRouteLeg');
const route = declaredType('PlannedRoute');
const stage = propertyType(route, 'stages');

// --- runtime values, from the built JavaScript -------------------------------------

const imported = async (file) => import(pathToFileURL(join(DIST, file)).href);
const routingCore = await imported('routing-core.js');
const engine = await imported('routing/engine.js');
const { bundledRouteDataSources } = await imported('routing/loader.js');
const { bundledGopherWaySources } = await imported('gopher-way-data.js');

const kb = (path) => `${Math.round(statSync(path).size / 1024)} KB`;
const files = (sources) =>
	Object.fromEntries(
		Object.entries(sources).map(([key, url]) => {
			const path = fileURLToPath(url);
			return [key, `${basename(path)} (${kb(path)})`];
		})
	);
const constants = Object.fromEntries(
	Object.entries(engine).filter(([name, value]) => /^[A-Z_]+$/.test(name) && typeof value === 'number')
);

// --- YAML (enough for plain data: strings, numbers, booleans, lists, maps) ---------

const scalar = (value) =>
	typeof value === 'string' && !/^[\w./@ ()-][\w./@ ()<>,:'-]*$/.test(value) ? JSON.stringify(value) : String(value);
function yaml(value, indent = '') {
	if (Array.isArray(value)) {
		if (value.every((item) => typeof item !== 'object')) return ` [${value.map(scalar).join(', ')}]`;
		return value.map((item) => `\n${indent}- ${yaml(item, indent + '  ').trimStart()}`).join('');
	}
	if (value && typeof value === 'object') {
		return Object.entries(value)
			.map(([key, item]) => `\n${indent}${/^[\w./-]+$/.test(key) ? key : JSON.stringify(key)}:${typeof item === 'object' && item !== null ? yaml(item, indent + '  ') : ' ' + scalar(item)}`)
			.join('');
	}
	return ` ${scalar(value)}`;
}

const generated = {
	package: pkg.name,
	version,
	data_format: routingCore.DATA_FORMAT_VERSION,
	dependencies: { ...pkg.dependencies, 'peer svelte': pkg.peerDependencies.svelte },
	entries: Object.fromEntries(ENTRIES.map((entry) => [entry.name, exportsOf(entry.file)])),
	other_package_paths: Object.keys(pkg.exports).filter((key) => key.includes('*')).map((key) => `${pkg.name}/${key.slice(2)}`),
	route: {
		status: literals(propertyType(route, 'status')),
		routeStrategy: literals(propertyType(route, 'routeStrategy')),
		'stages[].stage': literals(propertyType(stage.getNumberIndexType(), 'stage')),
		'stages[].outcome': literals(propertyType(stage.getNumberIndexType(), 'outcome')),
		'legs[].mode': literals(propertyType(leg, 'mode')),
		'error.code': literals(declaredType('RouteErrorCode')),
		'error.params': fieldsOf(declaredType('RouteErrorParams'), []),
		'reasonDetails[] (kind: fields)': byKind(declaredType('RouteFailureReason'), 'kind'),
		'legs[].directions[] (kind: fields)': byKind(declaredType('RouteDirection'), 'kind'),
		'warnings[].code': literals(propertyType(warning, 'code')),
		'warnings[].severity': literals(propertyType(warning, 'severity')),
		'warnings[].params': fieldsOf(warningParams, [])
	},
	defaults: {
		preferences: { ...routingCore.DEFAULT_HYBRID_ROUTE_PREFERENCES },
		cost_constants: constants
	},
	bundled_files: {
		'umn-campus-map/routing bundledRouteDataSources': files(bundledRouteDataSources),
		'umn-campus-map/gopher-way-data bundledGopherWaySources': files(bundledGopherWaySources)
	}
};

// --- declaration files ---------------------------------------------------------------

const declarations = program
	.getSourceFiles()
	.filter((source) => source.fileName.startsWith(DIST.replaceAll('\\', '/')))
	.map((source) => source.fileName);
const entryFiles = ENTRIES.map((entry) => entry.file.replaceAll('\\', '/'));
declarations.sort((a, b) => {
	const ia = entryFiles.indexOf(a);
	const ib = entryFiles.indexOf(b);
	if (ia !== -1 || ib !== -1) return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
	return a.localeCompare(b);
});
const api = declarations
	.map((file) => {
		const text = readFileSync(file, 'utf8')
			.replace(/^\/\/# sourceMappingURL=.*$/m, '')
			.replace(/^export \{\};\s*$/m, '')
			.trimEnd();
		return `// ==== ${posix(file)} ====\n${text}`;
	})
	.join('\n\n');

// --- repo.yaml checks ----------------------------------------------------------------

const repoYaml = readFileSync(join(ROOT, 'ai', 'repo.yaml'), 'utf8');
function keysOf(section) {
	const lines = repoYaml.split('\n');
	const start = lines.indexOf(`${section}:`);
	if (start === -1) throw new Error(`ai/repo.yaml has no ${section}:`);
	const keys = [];
	for (const line of lines.slice(start + 1)) {
		if (/^\S/.test(line)) break;
		const match = /^ {2}(\S+):(\s|$)/.exec(line);
		if (match) keys.push(match[1]);
	}
	return keys;
}
for (const path of keysOf('paths')) {
	if (!existsSync(join(ROOT, path))) problems.push(`ai/repo.yaml paths: ${path} does not exist`);
}
const commands = keysOf('commands');
for (const name of Object.keys(pkg.scripts)) {
	if (!commands.includes(name)) problems.push(`ai/repo.yaml commands: package.json script ${name} is missing`);
}
for (const name of commands) {
	if (!(name in pkg.scripts)) problems.push(`ai/repo.yaml commands: ${name} is not a package.json script`);
}

// --- AI.md ---------------------------------------------------------------------------

const recipesDir = join(ROOT, 'ai', 'recipes');
const recipes = readdirSync(recipesDir)
	.sort()
	.map((file) => {
		const lang = file.endsWith('.svelte') ? 'svelte' : 'ts';
		return `\`\`\`${lang} file=recipes/${file}\n${readFileSync(join(recipesDir, file), 'utf8').trimEnd()}\n\`\`\``;
	});
/** A hand-written file of ai/, without its leading comment lines (notes for maintainers). */
const handWritten = (file) =>
	readFileSync(join(ROOT, 'ai', file), 'utf8')
		.replace(/^(#.*\r?\n)+/, '')
		.trim();
const facts = handWritten('facts.yaml').replaceAll('{{version}}', version);

const doc = (`# ${pkg.name} ${version} AI.md

<!-- Generated by scripts/ai/build-ai.mjs from ai/ and dist/; edit those, then npm run ai:build. -->
<!-- Code blocks only. Read in order: facts.yaml (usage), generated.yaml (exact names and codes), recipes (complete examples), repo.yaml (working on this repository), api.d.ts (every public declaration with its JSDoc). -->
<!-- Human docs: https://umn-campus-map.vercel.app/docs/en-US -->

\`\`\`yaml file=facts.yaml
${facts}
\`\`\`

\`\`\`yaml file=generated.yaml
# Read from dist/ when this file was built.${yaml(generated)}
\`\`\`

${recipes.join('\n\n')}

\`\`\`yaml file=repo.yaml
${handWritten('repo.yaml')}
\`\`\`

\`\`\`ts file=api.d.ts
${api}
\`\`\`
`).replaceAll('\r\n', '\n');

if (problems.length) {
	for (const problem of problems) console.error(problem);
	process.exit(1);
}
if (check) {
	const current = existsSync(OUT) ? readFileSync(OUT, 'utf8').replaceAll('\r\n', '\n') : '';
	if (current !== doc) {
		console.error('AI.md is out of date: run npm run ai:build.');
		process.exit(1);
	}
	console.log('AI.md is up to date.');
} else {
	writeFileSync(OUT, doc);
	console.log(`Wrote AI.md (${doc.split('\n').length} lines, ${Math.round(doc.length / 1024)} KB).`);
}
