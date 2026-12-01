import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getResumeById } from '@/lib/resume/repo';
import { EditorPage } from '@/components/editor/editor';

interface EditPageProps {
  params: Promise<{ id: string }>;
}

export default function EditPage({ params }: EditPageProps) {
  return (
    <Suspense fallback={<div style={{ padding: 40, color: 'var(--fg-3)' }}>加载编辑器…</div>}>
      <EditorLoader params={params} />
    </Suspense>
  );
}

async function EditorLoader({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const resume = await getResumeById(id);
  if (!resume) notFound();
  return <EditorPage initialResume={resume} />;
}
