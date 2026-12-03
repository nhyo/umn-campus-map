// Lets Node run the TypeScript sources directly: an import of `./x.js` that does not
// exist is resolved to `./x.ts` (Node 22.18+ / 23.6+ strips the types).
export async function resolve(specifier, context, next) {
	try {
		return await next(specifier, context);
	} catch (error) {
		if (specifier.endsWith('.js') && (specifier.startsWith('.') || specifier.startsWith('file:'))) {
			return next(`${specifier.slice(0, -3)}.ts`, context);
		}
		throw error;
	}
}
