// See https://svelte.dev/docs/kit/types#app.d.ts
// for information about these interfaces
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		// interface PageData {}
		// interface PageState {}
		// interface Platform {}
	}

	interface ImportMetaEnv {
		/** Base URL of the Gopher Way GeoJSON files for the standalone site. */
		readonly VITE_GOPHER_WAY_DATA_URL?: string;
	}
}

export {};
