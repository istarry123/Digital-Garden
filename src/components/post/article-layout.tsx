import type { ReactNode } from "react";

interface ArticleLayoutProps {
  children: ReactNode;
  /** 仅在文章有目录时传入；没有目录时不渲染 aside，也不生成 Grid。 */
  toc?: ReactNode;
}

/**
 * 文章详情页的宽度与栏位系统。
 *
 * 两套布局由是否有目录决定，而不是先建双栏再隐藏目录：
 * - 无目录：纯单栏 block，最大内容宽度 59rem − 3rem = 56rem（896px）。
 * - 有目录，≥1280px：正文 52rem（832px）+ 目录 13rem（208px）
 *   + 间距 2.75rem（44px），整组 1084px 居中；外层含左右 padding 共 70.75rem。
 * - 有目录，<1280px：目录隐藏，布局退回与无目录相同的单栏。
 *   此时不生成 grid-template-columns，不留下空的目录轨道；1024px 下正文 896px。
 *
 * 封面、标题、摘要、作者栏和 Markdown 正文都是 article 的直接块级子元素，
 * 共用 article 的宽度，不需要也不应再各自设置 max-width。
 */
export function ArticleLayout({ children, toc }: ArticleLayoutProps) {
  const hasToc = Boolean(toc);

  return (
    <div
      className={
        hasToc
          ? "mx-auto w-full max-w-[59rem] px-6 py-12 xl:grid xl:max-w-[70.75rem] xl:grid-cols-[minmax(0,52rem)_13rem] xl:justify-center xl:gap-x-11"
          : "mx-auto w-full max-w-[59rem] px-6 py-12"
      }
    >
      <article className="w-full min-w-0">{children}</article>
      {hasToc && <aside className="hidden xl:block">{toc}</aside>}
    </div>
  );
}
