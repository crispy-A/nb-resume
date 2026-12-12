import type { Resume } from './schema';

/**
 * 展示页的结构化数据（schema.org Person）。
 * 搜索引擎据此展示姓名、职位、头像与社交链接；草稿预览不会输出。
 */
export function personJsonLd(resume: Resume, siteOrigin: string) {
  const modules = resume.content.modules;
  const basics = modules.find((m) => m.type === 'basics');
  const items = basics?.type === 'basics' ? basics.items : null;
  const skills = modules
    .filter((m) => m.type === 'skills')
    .flatMap((m) => (m.type === 'skills' ? m.items.groups.flatMap((g) => g.skills.map((s) => s.name)) : []))
    .filter(Boolean)
    .slice(0, 20);
  const absolute = (url: string): string | null => {
    if (!url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    if (url.startsWith('/')) return `${siteOrigin}${url}`;
    return `https://${url}`;
  };
  const links = (items?.links ?? []).map((l) => absolute(l.url)).filter((u): u is string => Boolean(u));
  const avatar = items?.avatarUrl ? absolute(items.avatarUrl) : null;

  return {
    '@context': 'https://schema.org',
    '@type': 'Person',
    name: items?.name || resume.title,
    ...(items?.headline ? { jobTitle: items.headline } : {}),
    ...(items?.summary ? { description: items.summary } : {}),
    url: `${siteOrigin}/r/${resume.slug}`,
    ...(items?.email ? { email: items.email } : {}),
    ...(avatar ? { image: avatar } : {}),
    ...(links.length > 0 ? { sameAs: links } : {}),
    ...(skills.length > 0 ? { knowsAbout: skills } : {}),
  };
}
