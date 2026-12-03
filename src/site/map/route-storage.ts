// Project module: favourites, saved routes, history and preferences.
//
// The map library stores nothing. This module keeps the *request* (endpoints and
// preferences), not the PlannedRoute: geometry and edge ids belong to one data version,
// so a saved route is planned again when it is opened. localStorage here; swap the
// `StorageBackend` for your database API to sync across devices.
import type { HybridRouteEndpoint, HybridRoutePreferences } from '#lib/routing.js';

export interface FavoritePlace {
	id: string;
	label: string;
	endpoint: HybridRouteEndpoint;
	createdAt: string;
}

export interface SavedRoute {
	id: string;
	name: string;
	origin: HybridRouteEndpoint;
	destination: HybridRouteEndpoint;
	preferences: Partial<HybridRoutePreferences>;
	allowFullExternalFallback: boolean;
	/** `manifest.version` of the data the route was planned with. */
	dataVersion: string;
	createdAt: string;
}

export interface RouteHistoryEntry extends Omit<SavedRoute, 'name'> {
	/** Summary at planning time, for the list only. */
	distanceMeters: number;
	routeStrategy: string;
}

export interface RouteStore {
	version: 1;
	favorites: FavoritePlace[];
	savedRoutes: SavedRoute[];
	history: RouteHistoryEntry[];
	preferences: Partial<HybridRoutePreferences>;
}

export interface StorageBackend {
	read(key: string): string | null;
	write(key: string, value: string): void;
}

const KEY = 'umn-route-store';
const HISTORY_LIMIT = 20;

const empty = (): RouteStore => ({ version: 1, favorites: [], savedRoutes: [], history: [], preferences: {} });

const browserStorage: StorageBackend = {
	read: (key) => {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	},
	write: (key, value) => {
		try {
			localStorage.setItem(key, value);
		} catch {
			// Private mode or quota: the store simply does not persist.
		}
	}
};

const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export function createRouteStorage(backend: StorageBackend = browserStorage) {
	const load = (): RouteStore => {
		try {
			const parsed = JSON.parse(backend.read(KEY) ?? 'null') as RouteStore | null;
			return parsed?.version === 1 ? { ...empty(), ...parsed } : empty();
		} catch {
			return empty();
		}
	};
	const save = (store: RouteStore) => backend.write(KEY, JSON.stringify(store));
	const update = (change: (store: RouteStore) => void) => {
		const store = load();
		change(store);
		save(store);
		return store;
	};

	return {
		load,
		addFavorite: (label: string, endpoint: HybridRouteEndpoint) =>
			update((s) => s.favorites.push({ id: newId(), label, endpoint, createdAt: new Date().toISOString() })),
		removeFavorite: (id: string) => update((s) => (s.favorites = s.favorites.filter((f) => f.id !== id))),
		saveRoute: (route: Omit<SavedRoute, 'id' | 'createdAt'>) =>
			update((s) => s.savedRoutes.unshift({ ...route, id: newId(), createdAt: new Date().toISOString() })),
		removeRoute: (id: string) => update((s) => (s.savedRoutes = s.savedRoutes.filter((r) => r.id !== id))),
		addHistory: (entry: Omit<RouteHistoryEntry, 'id' | 'createdAt'>) =>
			update((s) => {
				s.history.unshift({ ...entry, id: newId(), createdAt: new Date().toISOString() });
				s.history = s.history.slice(0, HISTORY_LIMIT);
			}),
		clearHistory: () => update((s) => (s.history = [])),
		setPreferences: (preferences: Partial<HybridRoutePreferences>) =>
			// allowFullExternalFallback is a per-request choice: never remember it as a default.
			update((s) => {
				const rest: Partial<HybridRoutePreferences> = { ...preferences };
				delete rest.allowFullExternalFallback;
				s.preferences = rest;
			})
	};
}

export type RouteStorage = ReturnType<typeof createRouteStorage>;
