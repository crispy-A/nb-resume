import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { getResumeBySlug } from '@/lib/resume/repo';
import { Sheet } from '@/components/resume/sheet';
import { PrintButton } from './print-button';
import s from './print.module.css';

interface PrintPageProps {
  params: Promise<{ slug: string }>;
}

export default function PrintPage({ params }: PrintPageProps) {
  return (
    <main className={s.page}>
      <Suspense fallback={<div className={s.toolbar}>加载中…</div>}>
        <PrintLoader params={params} />
      </Suspense>
    </main>
  );
}

async function PrintLoader({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const resume = await getResumeBySlug(slug);
  if (!resume) notFound();
  return (
    <>
      <div className={s.toolbar}>
        <PrintButton />
        <a className={s.link} href={`/edit/${resume.id}`}>返回编辑</a>
        <span className={s.hint}>打印设置中开启「背景图形」以保留颜色</span>
      </div>
      <div className={s.paper}>
        <Sheet content={resume.content} />
      </div>
    </>
  );
}
