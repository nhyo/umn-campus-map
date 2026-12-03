// UI strings of the docs site. Page content lives in docs/<lang>/*.md; these are only
// the strings of the shell (header, navigation, search, buttons, errors).
export const LANGS = ['zh-CN', 'en-US'] as const;
export type Lang = (typeof LANGS)[number];
export const DEFAULT_LANG: Lang = 'zh-CN';

export const isLang = (value: string | undefined | null): value is Lang =>
	!!value && (LANGS as readonly string[]).includes(value);

/** The other language (for the switcher and the fallback banner). */
export const otherLang = (lang: Lang): Lang => (lang === 'zh-CN' ? 'en-US' : 'zh-CN');

export const LANG_NAMES: Record<Lang, string> = { 'zh-CN': '中文', 'en-US': 'English' };

export const SITE_TITLE = 'UMN-Campus-Map-Project-Integration-Technical-Documentation';

const zh = {
	siteShort: 'UMN Campus Map 集成文档',
	skipToContent: '跳到正文',
	menu: '目录',
	closeMenu: '关闭目录',
	search: '搜索',
	searchPlaceholder: '搜索 API、字段、警告……',
	searchHint: '输入关键词；空格分隔多个词（全部匹配）。',
	searchLoading: '正在加载搜索索引……',
	searchError: '搜索索引加载失败，请刷新后重试。',
	searchNoResults: '没有找到匹配的内容。',
	searchResults: (n: number) => `${n} 条结果`,
	searchKeys: '↑↓ 选择 · Enter 打开 · Esc 关闭',
	onThisPage: '本页目录',
	previous: '上一页',
	next: '下一页',
	copy: '复制',
	copied: '已复制',
	copyFailed: '复制失败',
	themeLight: '浅色',
	themeDark: '深色',
	toggleTheme: '切换深色模式',
	language: '语言',
	version: '版本',
	docsVersion: '文档版本',
	libraryVersion: '地图库版本',
	dataVersion: '路线数据版本',
	dataGenerated: '数据生成时间',
	versionNote: '本文档只对应 umn-campus-map 0.8.0；其他版本的 API 可能不同。',
	viewSource: '对应源码',
	pageSource: '本页源文件',
	fallbackTitle: '此页面尚未翻译',
	fallbackBody: '下面显示的是英文原文。',
	notFoundTitle: '页面不存在',
	notFoundBody: '这个地址没有对应的文档页面。',
	backHome: '返回文档首页',
	anchorLink: '链接到本节',
	callout: { NOTE: '说明', TIP: '提示', WARNING: '警告', DANGER: '危险', IMPORTANT: '重要' },
	mermaidSource: '查看 Mermaid 源码',
	mermaidError: '流程图渲染失败，下面是 Mermaid 源码。',
	demo: '路线 Demo',
	backToMap: '返回地图',
	chooseLanguage: '选择文档语言',
	redirecting: '正在跳转到你上次使用的语言……',
	github: 'GitHub'
};

type Strings = typeof zh;

const en: Strings = {
	siteShort: 'UMN Campus Map Integration Docs',
	skipToContent: 'Skip to content',
	menu: 'Contents',
	closeMenu: 'Close contents',
	search: 'Search',
	searchPlaceholder: 'Search APIs, fields, warnings…',
	searchHint: 'Type keywords; separate words with spaces (all must match).',
	searchLoading: 'Loading the search index…',
	searchError: 'The search index could not be loaded. Reload and try again.',
	searchNoResults: 'Nothing matches.',
	searchResults: (n: number) => `${n} result${n === 1 ? '' : 's'}`,
	searchKeys: '↑↓ select · Enter open · Esc close',
	onThisPage: 'On this page',
	previous: 'Previous',
	next: 'Next',
	copy: 'Copy',
	copied: 'Copied',
	copyFailed: 'Copy failed',
	themeLight: 'Light',
	themeDark: 'Dark',
	toggleTheme: 'Toggle dark mode',
	language: 'Language',
	version: 'Version',
	docsVersion: 'Docs version',
	libraryVersion: 'Library version',
	dataVersion: 'Routing data version',
	dataGenerated: 'Data generated',
	versionNote: 'These docs cover umn-campus-map 0.8.0 only; other versions may have different APIs.',
	viewSource: 'Source',
	pageSource: 'Page source',
	fallbackTitle: 'This page is not translated yet',
	fallbackBody: 'The Chinese original is shown below.',
	notFoundTitle: 'Page not found',
	notFoundBody: 'There is no docs page at this address.',
	backHome: 'Back to the docs home',
	anchorLink: 'Link to this section',
	callout: { NOTE: 'Note', TIP: 'Tip', WARNING: 'Warning', DANGER: 'Danger', IMPORTANT: 'Important' },
	mermaidSource: 'Show Mermaid source',
	mermaidError: 'The diagram could not be rendered; its Mermaid source is below.',
	demo: 'Route demo',
	backToMap: 'Back to map',
	chooseLanguage: 'Choose the docs language',
	redirecting: 'Taking you to the language you used last…',
	github: 'GitHub'
};

export const STRINGS: Record<Lang, Strings> = { 'zh-CN': zh, 'en-US': en };
export const t = (lang: Lang) => STRINGS[lang];

/** Where the chosen language is remembered (localStorage and a cookie of the same name). */
export const LANG_STORAGE_KEY = 'docs-lang';
