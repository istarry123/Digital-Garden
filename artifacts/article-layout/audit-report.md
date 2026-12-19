# IStarry 文章详情页布局专项审计报告

日期：2026-12-19  
验收文章：

- 无目录短篇：`/posts/13-ineffable-pensive`
- 有目录长篇：`/posts/06-identity-not-number`（20 个目录项）

结论：已从布局结构上拆分“无目录单栏”和“有目录双栏”，没有修改 Markdown、文章数据结构、目录组件或锚点样式。生产构建通过，修改后真实 Chrome 验收共 **153 条断言全部通过**。

## 1. 修改前审计

### 1.1 当前 DOM 层级

修改前的 [详情页](../../src/app/posts/%5Bslug%5D/page.tsx) 没有根据 `post.toc.length` 分支出两套布局：

```text
<main>
├─ <ReadingProgress />                       fixed，顶部阅读进度线
└─ <Container width="reading">              max-width: 62rem，padding-inline: 24px
   └─ <div class="grid ... lg:grid-cols-[minmax(0,44rem)_15rem] ...">
      ├─ <article class="w-full min-w-0">
      │  ├─ 封面 wrapper → <CoverImage sizes="(min-width:1024px) 704px, 100vw" />
      │  ├─ <header> 标题 / 摘要 / 作者信息 / 标签
      │  ├─ <div class="prose max-w-none"> Markdown HTML
      │  └─ RelatedArticles / ArticleRelations / GiscusComment
      └─ <aside class="hidden lg:block">
         └─ <TableOfContents items={post.toc} />
            └─ items.length === 0 时 return null（aside 节点仍然存在）
```

### 1.2 宽度计算

外层 `Container width="reading"`：

```css
width: 100%;
max-width: 62rem;       /* 992px，含 padding */
padding-inline: 24px;
/* 内容宽度 = 992 - 24 × 2 = 944px */
```

≥1024px 时的 Grid：

```css
display: grid;
grid-template-columns: minmax(0, 44rem) 15rem;  /* 最大 704px + 240px */
column-gap: 40px;
justify-content: center;
```

轨道最大需求为 `704 + 240 + 40 = 984px`，大于实际可用的 944px。CSS Grid 将可收缩的第一列压缩为：

```text
944 − 240（目录轨道）− 40（gap） = 664px
```

因此实际正文宽度不是 704px，而是 **664px**；外层容器上限和 Grid 固定目录轨道同时起作用。

### 1.3 Markdown 内层是否还有限制

`.prose` 同时带有 `max-w-none`。修改前后实测计算样式均为 `max-width: none`，其宽度是 `auto` 填满 `<article>`。所以本次问题**不是 `.prose` 的 `65ch` 内层限制**，而是 `<article>` 被外层 Grid 压到 664px；封面、标题、摘要、作者栏、标签、正文全部共用这个宽度，左缘对齐，但整体偏窄。

### 1.4 修改前真实浏览器基线

完整数据：[修改前 report.json](before/report.json)。所有测量在深色主题、字体加载完成后进行。

| 视口 | 无目录正文 | 有目录正文 | 有目录侧栏 | 有目录目录/间距 | 目录可见 | 无目录正文中心偏差 | 文档横向溢出 |
|---:|---:|---:|---|---:|---|---:|---|
| 1440 | 664px | 664px | 240px | 40px | 显示 | −140px | 无 |
| 1920 | 664px | 664px | 240px | 40px | 显示 | −140px | 无 |
| 1280 | 664px | 664px | 240px | 40px | 显示 | −140px | 无 |
| 1024 | 664px | 664px | 240px | 40px | **仍显示** | −140px | 无 |
| 768 | 720px | 720px | 隐藏 | — | 隐藏 | 0px | 无 |
| 390 | 342px | 342px | 隐藏 | — | 隐藏 | 0px | 无 |

基线补充：

- 1440px 下容器 `x=224, width=992`，内容从 `x=248` 开始；Grid 计算值为 `664px 240px`、`column-gap: 40px`。
- 无目录文章在 ≥1024px 时仍渲染空的 `<aside class="hidden lg:block">`，计算样式为 `display:block`，占据 240px 第二轨道和 40px 间距。整组“正文 + 空目录”看似居中（组中心偏差 0），但正文自身中心比视口中心偏左 **140px**。
- 有目录文章在 1440px 时正文 `x=248…912`、目录 `x=952…1192`；目录外宽 240px，超出目标 190–220px。
- 在 1024px 时 `lg`（64rem）断点生效，侧栏依然显示，正文仍是 664px，而不是优先保障正文。
- 在 768px / 390px 时，`grid-cols-1` 生效、侧栏 `display:none`，正文分别是 720px / 342px，与原有移动体验一致；但无目录文章仍使用 Grid 容器。

### 1.5 根因定位

1. 布局模式没有与目录状态绑定：两种文章使用同一套 Grid；无条目时 `TableOfContents` 只返回 `null`，不会移除 aside 或取消第二列。
2. 外层 `reading` 容器写死 62rem，944px 的可用宽度无法容纳目标双栏所需的最小宽度（800 + 190 + 40 + 48 = 1078px 含页边距）。
3. 双栏断点 `lg = 1024px` 过早，此时目标双栏放不下，目录会挤压正文。
4. 只扩大 `max-width` 不能解决问题：空目录节点与第二轨道仍在，正文列仍受 Grid 分配影响，且有目录/无目录仍共用同一结构。
5. 封面 `sizes` 声明的 704px 与实际 664px 不一致，只影响图片源选择，不是布局根因，但应随新宽度同步。

## 2. 修改方案

新增 [ArticleLayout](../../src/components/post/article-layout.tsx)，根据是否传入 `toc` 渲染两套结构。详情页用 `post.toc.length > 0` 决定是否传入目录；无目录时不渲染 `<aside>`。

### 2.1 无目录

```text
<div class="mx-auto w-full max-w-[59rem] px-6 py-12">   block，不是 Grid
  <article class="w-full min-w-0">...</article>
</div>
```

```css
max-width: 59rem;       /* 944px，含 padding */
padding-inline: 1.5rem;
/* 正文 = 944 - 48 = 896px */
```

没有 Grid 模板、没有 aside、没有隐藏轨道。896px 落在目标 850–950px 区间，`mx-auto` 使正文真正居中；封面、标题、摘要、作者、标签、正文直接填满同一个 article。

### 2.2 有目录，≥1280px（`xl`）

```text
<div class="... max-w-[59rem] ... xl:grid xl:max-w-[70.75rem]
            xl:grid-cols-[minmax(0,52rem)_13rem]
            xl:justify-center xl:gap-x-11">
  <article class="w-full min-w-0">...</article>
  <aside class="hidden xl:block"><TableOfContents ... /></aside>
</div>
```

```css
max-width: 70.75rem;                         /* 1132px，含 padding */
display: grid;
grid-template-columns: minmax(0, 52rem) 13rem; /* 832px + 208px */
column-gap: 2.75rem;                          /* 44px */
justify-content: center;
/* 可用内容宽度 = 1132 - 48 = 1084px = 832 + 44 + 208 */
```

正文 **832px**（目标 800–850）、目录外宽 **208px**（内部列表因原有 `pr-2` 为 200px，均落在 190–220px）、间距 **44px**（目标 40–48px）。整组 1084px 相对视口居中；1440px 下正文 `x=178…1010`、目录 `x=1054…1262`，左右页边距均为 178px。

### 2.3 有目录，<1280px

根节点只应用基础 `max-w-[59rem]` 单栏类，`xl:grid` 不生效，计算样式为 `display:block; grid-template-columns:none`；`aside` 为 `display:none`。没有保留双栏 Grid，也不存在隐藏的第二列。

- 1024px：正文 **896px**，与无目录一致；目录隐藏，优先保障正文。
- 768px：正文 720px，保留左右各 24px 页边距。
- 390px：正文 342px，延续原移动端单栏体验。

选择 1280px 作为双栏断点：目标双栏包含 padding 至少约 1078px，1024px 必然放不下；1280px 能完整容纳 1132px 外层宽度且留白充足，也与项目现有 Tailwind `xl` 断点一致。

### 2.4 目录、锚点和图片

- `TableOfContents` 文件未改动；sticky、`top-24`、`max-h-[calc(100vh-7rem)]`、`overflow-y-auto`、scroll-spy、当前项自动滚入可见区全部原样复用。
- `.prose` 与 `scroll-margin-top: 6rem` 未改；原生 hash 锚点与目录点击继续避开 64px 高的粘性导航栏。
- 详情页封面 `sizes` 更新为：
  - 无目录：`(min-width: 944px) 896px, calc(100vw - 48px)`
  - 有目录：`(min-width: 1280px) 832px, (min-width: 944px) 896px, calc(100vw - 48px)`
  - 与 896 / 832 / 流式正文宽度一一对应。

## 3. 文件清单

| 文件 | 状态 | 说明 |
|---|---|---|
| [src/components/post/article-layout.tsx](../../src/components/post/article-layout.tsx) | 新增 | 独立单栏/双栏布局组件：按 `toc` 是否存在分支，1280px 起双栏，无目录不渲染 aside。 |
| [src/app/posts/[slug]/page.tsx](../../src/app/posts/%5Bslug%5D/page.tsx) | 修改 | 用 `ArticleLayout` 替换 `Container width="reading"` + 固定 Grid + 固定 aside；用 `hasToc = post.toc.length > 0` 控制；同步封面 `sizes`。正文内容 JSX 未改。 |
| [src/components/layout/container.tsx](../../src/components/layout/container.tsx) | 仅注释 | 说明详情页改由 `ArticleLayout` 负责宽度；`reading` 仍保留给时间线等阅读型长页使用。 |
| [src/components/post/related-articles.tsx](../../src/components/post/related-articles.tsx) | 仅注释 | 移除已过时的“正文列只有 44rem”说明，不改变相关文章布局。 |
| [src/app/globals.css](../../src/app/globals.css) | 仅注释 | 将长 token 溢出注释里的固定 664px 数字改为描述性说明；无 CSS 规则变化。 |
| [scripts/verify-article-layout.mjs](../../scripts/verify-article-layout.mjs) | 新增 | Playwright 实测脚本：六档视口、两篇文章、DOM 宽度/居中/对齐/溢出、封面 sizes、目录点击/滚动激活/sticky/内部滚动/隐藏时锚点。`--observe` 可采集修改前基线。 |
| [artifacts/article-layout/](.) | 新增 | 修改前/后截图、修改后 `report.json`、本报告。 |

未修改：`content/posts/**`、`src/types/**`、`src/lib/posts.ts`、`src/components/post/table-of-contents.tsx`；未引入任何依赖或 UI 库。

## 4. 关键 CSS 变化

旧：

```css
/* 容器 */ max-width: 62rem;                 /* 944px 内容 */
/* Grid */   grid-template-columns: minmax(0, 44rem) 15rem;
              column-gap: 2.5rem;
              justify-content: center;       /* ≥1024px 无条件生效 */
/* 侧栏 */   display: none;                  /* <1024px */
              display: block;                 /* ≥1024px，即使没有目录 */
```

新（由 `ArticleLayout` 的语义分支输出，Tailwind 编译为普通 CSS 工具类）：

```css
/* 公共：真正居中的外层 */
width: 100%;
margin-inline: auto;
max-width: 59rem;                              /* 含 padding，正文 896px */
padding-inline: 1.5rem;

/* 仅“有目录 + ≥1280px” */
@media (min-width: 1280px) {
  max-width: 70.75rem;                         /* 含 padding，内容 1084px */
  display: grid;
  grid-template-columns: minmax(0, 52rem) 13rem; /* 832px + 208px */
  column-gap: 2.75rem;                         /* 44px */
  justify-content: center;
}
/* 有目录且 ≥1280px 才显示 aside；<1280px 与无目录不生成 Grid/flex 轨道 */
```

不是继续把 `max-width` 从 992px 调大：**无目录移除了 Grid 和第二列；有目录重新设定正文/目录/间距的独立宽度，并把双栏展示推迟到能容纳它的 1280px。**

## 5. 修改后验收结果

环境：`next build`（Next.js 15.5.20）+ `npm start` 本地生产服务 + 系统 Chrome 159（Headless，Playwright 1.63）。高度：1440×900、1920×1080、1280×900、1024×768、768×1024、390×844。完整数据：[修改后 report.json](report.json)。

| 视口 | 无目录正文宽 / 居中偏差 | 有目录正文宽 | 有目录目录宽 / 间距 | 目录可见性（有目录文章） | 整组或正文居中偏差 | 横向溢出 |
|---:|---|---:|---:|---|---:|---|
| 1440 | 896px / 0px | 832px | 208px / 44px | 显示 | 0px（整组） | 无 |
| 1920 | 896px / 0px | 832px | 208px / 44px | 显示 | 0px（整组） | 无 |
| 1280（补充） | 896px / 0px | 832px | 208px / 44px | 显示 | 0px（整组） | 无 |
| 1024 | 896px / 0px | 896px | — | 隐藏 | 0px（正文） | 无 |
| 768 | 720px / 0px | 720px | — | 隐藏 | 0px（正文） | 无 |
| 390 | 342px / 0px | 342px | — | 隐藏 | 0px（正文） | 无 |

补充断言：

- 无目录文章在全部六档视口下：`aside` 不存在、TOC 导航不存在、根节点 `display:block`、`grid-template-columns:none`。
- 有目录文章在 1280/1440/1920px：根节点 `display:grid`，计算 `grid-template-columns: 832px 208px`、`column-gap:44px`，aside 宽 208px；1024/768/390px：根节点 `display:block`、`grid-template-columns:none`、aside `display:none`。
- 封面、header、标题、摘要、作者信息行、标签列表、`.prose` 在全部 12 个“文章 × 视口”组合中，相对 `<article>` 的左缘偏差和宽度偏差均为 **0px**。
- `.prose` 计算 `max-width:none`，正文没有新的内层宽度上限。
- 封面 `sizes` 属性与设计一致；实测 1440px 桌面加载 `w=1080` 优化图，390px 移动端加载 `w=384`。
- 所有 12 个组合 `document.documentElement.scrollWidth === clientWidth`，无横向滚动；`pageerror` 为 0。

### 5.1 目录与锚点回归

测试文章有 20 个目录项、22 个带 `id` 的标题（含正文 H1 与文末关系区标题；目录只取 H2/H3）。目录自身代码零改动。

| 检查项 | 实测结果 |
|---|---|
| 1440px 点击第 3 项 | hash 变为 `#2-身份原则把标识和主键分开`；目标标题 `top=95.72px`，在 64px 导航栏下方可见；该项获得 `aria-current="location"`。 |
| 滚动到中段“细节二：报废设备仍保留序号归属” | 激活项同步切换；目录 `position:sticky`，`top=96px`。 |
| 滚到最后一个目录章节 | 激活项为 `#9-复盘业务标识什么时候可以做唯一键`，且仍在目录可视区。 |
| 1440 / 1280px 长目录内部滚动 | 目录 `overflow-y:auto`，`scrollHeight=919 > clientHeight=788`；末项激活后 `scrollTop=131px`，只滚动目录，不改变整页锚点。 |
| 1920px | 目录内容高度 919 = 可视高度 919，无需内部滚动；sticky、激活、点击定位全部通过。 |
| 隐藏目录的 1024 / 768 / 390px | 目录元素不可见/零尺寸；原生 hash 定位仍将目标标题放在 `top≈96px`（实测 95.94 / 96.19 / 95.75px），未被导航栏遮挡。 |

### 5.2 构建与静态检查

- `npm run build`：成功，97 个静态页面生成，`/posts/[slug]` 路由正常产出。
- `npx tsc --noEmit`：通过。
- ESLint（新增/修改源码与验收脚本）：通过。
- `git diff --check`、`node --check scripts/verify-article-layout.mjs`：通过。
- 浏览器测试：**153 / 153** 条断言通过（含 12 档“无未捕获 pageerror”检查）。

说明：控制台仍有与修改前相同的环境噪声——本地生产服务请求 `/_vercel/insights/script.js` 返回 404、头像域名 `img.istarry.top` DNS 解析失败、第三方脚本的 unload 策略提示；无页面脚本异常，封面与布局正常，不属于本次布局回归。

## 6. 测试截图

所有截图均为系统 Chrome 真实渲染（深色主题、字体就绪、动画与过渡冻结、1440/1920/1280/1024/768/390 宽度）。每个单元格为“修改前 → 修改后”。

| 视口 | 无目录文章 | 有目录文章 |
|---:|---|---|
| 1440×900 | [修改前](before/viewport-no-toc-1440.png) → [修改后](viewport-no-toc-1440.png) | [修改前](before/viewport-with-toc-1440.png) → [修改后](viewport-with-toc-1440.png) |
| 1920×1080 | [修改前](before/viewport-no-toc-1920.png) → [修改后](viewport-no-toc-1920.png) | [修改前](before/viewport-with-toc-1920.png) → [修改后](viewport-with-toc-1920.png) |
| 1280×900（补充） | [修改前](before/viewport-no-toc-1280.png) → [修改后](viewport-no-toc-1280.png) | [修改前](before/viewport-with-toc-1280.png) → [修改后](viewport-with-toc-1280.png) |
| 1024×768 | [修改前](before/viewport-no-toc-1024.png) → [修改后](viewport-no-toc-1024.png) | [修改前](before/viewport-with-toc-1024.png) → [修改后](viewport-with-toc-1024.png) |
| 768×1024 | [修改前](before/viewport-no-toc-768.png) → [修改后](viewport-no-toc-768.png) | [修改前](before/viewport-with-toc-768.png) → [修改后](viewport-with-toc-768.png) |
| 390×844 | [修改前](before/viewport-no-toc-390.png) → [修改后](viewport-no-toc-390.png) | [修改前](before/viewport-with-toc-390.png) → [修改后](viewport-with-toc-390.png) |

目录交互（有目录文章）：

- 1440px：[点击目录后中段滚动跟随、sticky 与激活态](toc-active-with-toc-1440.png)
- 1920px：[点击目录后中段滚动跟随、sticky 与激活态](toc-active-with-toc-1920.png)

### 关键修改后截图

1440px 无目录：896px 居中单栏，封面、标题、摘要、作者信息与正文同宽。

![1440px 无目录文章修改后](viewport-no-toc-1440.png)

1440px 有目录：832px 正文 + 44px 间距 + 208px 目录，整组居中。

![1440px 有目录文章修改后](viewport-with-toc-1440.png)

1024px 有目录文章：目录隐藏，正文占 896px 单栏。

![1024px 有目录文章修改后](viewport-with-toc-1024.png)

## 7. 复现命令

```powershell
# 生产构建
npm run build
npm start -- --hostname 127.0.0.1 --port 3000

# 修改后六档视口验收（输出到 artifacts/article-layout/）
node scripts/verify-article-layout.mjs

# 如需重新采集修改前基线（先切回旧布局并重建）
$env:OUT_DIR = "artifacts/article-layout/before"
node scripts/verify-article-layout.mjs --observe
```

脚本默认在 `CHROME_PATH`、系统 Chrome、系统 Edge 中寻找浏览器；`BASE_URL` 默认为 `http://127.0.0.1:3000`。
