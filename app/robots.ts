import type { MetadataRoute } from 'next';
import { io } from 'next/cache';
import { siteUrl } from '@/lib/site';
import { withBase } from '@/lib/base-path';

/**
 * 后台、接口与需要登录的简历展示页都不给爬；只放行公开的首页。
 * SITE_URL 是运行时配置（Docker 构建时拿不到），用 io() 把它排除出构建期预渲染。
 */
export default async function robots(): Promise<MetadataRoute.Robots> {
  await io();
  return {
    rules: [{ userAgent: '*', allow: withBase('/'), disallow: [withBase('/admin'), withBase('/edit/'), withBase('/api/'), withBase('/internal/'), withBase('/r/')] }],
    sitemap: `${siteUrl()}${withBase('/sitemap.xml')}`,
  };
}
