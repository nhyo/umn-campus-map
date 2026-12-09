// What a Vite build copies from the routing entries: umn-campus-map/routing/core must
// not bring the bundled UMN routing files; umn-campus-map/routing still does.
import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const LIB = fileURLToPath(new URL('../src/lib/', import.meta.url)).replaceAll('\\', '/');
const DATA_FILE = /^(manifest|nodes|edges|access-points|vertical-connectors|segment-attributes|route-status|outdoor-network|buildings)-[\w-]+\.(geojson|json)$/;

const dirs = [];
after(() => Promise.all(dirs.map((dir) => rm(dir, { recursive: true, force: true }))));

/** Builds an entry that imports `names` from `module` and lists the routing files in the output. */
async function dataFilesIn(module, names) {
	const root = await mkdtemp(join(tmpdir(), 'umn-campus-map-bundle-'));
	dirs.push(root);
	const entry = join(root, 'entry.js');
	await writeFile(entry, `import { ${names.join(', ')} } from '${LIB}${module}';\nconsole.log(${names.join(', ')});\n`);
	await build({
		configFile: false,
		root,
		logLevel: 'silent',
		build: { outDir: join(root, 'out'), emptyOutDir: true, rollupOptions: { input: entry } }
	});
	const files = await readdir(join(root, 'out'), { recursive: true });
	return files.map((file) => file.split(/[/\\]/).pop()).filter((name) => DATA_FILE.test(name));
}

describe('bundled routing files in a Vite build', { timeout: 120_000 }, () => {
	it('routing/core copies none of them', async () => {
		assert.deepEqual(await dataFilesIn('routing-core.ts', ['DATA_FORMAT_VERSION']), []);
		assert.deepEqual(await dataFilesIn('routing-core.ts', ['planHybridRoute', 'createFallbackRoutePlanner', 'loadRouteGraph']), []);
	});

	it('routing still copies all nine', async () => {
		assert.equal((await dataFilesIn('routing.ts', ['DATA_FORMAT_VERSION'])).length, 9);
	});
});
