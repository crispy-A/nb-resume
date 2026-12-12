import type { MetadataRoute } from 'next';
import { io } from 'next/cache';
import { siteUrl } from '@/lib/site';

/**
 * 后台与接口不给爬；公开的首页、展示页、打印页放行。
 * SITE_URL 是运行时配置（Docker 构建时拿不到），用 io() 把它排除出构建期预渲染。
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await io();
  return {
    rules: [{ userAgent: '*', allow: '/', disallow: ['/admin', '/edit/', '/api/'] }],
    sitemap: `${siteUrl()}/sitemap.xml`,
  };
}
