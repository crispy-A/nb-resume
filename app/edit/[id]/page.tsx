import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { isAuthRequired } from '@/lib/auth/session';
import { requireAdminPage } from '@/lib/auth/guard';
import { getResumeDraft } from '@/lib/resume/repo';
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
  // proxy 已在前面拦过一次；这里贴近数据再校验，proxy 的 matcher 配错也不会漏
  await requireAdminPage();
  const { id } = await params;
  const draft = await getResumeDraft(id);
  if (!draft) notFound();
  return <EditorPage initialResume={draft.resume} publication={draft.publication} publishedContent={draft.publishedContent} authRequired={isAuthRequired()} />;
}
