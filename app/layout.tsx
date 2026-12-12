import type { Metadata } from 'next';
import { Inter, Noto_Sans_SC, Noto_Serif_SC, JetBrains_Mono } from 'next/font/google';
import { ToastHost } from '@/components/ui/form';
import { siteUrl } from '@/lib/site';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const notoSans = Noto_Sans_SC({ subsets: ['latin'], weight: ['400', '500', '700'], variable: '--font-noto-sans-sc', display: 'swap' });
const notoSerif = Noto_Serif_SC({ subsets: ['latin'], weight: ['600', '700'], variable: '--font-noto-serif-sc', display: 'swap' });
const jetbrains = JetBrains_Mono({ subsets: ['latin'], variable: '--font-jetbrains-mono', display: 'swap' });

export const metadata: Metadata = {
  // 部署到正式域名时设置 SITE_URL；canonical / OpenGraph / sitemap 都以它为准
  metadataBase: new URL(siteUrl()),
  title: { default: 'ResuMate · 模块化简历', template: '%s · ResuMate' },
  description: '面向互联网行业的模块化简历编辑与展示工具',
  openGraph: { siteName: 'ResuMate', locale: 'zh_CN', type: 'website' },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="zh-CN"
      data-theme="editorial"
      className={`${inter.variable} ${notoSans.variable} ${notoSerif.variable} ${jetbrains.variable}`}
    >
      <body>
        {children}
        <ToastHost />
      </body>
    </html>
  );
}
