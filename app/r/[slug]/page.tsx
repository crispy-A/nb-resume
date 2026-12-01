import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import type { Metadata } from 'next';
import { getResumeBySlug } from '@/lib/resume/repo';
import { toBlocks } from '@/lib/resume/render';
import { Showcase } from '@/components/showcase/showcase';

interface ResumePageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: ResumePageProps): Promise<Metadata> {
  const { slug } = await params;
  const resume = await getResumeBySlug(slug);
  if (!resume) return { title: '未找到简历' };
  const basics = toBlocks(resume.content).find((b) => b.kind === 'basics');
  const name = basics?.kind === 'basics' ? basics.name : resume.title;
  return {
    title: name,
    description: basics?.kind === 'basics' ? basics.summary || basics.headline : undefined,
  };
}

export default function ResumePage({ params }: ResumePageProps) {
  return (
    <Suspense fallback={<div style={{ padding: 40, color: 'var(--fg-3)' }}>加载中…</div>}>
      <ShowcaseLoader params={params} />
    </Suspense>
  );
}

async function ShowcaseLoader({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const resume = await getResumeBySlug(slug);
  if (!resume) notFound();
  return <Showcase resume={resume} />;
}
