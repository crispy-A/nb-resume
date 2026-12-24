import type { Metadata } from 'next';
// 字体自托管：@fontsource-variable 在本地打包 woff2（按 unicode-range 分片），
// 构建与运行都不再访问 fonts.gstatic.com；家族名在 app/globals.css 里绑定到 --font-* 变量。
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/noto-sans-sc';
import '@fontsource-variable/noto-serif-sc';
import { ToastHost } from '@/components/ui/form';
import { PdfDownloadHost } from '@/components/pdf-download';
import { siteUrl } from '@/lib/site';
import './globals.css';

export const metadata: Metadata = {
  // 部署到正式域名时设置 SITE_URL；metadataBase 与 robots / sitemap 都以它为准
  metadataBase: new URL(siteUrl()),
  title: { default: 'ResuMate · 模块化简历', template: '%s · ResuMate' },
  description: '面向互联网行业的模块化简历编辑与展示工具',
  openGraph: { siteName: 'ResuMate', locale: 'zh_CN', type: 'website' },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="zh-CN" data-theme="editorial">
      <body>
        {children}
        <ToastHost />
        <PdfDownloadHost />
      </body>
    </html>
  );
}
