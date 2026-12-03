import type { RemoteProviderOptions } from './hybrid-types.js';

/**
 * Calls a remote service for a provider. The URL, headers and any key come from the
 * host app's `endpoint`, `requestMapper` and `fetcher`; nothing is stored here.
 */
export async function callRemote<Request, Result>(
	options: RemoteProviderOptions<Request, Result>,
	request: Request
): Promise<Result> {
	const { url, init } = options.requestMapper?.(request, options.endpoint) ?? { url: options.endpoint };
	const doFetch = options.fetcher ?? fetch;
	const response = await doFetch(url, init);
	if (!response.ok) throw new Error(`${options.providerId}: HTTP ${response.status}`);
	return options.responseMapper(await response.json(), request);
}
