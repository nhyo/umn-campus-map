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
		/** Gopher Way data folder for the standalone site; empty = bundled copy, `none` = off. */
		readonly VITE_GOPHER_WAY_DATA_URL?: string;
	}
}

export {};
