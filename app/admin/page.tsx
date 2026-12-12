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
import { Onboarding } from './onboarding';
import s from './admin.module.css';
import b from '@/components/ui/ui.module.css';

/** 日期按服务端时区显示；容器里用 TZ 环境变量指定（见 docker-compose.yml） */
const dayFormat = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * 后台：简历列表 + 首启引导。整页在登录态后面（proxy 拦截 + ResumeList 内再校验一次）；
 * 公开的首页在 `/`，展示页在 /r/[slug]。
 */
export const metadata = { title: '后台' };

export default function AdminPage() {
  return (
    <main className={s.page}>
      <header className={s.header}>
        <div>
          <Link href="/" className={s.logo}>Resu<em>mate</em></Link>
          <p className={s.tagline}>简历管理 · <Link className={s.homeLink} href="/">查看站点首页</Link></p>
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
  if (resumes.length === 0) return <Onboarding />;
  return (
    <div className={s.grid}>
      {resumes.map((r) => {
        const { publishedAt, hasUnpublishedChanges } = r.publication;
        const state = publishedAt ? (hasUnpublishedChanges ? 'changed' : 'published') : 'draft';
        return (
          <article key={r.id} className={s.card} data-state={state}>
            <div className={s.cardHead}>
              <div className={s.cardTitle}>{r.title}</div>
              <span
                className={`${b.badge} ${state === 'published' ? b.badgeOk : state === 'changed' ? b.badgeWarn : ''}`}
                title={publishedAt ? `发布于 ${dateFormat.format(publishedAt)}` : '展示页只显示已发布的版本，编辑完记得发布'}
              >
                {state === 'published' ? '已发布' : state === 'changed' ? '有未发布的修改' : '未发布'}
              </span>
            </div>
            <div className={s.cardMeta}>
              <span className={s.slug}>/r/{r.slug}</span>
              <span>更新于 {dayFormat.format(r.updatedAt)}</span>
            </div>
            <div className={s.cardActions}>
              <Link className={s.link} href={`/edit/${r.id}`}><Icon name="edit" size={14} />编辑</Link>
              {publishedAt ? (
                <Link className={s.link} href={`/r/${r.slug}`} target="_blank"><Icon name="eye" size={14} />展示页</Link>
              ) : (
                <Link className={s.link} href={`/r/${r.slug}?draft=1`} target="_blank"><Icon name="eye" size={14} />草稿预览</Link>
              )}
              <Link className={s.link} href={publishedAt ? `/r/${r.slug}/print` : `/r/${r.slug}/print?draft=1`} target="_blank"><Icon name="print" size={14} />PDF</Link>
            </div>
          </article>
        );
      })}
    </div>
  );
}
