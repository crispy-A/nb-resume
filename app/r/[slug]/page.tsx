import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { requireAdminPage } from '@/lib/auth/guard';
import { getPublishedBySlug, getResumeBySlug } from '@/lib/resume/repo';
import { personJsonLd } from '@/lib/resume/seo';
import { siteUrl } from '@/lib/site';
import { toBlocks } from '@/lib/resume/render';
import { Showcase } from '@/components/showcase/showcase';

interface ResumePageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ draft?: string }>;
}

/**
 * 元数据只读已发布版本：未发布的草稿不进 <title> / <meta>。
 * <head> 会先于页面里的登录校验流出去，读草稿的话访客从页面源码里就能看到。
 */
export async function generateMetadata({ params, searchParams }: ResumePageProps): Promise<Metadata> {
  const { slug } = await params;
  const { draft } = await searchParams;
  const noindex = draft === '1' ? { robots: { index: false, follow: false } } : {};
  const resume = await getPublishedBySlug(slug);
  if (!resume) return { title: '未找到简历', ...noindex };
  const basics = toBlocks(resume.content).find((b) => b.kind === 'basics');
  const name = basics?.kind === 'basics' && basics.name ? basics.name : resume.title;
  const title = name;
  const description = basics?.kind === 'basics' ? basics.summary || basics.headline || undefined : undefined;
  const url = `/r/${resume.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'profile', title, description, url, siteName: 'ResuMate', locale: 'zh_CN' },
    twitter: { card: 'summary', title, description },
    ...noindex,
  };
}

/**
 * 公开的展示页，只渲染已发布的版本。
 * ?draft=1 是给站点主人的草稿预览：先过登录校验，再渲染编辑中的内容并挂上提示条。
 */
export default function ResumePage({ params, searchParams }: ResumePageProps) {
  return (
    <Suspense fallback={<div style={{ padding: 40, color: 'var(--fg-3)' }}>加载中…</div>}>
      <ShowcaseLoader params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ShowcaseLoader({ params, searchParams }: ResumePageProps) {
  const { slug } = await params;
  const { draft } = await searchParams;
  if (draft === '1') {
    await requireAdminPage();
    const resume = await getResumeBySlug(slug);
    if (!resume) notFound();
    return <Showcase resume={resume} draft />;
  }
  const resume = await getPublishedBySlug(slug);
  if (!resume) notFound();
  return (
    <>
      {/* 结构化数据：只在公开版本输出，草稿不参与索引 */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(personJsonLd(resume, siteUrl())) }} />
      <Showcase resume={resume} />
    </>
  );
}
