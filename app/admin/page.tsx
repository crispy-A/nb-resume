import { Suspense } from 'react';
import { requireAdminPage } from '@/lib/auth/guard';
import { listResumes } from '@/lib/resume/repo';
import type { LibraryCard } from '@/lib/resume/library';
import { GlassBrand } from '@/components/glass/brand';
import { Icon } from '@/components/ui/icon';
import { NewResumeButton } from './new-button';
import { Onboarding } from './onboarding';
import { ResumeLibrary } from './library';
import { AdminStage } from './stage';
import s from './admin.module.css';

/** 日期按服务端时区显示；容器里用 TZ 环境变量指定（见 docker-compose.yml） */
const dayFormat = new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' });
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'short', day: 'numeric' });

/**
 * 后台：简历列表 + 首启引导。整页在登录态后面（proxy 拦截 + ResumeList 内再校验一次）；
 * 首页在 `/`，展示页在 /r/[slug]（两者都需要管理会话查看简历内容）。
 * 视觉上走「流光玻璃」主题（材质与背景见 components/glass，版式见 admin.module.css），只作用于本页。
 * 列表的搜索 / 排序 / 卡片菜单在客户端组件 library.tsx 里做；时间标签在这里按服务端 TZ 格式化好再传过去。
 */
export const metadata = { title: '后台' };

export default function AdminPage() {
  return (
    <AdminStage>
      <div className={s.shell}>
        {/* 侧边导航：品牌 / 新建 / 返回首页；窄屏由 CSS 折回顶部横栏 */}
        <aside className={s.sidebar} aria-label="后台导航">
          <div className={s.sideBrand}>
            <GlassBrand />
          </div>
          <div className={s.sideRule} aria-hidden="true" />
          <div className={s.sideActions}>
            <Suspense fallback={null}>
              <NewResumeButton />
            </Suspense>
          </div>
          <div className={s.sideFoot}>
            {/* 用普通链接整页返回：首页带内联 scrollRestoration 脚本，客户端软导航会触发 React 的 script 警告 */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a className={s.backHome} href="/" aria-label="返回首页" title="返回首页">
              <Icon name="home" size={16} />
              <span className={s.backHomeLabel}>返回首页</span>
            </a>
          </div>
        </aside>

        <main className={s.content}>
          <h1 className={s.srOnly}>简历管理</h1>
          <Suspense fallback={<div className={s.empty}>正在加载简历…</div>}>
            <ResumeList />
          </Suspense>
        </main>
      </div>
    </AdminStage>
  );
}

async function ResumeList() {
  await requireAdminPage();
  const resumes = await listResumes();
  if (resumes.length === 0) return <Onboarding />;

  const cards: LibraryCard[] = resumes.map((r) => {
    return {
      id: r.id,
      title: r.title,
      slug: r.slug,
      updatedAt: r.updatedAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
      updatedLabel: dayFormat.format(r.updatedAt),
      updatedFull: dateFormat.format(r.updatedAt),
    };
  });

  return <ResumeLibrary items={cards} />;
}
