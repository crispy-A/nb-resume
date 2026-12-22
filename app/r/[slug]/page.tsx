import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { isAuthenticated, requireAdminPage } from '@/lib/auth/guard';
import { getResumeBySlug } from '@/lib/resume/repo';
import { toBlocks } from '@/lib/resume/render';
import { Showcase } from '@/components/showcase/showcase';

interface ResumePageProps {
  params: Promise<{ slug: string }>;
}

/**
 * 简历展示页（只读）：读取当前已保存的内容。
 * 项目由唯一管理密钥鉴权，展示页不再对未登录访客公开；不再有「发布快照 / 草稿预览」之分。
 * 元数据在未登录时不读取任何简历内容（页面本体还有 requireAdminPage 的最终校验）。
 */
export async function generateMetadata({ params }: ResumePageProps): Promise<Metadata> {
  const noindex = { robots: { index: false, follow: false } };
  if (!(await isAuthenticated())) return { title: '简历展示', ...noindex };
  const { slug } = await params;
  const resume = await getResumeBySlug(slug);
  if (!resume) return { title: '未找到简历', ...noindex };
  const basics = toBlocks(resume.content).find((b) => b.kind === 'basics');
  const name = basics?.kind === 'basics' && basics.name ? basics.name : resume.title;
  const description = basics?.kind === 'basics' ? basics.summary || basics.headline || undefined : undefined;
  return { title: name, description, ...noindex };
}

export default function ResumePage({ params }: ResumePageProps) {
  return (
    <Suspense fallback={<div style={{ padding: 40, color: 'var(--fg-3)' }}>加载中…</div>}>
      <ShowcaseLoader params={params} />
    </Suspense>
  );
}

async function ShowcaseLoader({ params }: ResumePageProps) {
  await requireAdminPage();
  const { slug } = await params;
  const resume = await getResumeBySlug(slug);
  if (!resume) notFound();
  return <Showcase resume={resume} />;
}
