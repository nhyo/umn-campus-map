// task: deploy as a static site (SvelteKit adapter-static); vite.config.ts
// check: off (needs @sveltejs/adapter-static installed in your app)
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// SvelteKit 3: configuration goes to the sveltekit() plugin (svelte.config.js is no longer read).
// The build copies the routing / Gopher Way data files to build/_app/immutable/assets/;
// the host must serve them as files (no SPA fallback for those paths).
export default defineConfig({ plugins: [sveltekit({ adapter: adapter() })] });
