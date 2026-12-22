import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/auth/guard';
import { getResumeById } from '@/lib/resume/repo';
import { EditorPage } from '@/components/editor/editor';
import { EditorSkeleton } from '@/components/editor/editor-skeleton';

interface EditPageProps {
  params: Promise<{ id: string }>;
}

export default function EditPage({ params }: EditPageProps) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <EditorLoader params={params} />
    </Suspense>
  );
}

async function EditorLoader({ params }: { params: Promise<{ id: string }> }) {
  // proxy 已在前面拦过一次；这里贴近数据再校验，proxy 的 matcher 配错也不会漏
  await requireAdminPage();
  const { id } = await params;
  const resume = await getResumeById(id);
  if (!resume) notFound();
  return <EditorPage initialResume={resume} />;
}
