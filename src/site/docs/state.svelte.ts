// Client state shared by the docs shell components.
import { LANG_STORAGE_KEY, type Lang } from './i18n.js';

export const docsState = $state({
	/** Anchor of the section currently in view (kept when switching language). */
	activeHeading: '',
	searchOpen: false,
	/** Kept in the URL as ?q= while the search is open, so it survives a language switch. */
	searchQuery: '',
	sidebarOpen: false
});

/** Remembers the language in localStorage and a cookie (a server-rendered app can read the cookie). */
export function rememberLang(lang: Lang) {
	try {
		localStorage.setItem(LANG_STORAGE_KEY, lang);
	} catch {
		// Storage can be blocked; the URL still carries the language.
	}
	document.cookie = `${LANG_STORAGE_KEY}=${lang}; path=/; max-age=31536000; SameSite=Lax`;
}

export function savedLang(): string | null {
	try {
		const stored = localStorage.getItem(LANG_STORAGE_KEY);
		if (stored) return stored;
	} catch {
		// ignore
	}
	return document.cookie.match(new RegExp(`(?:^|; )${LANG_STORAGE_KEY}=([^;]+)`))?.[1] ?? null;
}
