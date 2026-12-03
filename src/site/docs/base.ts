import { resolve } from '$app/paths';

/** The app's base path ('' or '/sub/path'), from `paths.base` in vite.config.ts. */
export const base = resolve('/').replace(/\/$/, '');
