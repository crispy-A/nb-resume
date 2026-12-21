import Link from 'next/link';
import { Suspense } from 'react';
import { io } from 'next/cache';
import { isAuthRequired } from '@/lib/auth/session';
import { requireAdminPage } from '@/lib/auth/guard';
import { listResumes } from '@/lib/resume/repo';
import { cardStateOf, type LibraryCard } from '@/lib/resume/library';
import { LogoutButton } from '@/components/auth/logout-button';
import { GlassBrand } from '@/components/glass/brand';
import { Icon } from '@/components/ui/icon';
import g from '@/components/glass/glass.module.css';
import { NewResumeButton } from './new-button';
import { ImportButton } from './import-button';
import { Onboarding } from './onboarding';
import { ResumeLibrary } from './library';
import { AdminStage } from './stage';
import s from './admin.module.css';

/** 日期按服务端时区显示；容器里用 TZ 环境变量指定（见 docker-compose.yml） */
const dayFormat = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * 后台：简历列表 + 首启引导。整页在登录态后面（proxy 拦截 + ResumeList 内再校验一次）；
 * 公开的首页在 `/`，展示页在 /r/[slug]。
 * 视觉上走「流光玻璃」主题（材质与背景见 components/glass，版式见 admin.module.css），只作用于本页。
 * 列表的搜索 / 筛选 / 排序 / 卡片菜单在客户端组件 library.tsx 里做；时间标签在这里按服务端 TZ 格式化好再传过去。
 */
export const metadata = { title: '后台' };

export default function AdminPage() {
  return (
    <AdminStage>
      <header className={g.nav}>
        <GlassBrand tag="WORKSPACE" />
        <Link className={s.homeLink} href="/">
          <Icon name="home" size={15} />
          查看站点首页
        </Link>
      </header>

      <section className={s.hero}>
        <div className={s.heroCopy}>
          <p className={g.eyebrow}>
            <span className={g.eyebrowDot} aria-hidden="true" />
            RESUME STUDIO · 简历工作台
          </p>
          <h1 className={s.title}>简历管理</h1>
          <p className={s.subtitle}>整理、打磨并发布每一份简历，让好内容被清晰看见。</p>
        </div>
        <Suspense fallback={null}>
          <DashboardActions />
        </Suspense>
      </section>

      <Suspense fallback={<div className={s.empty}>正在加载简历…</div>}>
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

  return <ResumeLibrary items={cards} />;
}
