// /AI.md: the package for AI agents (built by npm run ai:build, committed at the repository root).
import text from '../../../AI.md?raw';

export const prerender = true;

export const GET = () => new Response(text, { headers: { 'content-type': 'text/markdown; charset=utf-8' } });
