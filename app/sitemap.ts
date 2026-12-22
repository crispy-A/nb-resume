import type { MetadataRoute } from 'next';
import { io } from 'next/cache';
import { siteUrl } from '@/lib/site';
import { withBase } from '@/lib/base-path';

/** 只有公开的首页；简历展示页已需要管理会话，不再对外索引 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  await io();
  return [{ url: `${siteUrl()}${withBase('/')}`, changeFrequency: 'weekly', priority: 1 }];
}
