---
title: 文档站点开发、构建和部署
description: 技术文档在 umn-campus-map 网站仓库中的位置、本地开发、双语内容的编写规则、检查命令、构建和与在线地图一起部署。
---

# 文档站点开发、构建和部署

技术文档是在线地图网站 [umn-campus-map.vercel.app](https://umn-campus-map.vercel.app/) 的一部分：同一个仓库（`nhyo/umn-campus-map`）、同一个 SvelteKit 应用、同一个构建命令和同一个 Vercel 部署。地图在 `/`，文档在 `/docs`。

## 目录结构 {#layout}

```text
umn-campus-map/
  docs/
    zh-CN/*.md                 中文页面（默认语言）
    en-US/*.md                 英文页面（文件名、标题锚点、代码块与中文一一对应）
  scripts/docs/
    check-docs.mjs             检查两种语言的页面、锚点、代码块是否对应
    extract-snippets.mjs       把代码块抽到 .snippets/ 中做类型检查
    code-strings.mjs           代码块中中文字符串的英文对照
    build-en.mjs               按中文页的代码块填充英文页的代码块
  src/
    lib/                       地图库（打包进 npm 包；文档代码不在这里）
    routes/+page.svelte        地图首页
    routes/docs/               文档路由：/docs、/docs/[lang]/[...slug]、/docs/[lang]/demo、/docs/search/[lang].json
    hooks.server.ts            按文档语言设置 <html lang>（zh-CN / en-US）
    site/AboutPanel.svelte     地图首页、About 面板（含文档入口）
    site/docs/                 文档外壳：i18n、导航、Markdown 渲染、搜索、组件、样式
    site/docs/content.server.ts 构建时读取 Markdown，生成导航 / 搜索索引 / 版本信息
    site/map/                  封装模块示例（route-data、route-planner……）
    site/components/           界面组件示例和路线 Demo
```

文档代码全部在 `src/site/` 和 `src/routes/docs/` 中，`svelte-package` 只打包 `src/lib/`，所以 npm 包的内容不受影响。Markdown、`marked`、`highlight.js`、`mermaid` 只是 `devDependencies`。

## 本地开发 {#dev}

```powershell
cd umn-campus-map
npm install
npm run dev
```

打开 `http://localhost:5173/` 是地图，`http://localhost:5173/docs` 是文档（第一次进入中文，之后进入上次使用的语言）。修改 `docs/**/*.md` 后页面自动刷新。

## 编写内容 {#writing}

- 每个页面有两份：`docs/zh-CN/<slug>.md` 和 `docs/en-US/<slug>.md`。**分别撰写**，不是机器翻译。
- 页面顺序和分组在 `src/site/docs/nav.ts` 的 `NAV_GROUPS` 中；新页面需要加进去。
- 文件开头的 front matter：`title`、`description`、`sources`（本页说明的地图库源文件，页面底部生成 GitHub 链接）。
- 标题锚点写在标题后：`## 安装 {#install}`。**两种语言用同一个锚点**，切换语言时才能停在同一节。
- 代码块在两种语言中相同；中文页代码里的中文注释和字符串，在英文页中按 `scripts/docs/code-strings.mjs` 的对照表替换为英文：`node scripts/docs/build-en.mjs` 填充英文页的代码块，`check:docs` 检查它们。
- 提示框：`> [!NOTE]`、`> [!TIP]`、`> [!WARNING]`、`> [!DANGER]`、`> [!IMPORTANT]`。
- 图：` ```mermaid ` 代码块，在浏览器中渲染，同时保留可展开的源码。
- 站内链接写相对 slug：`[端点解析](endpoints#floors)`，渲染时会补上 `/docs/<当前语言>/`。
- 嵌入路线 Demo：单独一行 `<div data-embed="route-demo"></div>`。
- 代码块默认参与类型检查（`ts`、`svelte`）；不能独立编译的片段写成 ` ```ts no-check `。

## 检查 {#checks}

| 命令 | 检查 |
|---|---|
| `npm run check:docs` | 每个导航页面两种语言都存在；两种语言的标题锚点集合相同；英文代码块等于中文代码块按对照表替换后的结果；站内链接指向存在的页面和锚点 |
| `npm run check:snippets` | 把所有 `ts` / `svelte` 代码块（`no-check` 除外）抽到 `.snippets/`，用 `tsc` 和 `svelte-check` 对地图库源码做类型检查；`ai/recipes/` 下的示例也一起检查 |
| `npm run check` | 整个应用（地图、文档、地图库）的 `svelte-check` |
| `npm test` | 地图库的路线测试 |
| `npm run check:ai` | 重新打包 `dist/`，确认仓库根目录的 `AI.md` 与生成结果一致；`ai/repo.yaml` 中列出的路径都存在，`commands` 与 `package.json` 的脚本一一对应 |
| `npm run build` | 构建网站（预渲染全部文档页面；任何 404 链接或不存在的锚点都会让构建失败），然后 `svelte-package` 打包地图库 |

## 构建和部署 {#deploy}

文档没有单独的部署。推送到 `main` 后，Vercel 用仓库原有的设置构建整个网站（`npm run build`，`@sveltejs/adapter-auto` 在 Vercel 上使用 Vercel 适配器），地图和文档一起上线：

| 地址 | 内容 |
|---|---|
| `https://umn-campus-map.vercel.app/` | 在线地图 |
| `https://umn-campus-map.vercel.app/docs` | 进入上次使用的语言，默认中文 |
| `https://umn-campus-map.vercel.app/docs/zh-CN` | 中文文档首页 |
| `https://umn-campus-map.vercel.app/docs/en-US` | English documentation |
| `https://umn-campus-map.vercel.app/docs/zh-CN/api` | API 参考 |
| `https://umn-campus-map.vercel.app/AI.md` | 给 AI 的单文件说明（见[给 AI 的文件](#ai)） |
| `https://umn-campus-map.vercel.app/llms.txt` | 按 llmstxt.org 约定的索引，指向 `AI.md` 和英文文档各页 |

文档页面是预渲染的静态 HTML；搜索索引是预渲染的 `/docs/search/zh-CN.json` 和 `/docs/search/en-US.json`。文档不需要任何环境变量或 API Key。

## 给 AI 的文件 {#ai}

`AI.md` 把整个包写成一个只含代码块的文件，供 AI 编程工具在使用这个库或开发这个仓库时读取。它不是给人读的文档，内容按下面的顺序排列：

| 代码块 | 来源 | 内容 |
|---|---|---|
| `facts.yaml` | `ai/facts.yaml`（手写） | 安装、入口的选择、规划阶段、结果的读法、数据、地图组件、部署和常见问题 |
| `generated.yaml` | 构建结果 `dist/` | 每个入口的全部导出；路线状态、策略、阶段、模式、错误代码、警告代码、步骤种类和字段；默认偏好和代价常量；附带数据文件和大小 |
| `recipes/*` | `ai/recipes/`（手写） | 常见任务的完整示例，由 `check:snippets` 做类型检查（第一行带 `// check: off` 的除外） |
| `repo.yaml` | `ai/repo.yaml`（手写） | 仓库目录、命令、发布步骤和常见改动要改的文件 |
| `api.d.ts` | 构建结果 `dist/` | 全部类型声明，含 JSDoc |

同一份 `AI.md` 出现在三处：仓库根目录、npm 包（`node_modules/umn-campus-map/AI.md`）和网站 `/AI.md`；`/llms.txt` 指向它。

- 生成：`npm run ai:build`（`prepack` 也会运行，所以 `npm pack` 打出的包总是最新的）。
- 改了 API、`ai/` 下的文件或版本号之后运行 `npm run ai:build`，并提交 `AI.md`；`npm run check:ai` 在它过时时失败。
- 用法上的新事实写进 `ai/facts.yaml`，新的常见任务写成 `ai/recipes/` 下的一个文件。

## 站点功能的实现 {#features}

| 功能 | 实现 |
|---|---|
| 地图 ↔ 文档 | 地图顶栏的 Documentation、About 面板的 Technical documentation；文档顶栏的“返回地图”。这些链接整页加载（`data-sveltekit-reload`），文档的全局样式不会进入地图页面 |
| 语言路由 | `/docs/[lang]/[...slug]`；`lang` 只能是 `zh-CN` / `en-US`，其他值 404 |
| 默认语言 | `/docs` 读取 `localStorage` 的 `docs-lang`（或同名 cookie），没有时进入 `zh-CN` |
| 语言切换 | 顶栏的“中文 / English”：保留页面、当前可见章节（锚点）和 `?q=`；写入 `localStorage` 和 cookie |
| `<html lang>` | `hooks.server.ts` 在文档页面设为 `zh-CN` / `en-US`，预渲染页面也正确；站内切换语言后由文档布局同步 |
| 未翻译页面 | 一种语言缺页时显示另一种语言的内容和提示（当前所有页面都有两种语言） |
| 搜索 | 构建时按 h2 / h3 切分每页内容，生成每种语言的 JSON 索引；浏览器端多词匹配；结果标出语言；`Ctrl+K` 或 `/` 打开，`?q=` 可分享 |
| 目录 | 页面右侧，滚动时高亮当前章节；窄屏隐藏 |
| 代码 | highlight.js 构建时高亮；复制按钮 |
| 深色模式 | 跟随系统，可手动切换并记住（`localStorage` 的 `docs-theme`） |
| 版本 | 顶栏显示地图库版本和路线数据版本（构建时读取 `package.json` 和 `src/lib/data/routing/manifest.json`） |
| 路线 Demo | `/docs/[lang]/demo`；也嵌入在 [混合路线](hybrid-routing#demo) 页中。直接使用 `src/lib` 中的 `CampusMap`、`loadRouteGraph`、`planHybridRoute`、`getRouteInstructions`、`validatePlannedRoute` 和打包数据 |

## 导入路径 {#imports}

文档正文中的示例按使用方的写法导入（`umn-campus-map/routing`），因为使用方通过 npm 包使用地图库。仓库内的文档代码则沿用本仓库的约定，用 `package.json` 的 `imports` 子路径：

| 写法 | 指向 |
|---|---|
| `#lib`、`#lib/routing.js` | `src/lib/`（地图库源码） |
| `#site/map/route-data.js` 等 | `src/site/`（网站和文档代码） |

把 `src/site/map/*.ts` 复制到自己的应用时，把 `#lib/routing.js` 换成 `umn-campus-map/routing`，`#lib` 换成 `umn-campus-map`，`#site/` 换成自己的路径（Kit 2 的 `$lib/`）。
