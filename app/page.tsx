import type { Metadata } from 'next';
import { LandingPage } from './landing';

const title = 'ResuMate · 把经历，写成作品';
const description =
  'ResuMate 是自托管的模块化简历工具：一份内容，A4 分页预览、只读展示页与 PDF 始终如一。';

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  // 首页是构建期静态预渲染的：不写依赖构建期 SITE_URL 的 canonical / og:url，
  // 避免 Docker 运行时才设置 SITE_URL 时被烤进 localhost。sitemap 会在运行时给出正确地址。
  openGraph: { title, description, siteName: 'ResuMate', locale: 'zh_CN', type: 'website' },
  twitter: { card: 'summary', title, description },
};

/**
 * 站点首页：一屏一页的产品展示页。
 * 第一屏只有 Logo、简要描述与 Start（打开管理密钥入口）；往下滚动依次是产品能力展示。
 * 原公开简历索引已随管理密钥重构移除：/r/* 需要管理会话。
 */
export default function HomePage() {
  return (
    <>
      {/* 让浏览器在重载 / 后退时不要恢复上次的滚动位置：首页永远从第一页开始 */}
      <script
        dangerouslySetInnerHTML={{
          __html: "(function(){try{history.scrollRestoration='manual';window.scrollTo(0,0)}catch(e){}})();",
        }}
      />
      <LandingPage />
    </>
  );
}
