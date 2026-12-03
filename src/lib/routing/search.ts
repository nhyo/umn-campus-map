// Building search providers: local (map index and routing data), remote (any search
// service through host-supplied mappers), and a fallback chain.
import type { CampusMapIndex } from '../types.js';
import type { RouteGraph } from './graph.js';
import type {
	BuildingSearchProvider,
	BuildingSearchRequest,
	BuildingSearchResult,
	HybridRouteEndpoint,
	RemoteProviderOptions
} from './hybrid-types.js';
import { callRemote } from './remote.js';

const normalize = (text: string) =>
	text
		.toLowerCase()
		.normalize('NFKD')
		.replace(/[̀-ͯ]/g, '')
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();

interface Entry {
	buildingId: string;
	name: string;
	terms: string[];
	lat?: number;
	lng?: number;
	site?: string | null;
}

export interface LocalBuildingSearchOptions {
	/** Adds every building of the routing data (not only Gopher Way buildings). */
	graph?: RouteGraph;
	/** Extra names per building id, for example abbreviations or official names. */
	aliases?: Record<string, string[]>;
	providerId?: string;
}

/**
 * Searches the map index (Gopher Way buildings) and, with `graph`, every building in
 * the routing data. Exact matches on id, code, name or alias come first; otherwise
 * buildings containing every word of the query. Positions are label points for
 * display; use `searchResultToEndpoint()` to route to a result.
 */
export function createLocalBuildingSearchProvider(
	index: CampusMapIndex | null,
	options: LocalBuildingSearchOptions = {}
): BuildingSearchProvider {
	const providerId = options.providerId ?? 'local';
	const entries = new Map<string, Entry>();
	for (const building of index?.buildings ?? []) {
		const [[south, west], [north, east]] = building.bounds;
		entries.set(building.id, {
			buildingId: building.id,
			name: building.name,
			terms: [building.id, building.code ?? '', building.name],
			lat: (south + north) / 2,
			lng: (west + east) / 2,
			site: building.code?.slice(0, 2) ?? null
		});
	}
	for (const building of options.graph?.buildings ?? []) {
		const existing = entries.get(building.id);
		if (existing) {
			existing.terms.push(building.name);
			continue;
		}
		entries.set(building.id, {
			buildingId: building.id,
			name: building.name,
			terms: [building.id, building.name],
			lat: building.labelPoint?.[1],
			lng: building.labelPoint?.[0],
			site: building.site
		});
	}
	for (const [id, names] of Object.entries(options.aliases ?? {})) entries.get(id)?.terms.push(...names);
	const list = [...entries.values()].map((entry) => ({ ...entry, normalized: entry.terms.filter(Boolean).map(normalize) }));

	return {
		id: providerId,
		async search({ query, limit = 8, campus }: BuildingSearchRequest) {
			const q = normalize(query);
			if (!q) return [];
			const words = q.split(' ');
			const pool = campus ? list.filter((e) => !e.site || e.site === campus) : list;
			const exact = pool.filter((e) => e.normalized.includes(q));
			const result = (e: (typeof list)[number], matchType: 'exact' | 'fuzzy', score: number): BuildingSearchResult => ({
				buildingId: e.buildingId,
				name: e.name,
				providerId,
				matchType,
				score,
				lat: e.lat,
				lng: e.lng,
				label: e.name
			});
			if (exact.length) return exact.slice(0, limit).map((e) => result(e, 'exact', 1));
			return pool
				.map((e) => {
					const haystack = e.normalized.join(' ');
					const hits = words.filter((w) => haystack.includes(w)).length;
					const prefix = e.normalized.some((t) => t.startsWith(q)) ? 0.2 : 0;
					return { e, score: hits === words.length ? Math.min(0.95, 0.6 + prefix + q.length / (haystack.length + 20)) : 0 };
				})
				.filter((x) => x.score > 0)
				.sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name))
				.slice(0, limit)
				.map((x) => result(x.e, 'fuzzy', Number(x.score.toFixed(2))));
		}
	};
}

/**
 * Search through any service. `responseMapper` must return results in this package's
 * terms: `buildingId` (an id of the routing data, for example `01-165`) and optionally
 * `floor`, `accessPointId`, `lat`, `lng`.
 */
export function createRemoteBuildingSearchProvider(
	options: RemoteProviderOptions<BuildingSearchRequest, BuildingSearchResult[]>
): BuildingSearchProvider {
	return {
		id: options.providerId,
		async search(request) {
			const results = await callRemote(options, request);
			if (!Array.isArray(results)) throw new Error(`${options.providerId}: responseMapper must return an array`);
			return results
				.filter((r) => r && typeof r.buildingId === 'string')
				.map((r) => ({ ...r, providerId: options.providerId, matchType: 'external' as const }));
		}
	};
}

/**
 * Local exact → local fuzzy → external → nothing: returns the first provider's
 * non-empty answer. A failing provider is skipped.
 */
export function createFallbackBuildingSearchProvider(
	providers: BuildingSearchProvider[],
	onError?: (providerId: string, error: unknown) => void
): BuildingSearchProvider {
	return {
		id: providers.map((p) => p.id).join('>'),
		async search(request) {
			for (const provider of providers) {
				try {
					const results = await provider.search(request);
					if (results.length) return results;
				} catch (error) {
					onError?.(provider.id, error);
				}
			}
			return [];
		}
	};
}

/** Turns a search result into a route endpoint (building / access point, never its label point). */
export function searchResultToEndpoint(result: BuildingSearchResult): HybridRouteEndpoint {
	return {
		buildingId: result.accessPointId ? undefined : result.buildingId,
		accessPointId: result.accessPointId,
		nodeId: result.nodeId,
		floor: result.floor,
		label: result.label ?? result.name
	};
}
