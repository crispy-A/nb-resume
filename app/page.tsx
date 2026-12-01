import Link from 'next/link';
import { Suspense } from 'react';
import { listResumes } from '@/lib/resume/repo';
import { Icon } from '@/components/ui/icon';
import { NewResumeButton } from './new-button';
import s from './page.module.css';

export default function HomePage() {
  return (
    <main className={s.page}>
      <header className={s.header}>
        <div>
          <h1 className={s.logo}>Resu<em>mate</em></h1>
          <p className={s.tagline}>面向互联网行业的模块化简历编辑与展示</p>
        </div>
        <NewResumeButton />
      </header>
      <Suspense fallback={<div className={s.empty}>加载中…</div>}>
        <ResumeList />
      </Suspense>
    </main>
  );
}

async function ResumeList() {
  const resumes = await listResumes();
  if (resumes.length === 0) {
    return (
      <div className={s.empty}>
        <p>还没有简历，点击右上角新建</p>
      </div>
    );
  }
  return (
    <div className={s.grid}>
      {resumes.map((r) => (
        <article key={r.id} className={s.card}>
          <div className={s.cardTitle}>{r.title}</div>
          <div className={s.cardMeta}>
            <span className={s.slug}>/r/{r.slug}</span>
            <span>{r.updatedAt.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' })}</span>
          </div>
          <div className={s.cardActions}>
            <Link className={s.link} href={`/edit/${r.id}`}><Icon name="edit" size={14} />编辑</Link>
            <Link className={s.link} href={`/r/${r.slug}`} target="_blank"><Icon name="eye" size={14} />查看</Link>
            <Link className={s.link} href={`/r/${r.slug}/print`} target="_blank"><Icon name="print" size={14} />PDF</Link>
          </div>
        </article>
      ))}
    </div>
  );
}
