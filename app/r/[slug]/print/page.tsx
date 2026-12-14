import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/auth/guard';
import { getPublishedBySlug, getResumeBySlug } from '@/lib/resume/repo';
import { Sheet } from '@/components/resume/sheet';
import { PrintButton } from './print-button';
import s from './print.module.css';

interface PrintPageProps {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ draft?: string }>;
}

export default function PrintPage({ params, searchParams }: PrintPageProps) {
  return (
    <main className={s.page}>
      <Suspense fallback={<div className={s.toolbar}>加载中…</div>}>
        <PrintLoader params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

/** 打印 / 另存为 PDF。默认是已发布版本；?draft=1 预览草稿的排版（需登录），发布前先看分页 */
async function PrintLoader({ params, searchParams }: PrintPageProps) {
  const { slug } = await params;
  const { draft } = await searchParams;
  let resume;
  if (draft === '1') {
    await requireAdminPage();
    resume = await getResumeBySlug(slug);
  } else {
    resume = await getPublishedBySlug(slug);
  }
  if (!resume) notFound();
  return (
    <>
      <div className={s.toolbar}>
        <PrintButton />
        {draft !== '1' && (
          <a className={s.btn} href={`/r/${resume.slug}/resume.pdf`}>下载 PDF</a>
        )}
        {draft === '1' && (
          <>
            <span className={s.draftTag}>草稿预览 · 访客看到的是已发布的版本</span>
            <a className={s.link} href={`/edit/${resume.id}`}>返回编辑</a>
          </>
        )}
        <span className={s.hint}>打印设置中开启「背景图形」以保留颜色</span>
      </div>
      <div className={s.paper}>
        <Sheet content={resume.content} layout={resume.layout} />
      </div>
    </>
  );
}
