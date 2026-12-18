import Link from 'next/link';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { isAuthRequired } from '@/lib/auth/session';
import { requireAdminPage } from '@/lib/auth/guard';
import { listResumes } from '@/lib/resume/repo';
import { cardStateOf, type LibraryCard } from '@/lib/resume/library';
import { LogoutButton } from '@/components/auth/logout-button';
import { NewResumeButton } from './new-button';
import { ImportButton } from './import-button';
import { Onboarding } from './onboarding';
import { ResumeLibrary } from './library';
import { AdminStage } from './stage';
import s from './admin.module.css';

/** 日期按服务端时区显示；容器里用 TZ 环境变量指定（见 docker-compose.yml） */
const dayFormat = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

// 走马灯只放氛围文案（统计数字固定在列表标题右侧，不跟着滚动）
const TICKER = ['RESUMATE ARCHIVE', 'SCALE 1:2000', 'SECTOR 07', 'STRUCTURE ONLINE', 'ARC-07 / TUBE 04', 'GRID 24×24', 'ELEV 260'];

/**
 * 后台：简历列表 + 首启引导。整页在登录态后面（proxy 拦截 + ResumeList 内再校验一次）；
 * 公开的首页在 `/`，展示页在 /r/[slug]。
 * 视觉上走「巨构档案库」主题（配色与插画见 admin.module.css / stage.tsx），只作用于本页。
 * 列表的搜索 / 筛选 / 排序 / 卡片菜单在客户端组件 library.tsx 里做；时间标签在这里按服务端 TZ 格式化好再传过去。
 */
export const metadata = { title: '后台' };

export default function AdminPage() {
  return (
    <AdminStage>
      <header className={s.header}>
        <div className={s.masthead}>
          <p className={s.kicker}>MEGASTRUCTURE ARCHIVE · 巨构档案库</p>
          <h1 className={s.logo} data-text="RESUMATE">
            <Link href="/" className={s.logoLink}>Resu<em>mate</em></Link>
          </h1>
          <p className={s.tagline}>
            <span>简历管理</span>
            <span className={s.sep} aria-hidden="true" />
            <Link className={s.homeLink} href="/">查看站点首页</Link>
          </p>
        </div>
        <Suspense fallback={null}>
          <DashboardActions />
        </Suspense>
      </header>
      <div className={s.rule} aria-hidden="true" />
      <Suspense fallback={<div className={s.empty}>加载中…</div>}>
        <ResumeList />
      </Suspense>
    </AdminStage>
  );
}

async function DashboardActions() {
  // 读取"是否需要登录"属于运行期配置，io() 让它不进静态壳
  await io();
  return (
    <div className={s.actions}>
      <ImportButton />
      <NewResumeButton />
      {isAuthRequired() && <LogoutButton className={s.iconAction} />}
    </div>
  );
}

async function ResumeList() {
  await requireAdminPage();
  const resumes = await listResumes();
  if (resumes.length === 0) return <Onboarding />;

  const cards: LibraryCard[] = resumes.map((r) => {
    const { publishedAt, hasUnpublishedChanges } = r.publication;
    const publishedIso = publishedAt ? publishedAt.toISOString() : null;
    return {
      id: r.id,
      title: r.title,
      slug: r.slug,
      state: cardStateOf({ publishedAt: publishedIso, hasUnpublishedChanges }),
      updatedAt: r.updatedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      updatedLabel: dayFormat.format(r.updatedAt),
      updatedFull: dateFormat.format(r.updatedAt),
      publishedTitle: publishedAt ? `发布于 ${dateFormat.format(publishedAt)}` : null,
      publication: { publishedAt: publishedIso, hasUnpublishedChanges },
    };
  });

  return <ResumeLibrary items={cards} ticker={TICKER} />;
}
