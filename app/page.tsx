import Link from 'next/link';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { isAuthRequired } from '@/lib/auth/session';
import { requireAdminPage } from '@/lib/auth/guard';
import { listResumes } from '@/lib/resume/repo';
import { Icon } from '@/components/ui/icon';
import { LogoutButton } from '@/components/auth/logout-button';
import { NewResumeButton } from './new-button';
import { ImportButton } from './import-button';
import s from './page.module.css';

/**
 * 后台首页：简历列表。整页在登录态后面（proxy 拦截 + ResumeList 内再校验一次）；
 * 公开的简历页在 /r/[slug]。
 */
export default function HomePage() {
  return (
    <main className={s.page}>
      <header className={s.header}>
        <div>
          <h1 className={s.logo}>Resu<em>mate</em></h1>
          <p className={s.tagline}>面向互联网行业的模块化简历编辑与展示</p>
        </div>
        <Suspense fallback={null}>
          <DashboardActions />
        </Suspense>
      </header>
      <Suspense fallback={<div className={s.empty}>加载中…</div>}>
        <ResumeList />
      </Suspense>
    </main>
  );
}

async function DashboardActions() {
  // 读取"是否需要登录"属于运行期配置，io() 让它不进静态壳
  await io();
  return (
    <div className={s.actions}>
      <ImportButton />
      <NewResumeButton />
      {isAuthRequired() && <LogoutButton />}
    </div>
  );
}

async function ResumeList() {
  await requireAdminPage();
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
