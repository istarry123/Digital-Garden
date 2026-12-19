/**
 * 文章详情页布局验收 —— 真实浏览器测宽 + 截图 + 目录交互回归。
 *
 *   node scripts/verify-article-layout.mjs --observe
 *   node scripts/verify-article-layout.mjs
 *
 * --observe 只采集当前状态（用于修改前基线），不做目标断言。
 * 默认模式按需求断言，并把报告与截图写到 artifacts/article-layout/。
 *
 * 本机若没有 Playwright 下载版 Chromium，会优先使用环境变量 CHROME_PATH，
 * 其次使用系统 Chrome / Edge。BASE_URL 默认 http://127.0.0.1:3000。
 */

import { chromium } from "playwright";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

const BASE_URL = process.env.BASE_URL ?? "http://127.0.0.1:3000";
const OBSERVE = process.argv.includes("--observe");
const OUT_DIR =
  process.env.OUT_DIR ??
  (OBSERVE ? ".design/layout-audit/before" : "artifacts/article-layout");

const BROWSER_CANDIDATES = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
].filter(Boolean);
const executablePath = BROWSER_CANDIDATES.find((candidate) =>
  existsSync(candidate),
);

const POSTS = [
  { key: "no-toc", slug: "13-ineffable-pensive", hasToc: false },
  { key: "with-toc", slug: "06-identity-not-number", hasToc: true },
];

const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
  { width: 1280, height: 900 },
  { width: 1024, height: 768 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 },
];

const records = [];
const failures = [];

function check(record, label, condition, detail) {
  if (!condition) {
    failures.push(`${record.id} :: ${label} :: ${detail}`);
  }
  return { label, pass: Boolean(condition), detail };
}

async function readTopState() {
  const round = (value) => Math.round(value * 100) / 100;
  return {
    scrollY: round(window.scrollY),
    docClientWidth: document.documentElement.clientWidth,
    docScrollWidth: document.documentElement.scrollWidth,
  };
}

async function readLayout() {
  const round = (value) => Math.round(value * 100) / 100;
  const px = (element) => {
    if (!element) return null;
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return {
      x: round(box.x),
      left: round(box.left),
      right: round(box.right),
      top: round(box.top),
      width: round(box.width),
      height: round(box.height),
      display: style.display,
      position: style.position,
      maxWidth: style.maxWidth,
      minWidth: style.minWidth,
      widthStyle: style.width,
      paddingLeft: style.paddingLeft,
      paddingRight: style.paddingRight,
      marginLeft: style.marginLeft,
      marginRight: style.marginRight,
      gridTemplateColumns: style.gridTemplateColumns,
      columnGap: style.columnGap,
      justifyContent: style.justifyContent,
      overflowX: style.overflowX,
      overflowWrap: style.overflowWrap,
      visibility: style.visibility,
    };
  };

  const root = document.documentElement;
  const viewportWidth = root.clientWidth;
  const article = document.querySelector("main article");
  if (!article) throw new Error("找不到 main article");
  const layout = article.parentElement;
  const aside = layout?.querySelector(":scope > aside") ?? null;
  const toc = document.querySelector('nav[aria-label="文章目录"]');

  const cover = article.querySelector(":scope > div.relative");
  const coverImage = cover?.querySelector("img") ?? null;
  const title = article.querySelector(":scope > header h1");
  const header = article.querySelector(":scope > header");
  const summary = article.querySelector(":scope > header > p");
  const authorBlock = article.querySelector(":scope > header > div.mt-7");
  const tags = article.querySelector(":scope > header > ul");
  const prose = article.querySelector(":scope > div.prose");

  const articleBox = article.getBoundingClientRect();
  const asideBox = aside?.getBoundingClientRect();
  const asideVisible = Boolean(
    aside && getComputedStyle(aside).display !== "none" && asideBox.width > 0,
  );
  const tocBox = toc?.getBoundingClientRect();
  const tocStyle = toc ? getComputedStyle(toc) : null;
  const tocVisible = Boolean(
    toc && tocStyle.display !== "none" && tocBox.width > 0 && tocBox.height > 0,
  );

  const alignmentNodes = {
    cover,
    header,
    title,
    summary,
    authorBlock,
    tags,
    prose,
  };
  const alignment = Object.fromEntries(
    Object.entries(alignmentNodes).map(([name, element]) => {
      if (!element) return [name, null];
      const box = element.getBoundingClientRect();
      return [
        name,
        {
          left: round(box.left),
          right: round(box.right),
          width: round(box.width),
          leftDelta: round(box.left - articleBox.left),
          widthDelta: round(box.width - articleBox.width),
        },
      ];
    }),
  );
  const aligned = Object.values(alignment)
    .filter(Boolean)
    .every(
      (item) => Math.abs(item.leftDelta) <= 1 && Math.abs(item.widthDelta) <= 1,
    );

  const ancestors = [];
  for (
    let node = article.parentElement;
    node && node !== document.body;
    node = node.parentElement
  ) {
    ancestors.push({
      tag: node.tagName.toLowerCase(),
      className: typeof node.className === "string" ? node.className : "",
      ...px(node),
    });
  }

  const selectors = {
    cover: "article > div.relative",
    title: "article > header h1",
    summary: "article > header > p",
    authorBlock: "article > header > div.mt-7",
    tags: "article > header > ul",
    prose: "article > div.prose",
  };
  const constraints = Object.fromEntries(
    Object.entries(selectors).map(([name, selector]) => {
      const node = document.querySelector(selector);
      if (!node) return [name, null];
      const style = getComputedStyle(node);
      return [
        name,
        {
          width: round(node.getBoundingClientRect().width),
          maxWidth: style.maxWidth,
          widthStyle: style.width,
        },
      ];
    }),
  );

  const tocItems = toc
    ? [...toc.querySelectorAll("a")].map((link) => ({
        href: link.getAttribute("href"),
        text: link.textContent?.trim() ?? "",
      }))
    : [];
  const headings = [
    ...document.querySelectorAll(
      "article h1[id], article h2[id], article h3[id], article h4[id]",
    ),
  ].map((heading) => ({
    id: heading.id,
    text: heading.textContent?.trim() ?? "",
    level: Number(heading.tagName.slice(1)),
  }));

  const tocGap =
    asideVisible && tocVisible && asideBox && tocBox
      ? round(Math.min(asideBox.left, tocBox.left) - articleBox.right)
      : null;
  const groupBounds =
    asideVisible && asideBox
      ? {
          left: Math.min(articleBox.left, asideBox.left),
          right: Math.max(articleBox.right, asideBox.right),
        }
      : { left: articleBox.left, right: articleBox.right };
  const groupCenterDelta = round(
    (groupBounds.left + groupBounds.right) / 2 - viewportWidth / 2,
  );

  return {
    viewport: { width: window.innerWidth, height: window.innerHeight },
    document: {
      clientWidth: root.clientWidth,
      scrollWidth: root.scrollWidth,
      scrollHeight: root.scrollHeight,
      horizontalOverflow: root.scrollWidth > root.clientWidth,
    },
    article: px(article),
    articleCenterDelta: round(
      articleBox.left + articleBox.width / 2 - viewportWidth / 2,
    ),
    groupBounds: {
      left: round(groupBounds.left),
      right: round(groupBounds.right),
      width: round(groupBounds.right - groupBounds.left),
    },
    groupCenterDelta,
    articleParent: px(layout),
    outerContainer: px(layout?.parentElement),
    ancestors,
    alignment,
    allAligned: aligned,
    constraints,
    coverImage: coverImage
      ? {
          sizes: coverImage.getAttribute("sizes"),
          currentSrc: coverImage.currentSrc,
        }
      : null,
    aside: aside ? { ...px(aside), visible: asideVisible } : null,
    toc: toc
      ? {
          ...px(toc),
          visible: tocVisible,
          itemCount: tocItems.length,
          scrollHeight: toc.scrollHeight,
          clientHeight: toc.clientHeight,
          overflowY: tocStyle.overflowY,
          items: tocItems,
        }
      : null,
    tocGap,
    headingCount: headings.length,
    headings,
  };
}

async function readTocInteraction() {
  const round = (value) => Math.round(value * 100) / 100;
  const toc = document.querySelector('nav[aria-label="文章目录"]');
  const active = toc?.querySelector('[aria-current="location"]') ?? null;
  const activeBox = active?.getBoundingClientRect() ?? null;
  const navBox = toc?.getBoundingClientRect() ?? null;
  return {
    activeHref: active?.getAttribute("href") ?? null,
    activeText: active?.textContent?.trim() ?? null,
    activeVisibleInNav: Boolean(
      activeBox &&
      navBox &&
      activeBox.top >= navBox.top - 1 &&
      activeBox.bottom <= navBox.bottom + 1,
    ),
    navTop: navBox ? round(navBox.top) : null,
    navScrollTop: toc ? round(toc.scrollTop) : null,
    navScrollHeight: toc?.scrollHeight ?? null,
    navClientHeight: toc?.clientHeight ?? null,
    navOverflowY: toc ? getComputedStyle(toc).overflowY : null,
    position: toc ? getComputedStyle(toc).position : null,
    hash: decodeURIComponent(location.hash.slice(1)),
    scrollY: round(window.scrollY),
  };
}

// 单独声明，避免将 page 传入 evaluate 闭包造成混淆。
async function pageHeadingState(page, id) {
  return page.evaluate((headingId) => {
    const round = (value) => Math.round(value * 100) / 100;
    const heading = document.getElementById(headingId);
    const header = document.querySelector("header");
    if (!heading) return null;
    const box = heading.getBoundingClientRect();
    return {
      id: headingId,
      top: round(box.top),
      bottom: round(box.bottom),
      visibleBelowNavbar:
        box.top >= (header?.getBoundingClientRect().bottom ?? 0) - 1,
      inViewport: box.top >= 0 && box.top < window.innerHeight,
    };
  }, id);
}

if (!executablePath) {
  throw new Error(
    "未找到可用 Chrome / Edge，可通过 CHROME_PATH 指定浏览器路径。",
  );
}

await mkdir(OUT_DIR, { recursive: true });
const browser = await chromium.launch({
  executablePath,
  headless: true,
  args: ["--no-proxy-server", "--no-first-run"],
});

try {
  for (const { width, height } of VIEWPORTS) {
    for (const post of POSTS) {
      const id = `${post.key}@${width}`;
      const record = {
        id,
        post,
        viewport: { width, height },
        screenshot: `viewport-${post.key}-${width}.png`,
        consoleErrors: [],
        checks: [],
      };
      records.push(record);

      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: "dark",
        deviceScaleFactor: 1,
        reducedMotion: "reduce",
      });
      await context.addInitScript(() => {
        try {
          window.localStorage.setItem("theme", "dark");
        } catch {
          /* ignore */
        }
      });
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      page.on("pageerror", (error) =>
        record.consoleErrors.push(`pageerror: ${error.message}`),
      );
      page.on("console", (message) => {
        if (message.type() === "error") {
          record.consoleErrors.push(`console.error: ${message.text()}`);
        }
      });

      const response = await page.goto(`${BASE_URL}/posts/${post.slug}`, {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      record.httpStatus = response?.status() ?? null;
      await page.evaluate(() => document.fonts.ready);
      await page
        .waitForFunction(
          () => {
            const image = document.querySelector("main article img");
            return !image || image.complete;
          },
          { timeout: 8_000 },
        )
        .catch(() => {});
      await page.waitForTimeout(450);
      await page.addStyleTag({
        content:
          "*,*::before,*::after{animation:none!important;transition:none!important}",
      });

      record.topState = await page.evaluate(readTopState);
      record.layout = await page.evaluate(readLayout);
      await page.screenshot({
        path: path.join(OUT_DIR, record.screenshot),
        fullPage: false,
      });

      if (post.hasToc) {
        const m = record.layout;
        const headings = m.headings;
        const tocHeadings = m.toc.items.map((item) =>
          headings.find((heading) => `#${heading.id}` === item.href),
        );
        const tocVisible = Boolean(m.toc?.visible);
        const isWide = width >= 1280;
        const targetArticle =
          width >= 1280
            ? { min: 800, max: 850 }
            : width >= 1024
              ? { min: 850, max: 950 }
              : null;

        if (!OBSERVE) {
          record.checks.push(
            check(
              record,
              "HTTP 200",
              record.httpStatus === 200,
              String(record.httpStatus),
            ),
            check(
              record,
              "页面无横向溢出",
              !m.document.horizontalOverflow,
              `scrollWidth=${m.document.scrollWidth}, clientWidth=${m.document.clientWidth}`,
            ),
            check(
              record,
              "正文列与整组水平居中",
              Math.abs(m.groupCenterDelta) <= 1,
              `整组中心偏差=${m.groupCenterDelta}px`,
            ),
            check(
              record,
              "封面/标题/摘要/作者/标签/正文左缘与宽度一致",
              m.allAligned,
              JSON.stringify(m.alignment),
            ),
            check(
              record,
              "Markdown 内层没有额外 max-width 限制",
              m.constraints.prose?.maxWidth === "none",
              `prose.maxWidth=${m.constraints.prose?.maxWidth}`,
            ),
            check(
              record,
              "封面 sizes 与实际栏宽同步",
              m.coverImage?.sizes ===
                "(min-width: 1280px) 832px, (min-width: 944px) 896px, calc(100vw - 48px)",
              `sizes=${m.coverImage?.sizes}`,
            ),
          );
          if (targetArticle) {
            record.checks.push(
              check(
                record,
                "正文宽度落入目标区间",
                m.article.width >= targetArticle.min &&
                  m.article.width <= targetArticle.max,
                `width=${m.article.width}, target=${targetArticle.min}-${targetArticle.max}`,
              ),
            );
          }
          record.checks.push(
            check(
              record,
              isWide ? "大屏显示目录" : "窄屏隐藏目录、让正文占满单栏",
              tocVisible === isWide,
              `toc.visible=${tocVisible}, width=${width}`,
            ),
            check(
              record,
              isWide
                ? "双栏 Grid 生效且列宽为 832px + 208px"
                : "双栏 Grid 关闭，单栏不生成任何列轨道",
              isWide
                ? m.articleParent.display === "grid" &&
                    m.articleParent.gridTemplateColumns === "832px 208px"
                : m.articleParent.display !== "grid" &&
                    m.articleParent.gridTemplateColumns === "none",
              `display=${m.articleParent.display}, columns=${m.articleParent.gridTemplateColumns}`,
            ),
          );
          if (isWide) {
            record.checks.push(
              check(
                record,
                "目录宽度 190–220px",
                m.aside.width >= 190 && m.aside.width <= 220,
                `aside.width=${m.aside.width}`,
              ),
              check(
                record,
                "栏间距 40–48px",
                m.tocGap >= 40 && m.tocGap <= 48,
                `tocGap=${m.tocGap}, columnGap=${m.articleParent.columnGap}`,
              ),
            );
          } else if (width >= 1024) {
            record.checks.push(
              check(
                record,
                "1024 档正文保持 850–950px",
                m.article.width >= 850 && m.article.width <= 950,
                `article.width=${m.article.width}`,
              ),
            );
          }
          if (width === 768 || width === 390) {
            const expected = width - 48;
            record.checks.push(
              check(
                record,
                "平板/手机正文随视口流式收窄，仅保留 24px 页边距",
                Math.abs(m.article.width - expected) <= 1,
                `article.width=${m.article.width}, expected=${expected}`,
              ),
            );
          }
        }

        if (tocVisible) {
          await page.evaluate((href) => {
            const link = document.querySelector(
              `nav[aria-label="文章目录"] a[href="${href}"]`,
            );
            link?.click();
          }, m.toc.items[2].href);
          await page.waitForTimeout(500);
          const clickState = await page.evaluate(readTocInteraction);
          const clickHeading = await pageHeadingState(
            page,
            decodeHref(m.toc.items[2].href),
          );
          record.tocClick = { state: clickState, heading: clickHeading };
          if (width === 1440 || width === 1920) {
            record.activeScreenshot = `toc-active-${post.key}-${width}.png`;
            await page.screenshot({
              path: path.join(OUT_DIR, record.activeScreenshot),
              fullPage: false,
            });
          }

          // 只用目录真正链接的章节做滚动跟随断言，避免混入文末知识关系等非目录标题。
          const middleIndex = Math.min(8, tocHeadings.length - 2);
          const middleHeading = tocHeadings[middleIndex];
          await page.evaluate((headingId) => {
            document.getElementById(headingId)?.scrollIntoView({
              block: "start",
              behavior: "instant",
            });
          }, middleHeading.id);
          await page.waitForTimeout(550);
          const middleState = await page.evaluate(readTocInteraction);
          record.tocMiddle = {
            headingId: middleHeading.id,
            headingText: middleHeading.text,
            state: middleState,
          };

          const lastHeading = tocHeadings.at(-1);
          await page.evaluate((headingId) => {
            document.getElementById(headingId)?.scrollIntoView({
              block: "start",
              behavior: "instant",
            });
          }, lastHeading.id);
          await page.waitForTimeout(550);
          const lastState = await page.evaluate(readTocInteraction);
          record.tocLast = {
            headingId: lastHeading.id,
            headingText: lastHeading.text,
            state: lastState,
          };

          if (!OBSERVE) {
            record.checks.push(
              check(
                record,
                "点击目录链接后 hash 正确",
                clickState.hash === decodeHref(m.toc.items[2].href),
                `hash=${clickState.hash}, expected=${decodeHref(m.toc.items[2].href)}`,
              ),
              check(
                record,
                "点击目录后目标标题未被粘性导航遮挡",
                clickHeading?.visibleBelowNavbar &&
                  clickHeading.top >= 64 &&
                  clickHeading.top <= 112,
                JSON.stringify(clickHeading),
              ),
              check(
                record,
                "点击目录后目标项高亮",
                clickState.activeHref === m.toc.items[2].href,
                `active=${clickState.activeHref}, expected=${m.toc.items[2].href}`,
              ),
              check(
                record,
                "目录保持 sticky 吸顶",
                middleState.position === "sticky" &&
                  middleState.navTop !== null &&
                  middleState.navTop >= 90 &&
                  middleState.navTop <= 100,
                `position=${middleState.position}, navTop=${middleState.navTop}`,
              ),
              check(
                record,
                "滚动后目录激活项跟随",
                middleState.activeText === middleHeading.text,
                `active=${middleState.activeText}, expected=${middleHeading.text}`,
              ),
              check(
                record,
                "目录内部滚动容器仍可用",
                ["auto", "scroll"].includes(lastState.navOverflowY),
                `overflow-y=${lastState.navOverflowY}, scrollHeight=${lastState.navScrollHeight}, clientHeight=${lastState.navClientHeight}`,
              ),
              check(
                record,
                "滚到末节时末项高亮且仍在目录可见区",
                lastState.activeHref === m.toc.items.at(-1).href &&
                  lastState.activeVisibleInNav,
                JSON.stringify(lastState),
              ),
            );
            if (
              (lastState.navScrollHeight ?? 0) >
              (lastState.navClientHeight ?? 0)
            ) {
              record.checks.push(
                check(
                  record,
                  "长目录激活末项后自动滚入可见区",
                  lastState.navScrollTop > 0,
                  `scrollTop=${lastState.navScrollTop}`,
                ),
              );
            }
          }
        } else {
          const anchorId = tocHeadings[2].id;
          await page.evaluate((idValue) => {
            location.hash = idValue;
          }, anchorId);
          await page.waitForTimeout(450);
          const heading = await pageHeadingState(page, anchorId);
          record.anchorWithoutToc = { id: anchorId, heading };
          if (!OBSERVE) {
            record.checks.push(
              check(
                record,
                "隐藏目录时原生锚点仍定位到标题并避开导航",
                Boolean(
                  heading?.visibleBelowNavbar &&
                  heading.top >= 64 &&
                  heading.top <= 112,
                ),
                JSON.stringify(heading),
              ),
            );
          }
        }
      } else if (!OBSERVE) {
        const m = record.layout;
        record.checks.push(
          check(
            record,
            "HTTP 200",
            record.httpStatus === 200,
            String(record.httpStatus),
          ),
          check(
            record,
            "页面无横向溢出",
            !m.document.horizontalOverflow,
            `scrollWidth=${m.document.scrollWidth}, clientWidth=${m.document.clientWidth}`,
          ),
          check(
            record,
            "无目录：不渲染任何目录节点或占位 aside",
            m.aside === null && m.toc === null,
            `aside=${Boolean(m.aside)}, toc=${Boolean(m.toc)}`,
          ),
          check(
            record,
            "无目录：独立单栏而非 Grid",
            m.articleParent.display === "block" &&
              m.articleParent.gridTemplateColumns === "none",
            `display=${m.articleParent.display}, columns=${m.articleParent.gridTemplateColumns}`,
          ),
          check(
            record,
            "无目录：正文水平居中",
            Math.abs(m.articleCenterDelta) <= 1,
            `centerDelta=${m.articleCenterDelta}px`,
          ),
          check(
            record,
            "封面/标题/摘要/作者/标签/正文左缘与宽度一致",
            m.allAligned,
            JSON.stringify(m.alignment),
          ),
          check(
            record,
            "Markdown 内层没有额外 max-width 限制",
            m.constraints.prose?.maxWidth === "none",
            `prose.maxWidth=${m.constraints.prose?.maxWidth}`,
          ),
          check(
            record,
            "封面 sizes 与实际栏宽同步",
            m.coverImage?.sizes ===
              "(min-width: 944px) 896px, calc(100vw - 48px)",
            `sizes=${m.coverImage?.sizes}`,
          ),
        );
        if (width >= 1024) {
          record.checks.push(
            check(
              record,
              "宽屏无目录正文 850–950px",
              m.article.width >= 850 && m.article.width <= 950,
              `width=${m.article.width}`,
            ),
          );
        } else if (width === 768 || width === 390) {
          const expected = width - 48;
          record.checks.push(
            check(
              record,
              "平板/手机正文随视口流式收窄，仅保留 24px 页边距",
              Math.abs(m.article.width - expected) <= 1,
              `article.width=${m.article.width}, expected=${expected}`,
            ),
          );
        }
      }

      if (!OBSERVE) {
        const pageErrors = record.consoleErrors.filter((message) =>
          message.startsWith("pageerror:"),
        );
        record.checks.push(
          check(
            record,
            "页面无未捕获运行时异常",
            pageErrors.length === 0,
            pageErrors.length === 0 ? "pageerror=0" : pageErrors.join(" | "),
          ),
        );
      }

      await context.close();
      console.log(
        `${id.padEnd(17)} article=${String(record.layout.article.width).padStart(6)}px toc=${record.layout.toc?.visible ? "shown" : "hidden"} groupCenterΔ=${record.layout.groupCenterDelta}px overflow=${record.layout.document.horizontalOverflow}${OBSERVE ? "" : ` checks=${record.checks.filter((item) => item.pass).length}/${record.checks.length}`}`,
      );
    }
  }
} finally {
  await browser.close();
}

function decodeHref(href) {
  return decodeURIComponent(href.replace(/^#/, ""));
}

const report = {
  mode: OBSERVE ? "observe-before" : "verify-after",
  generatedAt: new Date().toISOString(),
  baseUrl: BASE_URL,
  viewports: VIEWPORTS,
  records,
  failures,
};
await writeFile(
  path.join(OUT_DIR, "report.json"),
  `${JSON.stringify(report, null, 2)}\n`,
  "utf8",
);
console.log(`\n报告：${path.join(OUT_DIR, "report.json")}`);
if (!OBSERVE) {
  console.log(
    failures.length === 0
      ? "全部断言通过"
      : `失败断言 (${failures.length})：\n${failures.join("\n")}`,
  );
  if (failures.length > 0) process.exitCode = 1;
}
