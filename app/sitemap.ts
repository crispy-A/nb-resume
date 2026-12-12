import type { MetadataRoute } from 'next';
import { listPublished } from '@/lib/resume/repo';
import { siteUrl } from '@/lib/site';

/** 首页 + 所有已发布的简历（草稿和未发布的简历不进 sitemap） */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const published = await listPublished();
  return [
    { url: `${siteUrl()}/`, changeFrequency: 'weekly', priority: 1 },
    ...published.map((r) => ({ url: `${siteUrl()}/r/${r.slug}`, changeFrequency: 'monthly' as const, priority: 0.8 })),
  ];
}
