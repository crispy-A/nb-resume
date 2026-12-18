'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import e from './editor.module.css';
import s from '@/components/ui/ui.module.css';
import { Icon, type IconName } from '@/components/ui/icon';
import { Sheet } from '@/components/resume/sheet';
import { ModuleEditor, ADDABLE_TYPES } from './module-editors';
import { CheckupPanel } from './checkup-panel';
import { useEditor, type Editor } from '@/lib/resume/editor';
import { MODULE_META, LAYOUT_IDS, LAYOUT_META, type LayoutId, type Module, type ModuleType, type Resume, type ResumeContent, type ThemeId } from '@/lib/resume/schema';
import { firstPublishChecklist, publishBlockers, type FirstPublishChecklist } from '@/lib/resume/readiness';
import { buildCheckup, type CheckIssue, type CheckTarget, type LocateRequest } from '@/lib/resume/checkup';
import { moduleNavStatus } from '@/lib/resume/module-status';
import { THEMES } from '@/lib/resume/render';
import { toast } from '@/components/ui/form';
import { LogoutButton } from '@/components/auth/logout-button';

const MODULE_ICON: Record<ModuleType, IconName> = {
  basics: 'user', about: 'quote', education: 'cap', experience: 'briefcase', projects: 'code',
  skills: 'zap', credentials: 'award', languages: 'globe', portfolio: 'image', custom: 'lines',
};

/** 任务条「至少完成一段经历或项目」可跳转的模块类型 */
const HISTORY_TYPES: ModuleType[] = ['education', 'experience', 'projects'];

interface EditorPageProps {
  initialResume: Resume;
  /** 发布状态（见 lib/resume/repo.ts 的 Publication）：publishedAt 为 null 表示从未发布 */
  publication?: { publishedAt: Date | null; hasUnpublishedChanges: boolean };
  /** 已发布的内容快照，用来判断"有没有未发布的修改" */
  publishedContent?: ResumeContent | null;
  /** 部署配置了口令时显示"退出登录"；开发模式免登录时不显示 */
  authRequired?: boolean;
}

export function EditorPage({ initialResume, publication, publishedContent = null, authRequired = false }: EditorPageProps) {
  const editor = useEditor(initialResume, { publishedAt: publication?.publishedAt ?? null, publishedContent });
  const { state } = editor;
  const [activeId, setActiveId] = useState<string | null>(state.content.modules[0]?.id ?? null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [zoom, setZoom] = useState(1);
  /** 侧栏视图：模块导航 / 简历体检 */
  const [navMode, setNavMode] = useState<'modules' | 'check'>('modules');
  /** 体检面板的「定位」请求：nonce 变化时目标模块的列表编辑器重新挂载并展开到目标条目 / 要点 */
  const [locate, setLocate] = useState<LocateRequest | null>(null);
  const locateSeq = useRef(0);
  /** 窄屏下左栏 / 右栏变成浮层，由顶栏按钮唤出 */
  const [panel, setPanel] = useState<'nav' | 'preview' | null>(null);
  /** 顶栏「更多」菜单是否展开 */
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  /** 首次发布任务条：是否打开过预览（存 localStorage，按简历记）与收起状态 */
  const [previewed, setPreviewed] = useState(false);
  const [taskCollapsed, setTaskCollapsed] = useState(false);
  /** 发布成功面板：记住关掉的是哪一次发布；下一次发布成功后重新弹出 */
  const [dismissedPublishAt, setDismissedPublishAt] = useState<Date | null>(null);
  const [deleting, setDeleting] = useState(false);
  /** 删除后整页跳转时，别被 beforeunload 的「未保存」提示拦一道（内容已经删掉了） */
  const skipUnloadGuard = useRef(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const basicsModule = state.content.modules.find((m) => m.type === 'basics');
  const basicsId = basicsModule?.id ?? null;
  const basicsName = (basicsModule?.items as { name?: string } | undefined)?.name ?? '';

  const previewStoreKey = `resumate:previewed:${state.id}`;
  const taskStoreKey = `resumate:first-publish-collapsed:${state.id}`;
  // 这两个偏好只存在于浏览器，挂载后再读；否则服务端渲染与水合结果对不上
  /* eslint-disable react-hooks/set-state-in-effect -- 读取只存在于 localStorage 的偏好，挂载前服务端拿不到，只能在挂载后同步一次 */
  useEffect(() => {
    try {
      setPreviewed(window.localStorage.getItem(previewStoreKey) === '1');
      setTaskCollapsed(window.localStorage.getItem(taskStoreKey) === '1');
    } catch {
      /* 隐私模式下 localStorage 不可用：按默认值（未预览 / 展开）处理 */
    }
  }, [previewStoreKey, taskStoreKey]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const markPreviewed = () => {
    setPreviewed(true);
    try {
      window.localStorage.setItem(previewStoreKey, '1');
    } catch {
      /* 忽略 */
    }
  };

  const toggleTaskCollapsed = () => {
    const next = !taskCollapsed;
    setTaskCollapsed(next);
    try {
      window.localStorage.setItem(taskStoreKey, next ? '1' : '0');
    } catch {
      /* 忽略 */
    }
  };

  const goTo = (id: string) => {
    setActiveId(id);
    setPanel(null);
    document.getElementById(`m-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  /** 跳到个人信息模块，并把焦点放到指定输入框（滚动稳定后再聚焦） */
  const goToBasicsField = (selector: string) => {
    if (!basicsId) return;
    goTo(basicsId);
    requestAnimationFrame(() => {
      document.querySelector<HTMLElement>(`#m-${basicsId} ${selector}`)?.focus({ preventScroll: true });
    });
  };

  // 滚动侦测：中栏哪个模块在视口中
  useEffect(() => {
    const root = mainRef.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting && en.intersectionRatio >= 0.35) setActiveId((en.target as HTMLElement).dataset.module ?? null);
        }
      },
      { root, threshold: [0.35, 0.6] },
    );
    root.querySelectorAll('[data-module]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [state.content.modules.length]);

  // 离开页面前若有未保存内容，提示
  useEffect(() => {
    function onBeforeUnload(ev: BeforeUnloadEvent) {
      if (state.dirty && !skipUnloadGuard.current) {
        ev.preventDefault();
        ev.returnValue = '';
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state.dirty]);

  // 发布失败给一条 toast；发布成功由右下角的结果面板告知（含公开链接与 PDF 状态）
  useEffect(() => {
    if (editor.publishError) toast(editor.publishError);
  }, [editor.publishError]);

  // 「更多」菜单：点外面或按 Esc 关闭
  useEffect(() => {
    if (!moreOpen) return;
    function onDown(ev: MouseEvent) {
      if (moreRef.current && !moreRef.current.contains(ev.target as Node)) setMoreOpen(false);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key === 'Escape') setMoreOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  const addModule = (type: ModuleType) => {
    const id = editor.addModule(type);
    setShowAddMenu(false);
    if (id) {
      toast(`已添加「${MODULE_META[type].label}」`);
      requestAnimationFrame(() => goTo(id));
    }
  };

  const removeModule = (id: string) => {
    const m = state.content.modules.find((x) => x.id === id);
    if (!m) return;
    if (!confirm(`删除模块「${m.title}」及其所有内容？此操作可用 Ctrl+Z 撤销。`)) return;
    editor.dispatch({ type: 'REMOVE_MODULE', id });
    // 用删除后的剩余模块算新的激活项，不能用还没更新的 state
    const rest = state.content.modules.filter((x) => x.id !== id);
    if (activeId === id) setActiveId(rest[0]?.id ?? null);
  };

  const viewUrl = `/r/${state.slug}`;
  // 有未发布的修改时，"查看"和"打印"都走草稿预览（需登录），发布前先看到将要发布的样子
  const viewHref = editor.hasUnpublishedChanges ? `${viewUrl}?draft=1` : viewUrl;
  const printHref = editor.hasUnpublishedChanges ? `/r/${state.slug}/print?draft=1` : `/r/${state.slug}/print`;
  const publishedOnce = editor.state.publishedAt !== null;
  /** 简历体检报告：每次内容 / 发布状态变化都重新算（纯函数，数据量小） */
  const checkup = buildCheckup(state.content, { published: publishedOnce, hasUnpublishedChanges: editor.hasUnpublishedChanges });

  /**
   * 发布：先做发布前检查。只有「会导致页面几乎为空」的问题才要求确认（确认后仍可发布）；
   * 低风险问题（必填为空的条目不会展示）不拦，由任务条与状态区提醒。
   */
  const handlePublish = () => {
    const blockers = publishBlockers(state.content);
    if (blockers.length > 0) {
      const ok = confirm(`发布前请确认：\n\n${blockers.map((b) => `· ${b}`).join('\n')}\n\n访客打开时会看到一份不完整的简历。仍要发布吗？`);
      if (!ok) return;
    }
    editor.publish();
  };

  const handleDelete = async () => {
    if (!confirm(`删除「${state.title}」？公开链接会立刻失效，删除后无法恢复。`)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/resumes/${state.id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error(`服务端返回 ${res.status}`);
      skipUnloadGuard.current = true;
      // 必须整页跳转：客户端路由缓存里还留着这份简历的页面，整页刷新才会清掉
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign('/admin');
    } catch (err) {
      setDeleting(false);
      toast(`删除失败：${err instanceof Error ? err.message : '网络错误'}`);
    }
  };

  /** 打开左侧栏的体检标签（窄屏下侧栏是浮层，顺手唤出） */
  const openCheck = () => {
    setNavMode('check');
    if (window.matchMedia('(max-width: 760px)').matches) setPanel('nav');
  };

  /** 执行体检问题的「定位」：按目标类型滚动 / 展开 / 聚焦 */
  const locateTarget = (t: CheckTarget) => {
    if (t.kind === 'none') return;
    if (t.kind === 'publish') {
      handlePublish();
      return;
    }
    if (t.kind === 'field') {
      goTo(t.moduleId);
      const selector =
        t.field === 'name' ? '[data-basics-field="name"]'
          : t.field === 'email' ? '[data-basics-field="email"]'
            : t.field === 'phone' ? '[data-basics-field="phone"]'
              : t.field === 'link' ? '[data-basics-field="links"]'
                : '[data-basics-field="avatar"]';
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`#m-${t.moduleId} ${selector}`);
        if (!el) return;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        // 链接 / 头像字段的外层是包装 div，真正能聚焦的是里面的输入框
        if (t.field === 'link' || t.field === 'avatar') el.querySelector<HTMLInputElement>('input')?.focus({ preventScroll: true });
        else el.focus({ preventScroll: true });
      });
      return;
    }
    if (t.kind === 'module') {
      goTo(t.moduleId);
      return;
    }
    // item / bullet：换 nonce 让目标模块的列表编辑器重挂载（初始化时直接展开到条目 / 子项目并聚焦要点）
    locateSeq.current += 1;
    setLocate({ nonce: locateSeq.current, target: t });
    setActiveId(t.moduleId);
    setPanel(null);
  };

  const handleLocateIssue = (issue: CheckIssue) => locateTarget(issue.target);

  /* ---------- 统一状态区（文档 6.1）：顶栏只保留一个状态位 ---------- */

  type StatusPhase = 'saving' | 'publishing' | 'draft' | 'changed' | 'synced' | 'save-error' | 'publish-error';
  let phase: StatusPhase;
  let statusText: string;
  let statusShort: string;
  let statusDetail: string | undefined;
  let statusAction: (() => void) | null = null;
  if (editor.saveStatus === 'error') {
    phase = 'save-error';
    statusText = '保存失败 · 点击查看原因';
    statusShort = '保存失败';
    statusDetail = editor.saveError ?? '自动保存没有成功，请检查网络后重试';
    statusAction = () => toast(statusDetail!);
  } else if (editor.publishError) {
    phase = 'publish-error';
    statusText = '发布失败 · 重试';
    statusShort = '发布失败';
    statusDetail = editor.publishError;
    statusAction = handlePublish;
  } else if (editor.publishing) {
    phase = 'publishing';
    statusText = '发布中…';
    statusShort = '发布中…';
  } else if (editor.saveStatus === 'saving') {
    phase = 'saving';
    statusText = '保存中';
    statusShort = '保存中';
  } else if (!publishedOnce) {
    phase = 'draft';
    statusText = '已保存 · 草稿';
    statusShort = '草稿';
  } else if (editor.hasUnpublishedChanges) {
    phase = 'changed';
    statusText = '已保存 · 有未发布修改';
    statusShort = '未发布修改';
  } else {
    phase = 'synced';
    statusText = '已发布 · 与公开页一致';
    statusShort = '已发布';
  }
  const statusBody = (
    <>
      <span className={e.statusFull}>{statusText}</span>
      <span className={e.statusShort}>{statusShort}</span>
    </>
  );
  // 发布按钮文案：桌面端用完整文案，移动端（≤760）换成更短的版本，避免顶栏被挤爆
  const publishLabelFull = editor.publishing ? '发布中…' : editor.hasUnpublishedChanges ? (publishedOnce ? '发布修改' : '发布并公开') : '已发布';
  const publishLabelShort = editor.publishing ? '发布中…' : editor.hasUnpublishedChanges ? (publishedOnce ? '发布修改' : '发布') : '已发布';
  // data-status 保留旧取值域（idle / saving / saved / error）：冒烟脚本靠它判断「自动保存到达已保存」
  const dataStatus = phase === 'save-error' || phase === 'publish-error' ? 'error' : phase === 'saving' || phase === 'publishing' ? 'saving' : editor.saveStatus === 'saved' ? 'saved' : 'idle';

  /* ---------- 首次发布任务条 ---------- */

  const checklist = firstPublishChecklist(state.content, { previewed, published: publishedOnce, incomplete: editor.stats.incomplete });
  const historyTarget =
    state.content.modules.find((m) => m.visible && HISTORY_TYPES.includes(m.type)) ??
    state.content.modules.find((m) => HISTORY_TYPES.includes(m.type));
  const goToHistory = () => {
    if (historyTarget) goTo(historyTarget.id);
    else {
      // 没有可用的经历 / 项目 / 教育模块：直接把添加模块菜单打开（窄屏还要把导航浮层唤出来）
      setPanel('nav');
      setShowAddMenu(true);
    }
  };

  const showPublishPanel = editor.lastPublishOkAt !== null && editor.state.publishedAt !== null && dismissedPublishAt !== editor.lastPublishOkAt;

  return (
    <div className={e.app}>
      <header className={e.topbar}>
        <div className={e.topbarLeft}>
          <Link href="/admin" className={e.backLink} aria-label="返回后台" title="返回后台">
            <Icon name="arrowLeft" size={16} />
            <span className={e.backLabel}>返回后台</span>
          </Link>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.mToggleNav}`} onClick={() => setPanel((p) => (p === 'nav' ? null : 'nav'))} aria-label="模块导航" aria-expanded={panel === 'nav'}>
            <Icon name="lines" />
          </button>
          {/* 移动端顶栏中间：当前模块（桌面端显示简历标题输入框） */}
          <span className={e.mobileCurrent} data-mobile-current>{navMode === 'check' ? '简历体检' : (state.content.modules.find((m) => m.id === activeId)?.title ?? '编辑内容')}</span>
          <input
            className={e.titleInput}
            value={state.title}
            maxLength={60}
            onChange={(ev) => editor.dispatch({ type: 'SET_TITLE', title: ev.target.value })}
            aria-label="简历标题"
          />
          <span className={e.crumb}>{viewUrl}</span>
        </div>
        <div className={e.topbarRight}>
          {editor.stats.incomplete > 0 && (
            <button
              type="button"
              className={`${s.badge} ${s.badgeWarn} ${e.incompleteBadge}`}
              onClick={openCheck}
              title="打开简历体检，逐条定位未完善的内容"
              aria-label={`${editor.stats.incomplete} 处未完善，打开简历体检`}
            >
              {editor.stats.incomplete} 处未完善
            </button>
          )}
          {statusAction ? (
            <button
              type="button"
              className={`${e.saveStatus} ${e.saveStatusAction}`}
              data-status={dataStatus}
              data-phase={phase}
              aria-live="polite"
              onClick={statusAction}
              title={statusDetail}
            >
              <i className={e.saveDot} />
              {statusBody}
            </button>
          ) : (
            <span className={e.saveStatus} data-status={dataStatus} data-phase={phase} aria-live="polite" title={statusDetail}>
              <i className={e.saveDot} />
              {statusBody}
            </span>
          )}
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.undoBtn}`} onClick={editor.undo} disabled={!editor.canUndo} aria-label="撤销" title="撤销 (Ctrl+Z)"><Icon name="undo" /></button>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.undoBtn}`} onClick={editor.redo} disabled={!editor.canRedo} aria-label="重做" title="重做 (Ctrl+Shift+Z)"><Icon name="redo" /></button>
          <span className={`${s.dividerV} ${e.undoBtn}`} />
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.mTogglePreview}`} onClick={() => setPanel((p) => (p === 'preview' ? null : 'preview'))} aria-label="A4 预览" aria-expanded={panel === 'preview'}>
            <Icon name="file" />
          </button>
          {/* 预览：有未发布修改时打开草稿预览（需登录），否则直接打开展示页。点过即算完成首次发布任务条的「检查预览」 */}
          <a
            href={viewHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`${s.btn} ${e.previewBtn}`}
            title={editor.hasUnpublishedChanges ? '预览草稿：查看当前正在编辑的内容（需要登录，访客看不到）' : '打开展示页'}
            aria-label="预览"
            onClick={markPreviewed}
          >
            <Icon name="eye" />
            <span className={`${s.btnLabel} ${e.previewLabel}`}>预览</span>
          </a>
          <div className={`${e.moreWrap} ${e.topbarMore}`} ref={moreRef}>
            <button
              type="button"
              className={`${s.btn} ${s.btnGhost}`}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              aria-label="更多操作"
              onClick={() => setMoreOpen((v) => !v)}
            >
              <Icon name="more" />
              <span className={s.btnLabel}>更多</span>
            </button>
            {moreOpen && (
              <div className={e.moreMenu} role="menu" aria-label="更多操作">
                <a role="menuitem" href={printHref} target="_blank" rel="noopener noreferrer" className={s.menuItem} onClick={() => { setMoreOpen(false); markPreviewed(); }}>
                  <Icon name="print" size={14} />
                  打印 / PDF 预览
                </a>
                {publishedOnce && (
                  <a role="menuitem" href={`${viewUrl}/resume.pdf`} target="_blank" rel="noopener noreferrer" className={s.menuItem} aria-label="下载 PDF" onClick={() => setMoreOpen(false)}>
                    <Icon name="download" size={14} />
                    下载 PDF
                  </a>
                )}
                {/* 导出走浏览器直接下载（同源带 cookie），不经过编辑器状态 */}
                <a role="menuitem" href={`/api/resumes/${state.id}/export`} download={`${state.slug}.resumate.json`} className={s.menuItem} aria-label="导出 JSON" onClick={() => setMoreOpen(false)}>
                  <Icon name="download" size={14} />
                  导出 JSON
                </a>
                <div className={s.menuSep} role="separator" />
                {authRequired && <LogoutButton menuItem />}
                <button type="button" role="menuitem" className={`${s.menuItem} ${s.menuItemDanger}`} onClick={() => { setMoreOpen(false); void handleDelete(); }} disabled={deleting}>
                  <Icon name="trash" size={14} />
                  {deleting ? '删除中…' : '删除简历'}
                </button>
              </div>
            )}
          </div>
          {editor.hasUnpublishedChanges && <span className={e.publishHint}>发布后，访客才能看到当前内容</span>}
          <button
            type="button"
            className={`${s.btn} ${e.publishBtn} ${editor.hasUnpublishedChanges ? s.btnPrimary : s.btnGhost}`}
            onClick={handlePublish}
            disabled={editor.publishing || !editor.hasUnpublishedChanges}
            aria-label="发布"
            title={
              !editor.hasUnpublishedChanges
                ? '已发布：展示页与这里一致'
                : publishedOnce
                  ? '有未发布的修改：把当前内容发布到展示页'
                  : '还没发布过：发布后展示页才会对访客可见'
            }
          >
            <Icon name={editor.hasUnpublishedChanges ? 'upload' : 'check'} />
            <span className={`${s.btnLabel} ${e.publishLabel}`}>
              <span className={e.publishFull}>{publishLabelFull}</span>
              <span className={e.publishShort}>{publishLabelShort}</span>
            </span>
          </button>
        </div>
      </header>

      <div className={`${e.layout} ${navMode === 'check' ? e.layoutCheck : ''}`}>
        {/* 左栏：模块导航 / 简历体检（两个标签共用一栏） */}
        <aside className={`${e.nav} ${panel === 'nav' ? e.navOpen : ''}`} aria-label="侧栏">
          <div className={e.navTabs}>
            <div className={e.navTablist} role="tablist" aria-label="侧栏视图">
              <button
                type="button"
                role="tab"
                id="nav-tab-modules"
                aria-selected={navMode === 'modules'}
                aria-controls="nav-panel"
                className={e.navTab}
                onClick={() => setNavMode('modules')}
              >
                模块
              </button>
              <button
                type="button"
                role="tab"
                id="nav-tab-check"
                aria-selected={navMode === 'check'}
                aria-controls="nav-panel"
                className={e.navTab}
                onClick={() => setNavMode('check')}
              >
                体检
                {checkup.issues.length > 0 ? (
                  <span className={e.tabBadge} data-tone={checkup.summary.level === 'fail' ? 'fail' : 'warn'} data-check-count>
                    {checkup.issues.length}
                  </span>
                ) : (
                  <span className={e.tabOk} aria-hidden="true">✓</span>
                )}
                <span className={e.srOnly}>{checkup.issues.length > 0 ? `${checkup.summary.text}` : '通过'}</span>
              </button>
            </div>
            <button type="button" className={e.panelClose} onClick={() => setPanel(null)} aria-label="收起侧栏"><Icon name="x" size={14} /></button>
          </div>
          {navMode === 'modules' ? (
            <div className={e.navPanel} id="nav-panel" role="tabpanel" aria-labelledby="nav-tab-modules">
              <div className={e.navHead}>
                <span>简历模块</span>
                <span style={{ textTransform: 'none', letterSpacing: 0 }}>{editor.stats.visible}/{editor.stats.modules} 显示</span>
              </div>
              <NavList modules={state.content.modules} activeId={activeId} onSelect={goTo} onToggle={(id) => editor.dispatch({ type: 'TOGGLE_VISIBLE', id })} onMove={(id, to) => editor.dispatch({ type: 'MOVE_MODULE', id, toIndex: to })} />
              <div className={e.navFoot}>
                <button type="button" className={`${s.btn} ${s.btnSm}`} style={{ width: '100%', justifyContent: 'center' }} onClick={() => setShowAddMenu((v) => !v)}>
                  <Icon name="plus" size={14} />
                  添加模块
                </button>
                {showAddMenu && <AddMenu onPick={addModule} onClose={() => setShowAddMenu(false)} existing={state.content.modules.map((m) => m.type)} />}
              </div>
            </div>
          ) : (
            <div className={e.navPanel} id="nav-panel" role="tabpanel" aria-labelledby="nav-tab-check">
              <CheckupPanel report={checkup} onLocate={handleLocateIssue} />
            </div>
          )}
          {/* 移动端（≤760）工具区：桌面顶栏的返回后台 / 撤销重做 / 标题 / A4 预览 / 更多操作都收进抽屉底部，
              顶栏只保留 ☰ | 当前模块 | 保存状态 | 预览 | 发布（文档 9.2 / 原则 5） */}
          <div className={e.navMobileBar} data-mobile-bar>
            <label className={e.navMobileField}>
              <span>简历标题</span>
              <input
                className={e.navMobileTitle}
                value={state.title}
                maxLength={60}
                onChange={(ev) => editor.dispatch({ type: 'SET_TITLE', title: ev.target.value })}
                aria-label="简历标题"
              />
            </label>
            <div className={e.navMobileRow}>
              <Link href="/admin" className={e.navMobileBtn} data-mobile-back>
                <Icon name="arrowLeft" size={15} />
                返回后台
              </Link>
              <button type="button" className={e.navMobileBtn} onClick={editor.undo} disabled={!editor.canUndo} data-mobile-undo>
                <Icon name="undo" size={15} />
                撤销
              </button>
              <button type="button" className={e.navMobileBtn} onClick={editor.redo} disabled={!editor.canRedo} data-mobile-redo>
                <Icon name="redo" size={15} />
                重做
              </button>
              <button type="button" className={e.navMobileBtn} onClick={() => setPanel('preview')} data-mobile-a4>
                <Icon name="file" size={15} />
                A4 预览
              </button>
            </div>
            <div className={e.navMobileMenu} role="menu" aria-label="更多操作">
              <a role="menuitem" href={printHref} target="_blank" rel="noopener noreferrer" className={e.navMobileItem} onClick={() => { setPanel(null); markPreviewed(); }}>
                <Icon name="print" size={14} />
                打印 / PDF 预览
              </a>
              {publishedOnce && (
                <a role="menuitem" href={`${viewUrl}/resume.pdf`} target="_blank" rel="noopener noreferrer" className={e.navMobileItem} aria-label="下载 PDF" onClick={() => setPanel(null)}>
                  <Icon name="download" size={14} />
                  下载 PDF
                </a>
              )}
              <a role="menuitem" href={`/api/resumes/${state.id}/export`} download={`${state.slug}.resumate.json`} className={e.navMobileItem} aria-label="导出 JSON" onClick={() => setPanel(null)}>
                <Icon name="download" size={14} />
                导出 JSON
              </a>
              {authRequired && <LogoutButton menuItem className={e.navMobileItem} />}
              <button type="button" role="menuitem" className={`${e.navMobileItem} ${e.navMobileDanger}`} onClick={() => { setPanel(null); void handleDelete(); }} disabled={deleting}>
                <Icon name="trash" size={14} />
                {deleting ? '删除中…' : '删除简历'}
              </button>
            </div>
          </div>
        </aside>

        {/* 中栏 */}
        <main className={e.main} ref={mainRef}>
          {!publishedOnce && (
            <FirstPublishTasks
              checklist={checklist}
              collapsed={taskCollapsed}
              onToggleCollapsed={toggleTaskCollapsed}
              onGoName={basicsId ? () => goToBasicsField('input') : null}
              onGoContact={basicsId ? () => goToBasicsField('input[type="email"]') : null}
              onGoHistory={goToHistory}
              historyActionLabel={historyTarget ? '去填写' : '添加模块'}
              previewHref={viewHref}
              onPreview={markPreviewed}
              onPublish={handlePublish}
              publishing={editor.publishing}
            />
          )}
          {state.content.modules.length === 0 && (
            <div style={{ padding: 80, textAlign: 'center', color: 'var(--fg-3)' }}>
              <p style={{ fontFamily: 'var(--display)', fontSize: 20, color: 'var(--fg-2)', marginBottom: 8 }}>这份简历还没有模块</p>
              <p style={{ marginBottom: 20 }}>从左侧「添加模块」开始</p>
              <button type="button" className={s.btn} onClick={() => setShowAddMenu(true)}><Icon name="plus" size={14} />添加模块</button>
            </div>
          )}
          {state.content.modules.map((m) => (
            <ModuleSection
              key={m.id}
              module={m}
              active={m.id === activeId}
              editor={editor}
              locate={locate}
              onRemove={() => removeModule(m.id)}
            />
          ))}
          <div className={e.appearance}>
            <div className={e.appearanceNote} role="note">
              <Icon name="info" size={14} />
              <span>外观设置会立即影响展示页和 PDF，不需要重新发布。内容修改仍然需要点击顶栏的发布按钮才能对访客生效；下载的 PDF 按已发布内容生成。</span>
            </div>
            <LayoutPicker value={state.layout} onChange={(layout) => editor.dispatch({ type: 'SET_LAYOUT', layout })} />
            <ThemePicker value={state.theme} onChange={(theme) => editor.dispatch({ type: 'SET_THEME', theme })} sampleName={basicsName} />
          </div>
        </main>

        {/* 右栏 */}
        <aside className={`${e.preview} ${panel === 'preview' ? e.previewOpen : ''}`} aria-label="实时预览">
          <div className={e.previewHead}>
            <span>A4 预览 · {LAYOUT_META[state.layout].name}</span>
            <div className={e.previewHeadRight}>
              <button type="button" className={e.zoomBtn} onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.1).toFixed(2)))} aria-label="缩小">−</button>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, minWidth: 36, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button type="button" className={e.zoomBtn} onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))} aria-label="放大">+</button>
              <button type="button" className={e.panelClose} onClick={() => setPanel(null)} aria-label="收起预览"><Icon name="x" size={14} /></button>
            </div>
          </div>
          {/* 文档 9.2 预览关系 + 10：把两种输出形态的分工写清楚 */}
          <div className={e.previewNote} role="note" data-preview-note>
            <Icon name="info" size={13} />
            <span>纸面预览：用于打印和 PDF。展示页预览：顶栏「预览」（有未发布修改时是草稿预览，仅登录可见），用于公开链接。</span>
          </div>
          <div className={e.previewScroll}>
            {/* zoom 会真实改变布局尺寸（不像 transform 缩放留空白 / 溢出） */}
            <div className={e.previewInner} style={{ zoom }}>
              <Sheet content={state.content} layout={state.layout} focusModuleId={activeId} />
            </div>
          </div>
        </aside>
      </div>

      {showPublishPanel && editor.lastPublishOkAt && (
        <PublishSuccessPanel key={editor.lastPublishOkAt.getTime()} slug={state.slug} onClose={() => setDismissedPublishAt(editor.lastPublishOkAt)} />
      )}
    </div>
  );
}

/* ---------- 首次发布任务条（文档 5.1） ---------- */

function FirstPublishTasks({
  checklist, collapsed, onToggleCollapsed, onGoName, onGoContact, onGoHistory, historyActionLabel, previewHref, onPreview, onPublish, publishing,
}: {
  checklist: FirstPublishChecklist;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onGoName: (() => void) | null;
  onGoContact: (() => void) | null;
  onGoHistory: () => void;
  historyActionLabel: string;
  previewHref: string;
  onPreview: () => void;
  onPublish: () => void;
  publishing: boolean;
}) {
  return (
    <section className={`${e.taskCard} ${collapsed ? e.taskCardCollapsed : ''}`} data-first-publish aria-label="首次发布任务">
      <div className={e.taskHead}>
        <h2 className={e.taskTitle}>
          首次发布
          <span className={e.taskCount}>完成度 {checklist.done} / {checklist.total}</span>
        </h2>
        <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={onToggleCollapsed} aria-expanded={!collapsed}>
          {collapsed ? '展开' : '收起'}
        </button>
      </div>
      {!collapsed && (
        <>
          <div className={e.taskProgress} aria-hidden="true">
            <i style={{ width: `${Math.round((checklist.done / checklist.total) * 100)}%` }} />
          </div>
          <ol className={e.taskList}>
            {checklist.steps.map((step) => (
              <li key={step.key} className={`${e.taskStep} ${step.done ? e.taskDone : ''}`} data-step={step.key} data-done={step.done}>
                <span className={e.taskMark} aria-hidden="true">{step.done && <Icon name="check" size={11} strokeWidth={2.4} />}</span>
                <span className={e.taskLabel}>{step.label}</span>
                <span className={e.srOnly}>{step.done ? '已完成' : '未完成'}</span>
                {!step.done && step.key === 'name' && onGoName && (
                  <button type="button" className={e.taskAction} onClick={onGoName}>去填写</button>
                )}
                {!step.done && step.key === 'contact' && onGoContact && (
                  <button type="button" className={e.taskAction} onClick={onGoContact}>去填写</button>
                )}
                {!step.done && step.key === 'history' && (
                  <button type="button" className={e.taskAction} onClick={onGoHistory}>{historyActionLabel}</button>
                )}
                {!step.done && step.key === 'preview' && (
                  <a href={previewHref} target="_blank" rel="noopener noreferrer" className={e.taskAction} onClick={onPreview}>打开预览</a>
                )}
                {!step.done && step.key === 'publish' && (
                  <button type="button" className={e.taskAction} onClick={onPublish} disabled={publishing}>
                    {publishing ? '发布中…' : '发布'}
                  </button>
                )}
              </li>
            ))}
          </ol>
          {checklist.incomplete > 0 && (
            <p className={e.taskWarn}>
              <Icon name="alert" size={13} />
              <span>另有 {checklist.incomplete} 处必填为空：这些条目不会出现在展示页，补全后即可显示。</span>
            </p>
          )}
        </>
      )}
    </section>
  );
}

/* ---------- 发布成功面板（文档 5.4）：公开链接 + 复制 + PDF 状态 + 打开公开页 ---------- */

function PublishSuccessPanel({ slug, onClose }: { slug: string; onClose: () => void }) {
  const publicPath = `/r/${slug}`;
  const [pdf, setPdf] = useState<'checking' | 'ready' | 'failed'>('checking');
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 轮询 HEAD：发布后 PDF 在后台生成，生成完 HEAD 会返回 200；失败 / 多次无果则提示改用打印页
  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let attempts = 0;
    const check = async () => {
      attempts += 1;
      let status: number | null = null;
      try {
        const res = await fetch(`${publicPath}/resume.pdf`, { method: 'HEAD', cache: 'no-store' });
        status = res.status;
      } catch {
        status = null;
      }
      if (!alive) return;
      if (status === 200) {
        setPdf('ready');
        return;
      }
      if (status === 503 || attempts >= 10) {
        setPdf('failed');
        return;
      }
      timer = setTimeout(() => void check(), 1500);
    };
    void check();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [publicPath]);

  useEffect(() => () => {
    if (copyTimer.current) clearTimeout(copyTimer.current);
  }, []);

  const copyLink = async () => {
    const url = `${window.location.origin}${publicPath}`;
    const done = () => {
      setCopied(true);
      if (copyTimer.current) clearTimeout(copyTimer.current);
      copyTimer.current = setTimeout(() => setCopied(false), 2000);
    };
    try {
      await navigator.clipboard.writeText(url);
      done();
      return;
    } catch {
      /* 非安全上下文（http 局域网 IP）没有 clipboard API：退回 execCommand */
    }
    try {
      const ta = document.createElement('textarea');
      ta.value = url;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) done();
      else toast('复制失败，请手动复制链接');
    } catch {
      toast('复制失败，请手动复制链接');
    }
  };

  return (
    <aside className={e.publishPanel} data-publish-panel role="status" aria-live="polite" aria-label="发布结果">
      <div className={e.publishHead}>
        <span className={e.publishOk} aria-hidden="true"><Icon name="check" size={14} strokeWidth={2.4} /></span>
        <b>已发布，展示页已更新</b>
        <button type="button" className={e.publishClose} onClick={onClose} aria-label="关闭发布结果"><Icon name="x" size={14} /></button>
      </div>
      <div className={e.publishRow}>
        <span className={e.publishKey}>公开链接</span>
        <code className={e.publishLink}>{publicPath}</code>
        <button type="button" className={`${s.btn} ${s.btnSm}`} onClick={() => void copyLink()}>
          <Icon name={copied ? 'check' : 'copy'} size={13} />
          {copied ? '已复制' : '复制链接'}
        </button>
      </div>
      <div className={e.publishRow}>
        <span className={e.publishKey}>PDF</span>
        <span className={e.publishPdf} data-pdf={pdf}>
          {pdf === 'checking' && '正在生成…'}
          {pdf === 'ready' && '已可下载'}
          {pdf === 'failed' && '生成失败，可改用打印页'}
        </span>
        {pdf === 'ready' && (
          <a className={`${s.btn} ${s.btnSm}`} href={`${publicPath}/resume.pdf`} target="_blank" rel="noopener noreferrer" aria-label="下载生成好的 PDF">
            <Icon name="download" size={13} />下载
          </a>
        )}
        {pdf === 'failed' && (
          <a className={`${s.btn} ${s.btnSm}`} href={`${publicPath}/print`} target="_blank" rel="noopener noreferrer">
            <Icon name="print" size={13} />打印页
          </a>
        )}
      </div>
      <p className={e.publishNote} data-publish-note>
        访客访问公开链接只会看到已发布的内容，下载的 PDF 也按已发布内容生成；编辑中的草稿预览（?draft=1）只有登录后可见。
      </p>
      <div className={e.publishActions}>
        <a className={`${s.btn} ${s.btnPrimary} ${s.btnSm}`} href={publicPath} target="_blank" rel="noopener noreferrer">
          <Icon name="external" size={13} />打开公开页
        </a>
      </div>
    </aside>
  );
}

/* ---------- 导航列表（含拖拽） ---------- */

function NavList({ modules, activeId, onSelect, onToggle, onMove }: { modules: Module[]; activeId: string | null; onSelect: (id: string) => void; onToggle: (id: string) => void; onMove: (id: string, to: number) => void }) {
  const [dropTarget, setDropTarget] = useState<{ id: string; where: 'before' | 'after' } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);

  const onDragOver = (ev: React.DragEvent, id: string) => {
    ev.preventDefault();
    const r = (ev.currentTarget as HTMLElement).getBoundingClientRect();
    const where = ev.clientY < r.top + r.height / 2 ? 'before' : 'after';
    if (dropTarget?.id !== id || dropTarget?.where !== where) setDropTarget({ id, where });
  };

  const onDrop = () => {
    if (!dragging || !dropTarget || dragging === dropTarget.id) {
      setDropTarget(null);
      setDragging(null);
      return;
    }
    const ids = modules.map((m) => m.id);
    const from = ids.indexOf(dragging);
    let to = ids.indexOf(dropTarget.id) + (dropTarget.where === 'after' ? 1 : 0);
    if (from < to) to -= 1;
    onMove(dragging, to);
    setDropTarget(null);
    setDragging(null);
  };

  return (
    <div className={e.navList} onDragOver={(ev) => ev.preventDefault()} onDrop={onDrop} onDragEnd={() => { setDragging(null); setDropTarget(null); }}>
      {modules.map((m) => {
        const isActive = m.id === activeId;
        const status = moduleNavStatus(m);
        const cls = [e.navItem, isActive && e.navItemActive, !m.visible && e.navItemHidden, dragging === m.id && e.navItemDragging, dropTarget?.id === m.id && (dropTarget.where === 'before' ? e.navItemDropBefore : e.navItemDropAfter)].filter(Boolean).join(' ');
        return (
          <div
            key={m.id}
            className={cls}
            draggable
            data-module={m.id}
            data-nav-status={status.tone}
            role="button"
            tabIndex={0}
            aria-current={isActive ? 'true' : undefined}
            onClick={() => onSelect(m.id)}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter' || ev.key === ' ') {
                ev.preventDefault();
                onSelect(m.id);
              }
            }}
            onDragStart={() => setDragging(m.id)}
            onDragOver={(ev) => onDragOver(ev, m.id)}
          >
            <span className={e.navGrip} aria-hidden="true"><Icon name="grip" size={12} strokeWidth={2.4} /></span>
            <span className={e.navIcon}><Icon name={MODULE_ICON[m.type]} size={15} /></span>
            <span className={e.navLabel}>
              {m.title}
              <small className={e.navStatus} data-tone={status.tone}>{status.text}</small>
            </span>
            <button type="button" className={e.navEye} aria-pressed={m.visible} aria-label={`${m.visible ? '隐藏' : '显示'} ${m.title}`} onClick={(ev) => { ev.stopPropagation(); onToggle(m.id); }}>
              <Icon name={m.visible ? 'eye' : 'eyeOff'} size={15} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

/* ---------- 添加模块菜单 ---------- */

function AddMenu({ onPick, onClose, existing }: { onPick: (t: ModuleType) => void; onClose: () => void; existing: ModuleType[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [onClose]);

  const groups: Record<string, ModuleType[]> = {};
  for (const t of ADDABLE_TYPES) {
    const meta = MODULE_META[t];
    // 单例模块已有则不再列出
    if (meta.singleton && existing.includes(t)) continue;
    (groups[meta.group] ??= []).push(t);
  }
  const order = ['核心', '经历', '能力', '更多'];

  return (
    <div className={e.addMenu} ref={ref} role="menu">
      {order.filter((g) => groups[g]?.length).map((g) => (
        <div key={g}>
          <div className={e.addMenuGroup}>{g}</div>
          {groups[g].map((t) => {
            const meta = MODULE_META[t];
            return (
              <button key={t} type="button" role="menuitem" className={e.addMenuItem} onClick={() => onPick(t)}>
                <Icon name={MODULE_ICON[t]} size={16} />
                <span><b>{meta.label}</b><span>{meta.description}</span></span>
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/* ---------- 模块区块 ---------- */

function ModuleSection({ module, active, editor, locate, onRemove }: { module: Module; active: boolean; editor: Editor; locate?: LocateRequest | null; onRemove: () => void }) {
  const meta = MODULE_META[module.type];
  const [editingTitle, setEditingTitle] = useState(false);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (editingTitle) titleRef.current?.focus();
  }, [editingTitle]);

  const commitTitle = () => {
    const v = titleRef.current?.textContent?.trim() ?? '';
    if (v && v !== module.title) editor.dispatch({ type: 'RENAME_MODULE', id: module.id, title: v.slice(0, 30) });
    else if (titleRef.current) titleRef.current.textContent = module.title;
    setEditingTitle(false);
  };

  return (
    <section id={`m-${module.id}`} data-module={module.id} className={`${e.module} ${active ? e.moduleActive : ''}`}>
      <header className={e.moduleHead}>
        <span className={e.moduleIcon}><Icon name={MODULE_ICON[module.type]} size={17} /></span>
        <h2
          ref={titleRef}
          className={e.moduleTitle}
          contentEditable={editingTitle}
          suppressContentEditableWarning
          onBlur={commitTitle}
          onKeyDown={(ev) => { if (ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } }}
          onDoubleClick={() => setEditingTitle(true)}
          title="双击重命名"
        >
          {module.title}
        </h2>
        {!meta.singleton && <span className={s.badge}>可多个</span>}
        {!module.visible && <span className={`${s.badge} ${s.badgeWarn}`}>已隐藏</span>}
        <div className={e.moduleActions} style={{ marginLeft: 'auto' }}>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => editor.dispatch({ type: 'TOGGLE_VISIBLE', id: module.id })}>
            <Icon name={module.visible ? 'eyeOff' : 'eye'} size={14} />
            {module.visible ? '隐藏' : '显示'}
          </button>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm}`} onClick={() => setEditingTitle(true)}>
            <Icon name="edit" size={14} />
            重命名
          </button>
          {meta.deletable && (
            <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnSm} ${s.btnDanger}`} onClick={onRemove}>
              <Icon name="trash" size={14} />
              删除
            </button>
          )}
        </div>
      </header>
      {meta.singleton === false && <p className={e.moduleDesc}>自定义模块：适合校园经历、开源贡献、志愿服务等。标题可随意命名。</p>}
      {module.type === 'experience' && <p className={e.moduleDesc}>一段实习可以包含多个项目，每个项目写 2 到 4 个要点，以动词开头，尽量带数字。下面的检测会实时提示。</p>}
      {module.type === 'projects' && <p className={e.moduleDesc}>大项目可以拆成多个子模块，每个模块各自的要点单独维护；小项目留空子模块，直接写要点即可。</p>}
      {module.type === 'basics' && <p className={e.moduleDesc}>招聘方看到的第一眼。头像建议用正装或干净背景的方照，一句话简介控制在 80 字以内。</p>}
      <ModuleEditor module={module} editor={editor} locate={locate} />
    </section>
  );
}

/* ---------- 主题选择 ---------- */

function ThemePicker({ value, onChange, sampleName }: { value: ThemeId; onChange: (t: ThemeId) => void; sampleName: string }) {
  return (
    <div>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--fg-3)', marginBottom: 12 }}>展示页主题</div>
      <div className={e.themeRow}>
        {THEMES.map((t) => (
          <button key={t.id} type="button" data-theme={t.id} className={`${e.themeCard} ${value === t.id ? e.themeCardActive : ''}`} onClick={() => onChange(t.id)} aria-pressed={value === t.id} aria-label={`${t.name}：${t.tagline}`}>
            {/* 迷你 Hero：卡片上挂 data-theme，子树直接复用该主题的 CSS 变量，所见即所得 */}
            <span className={e.themeMini} aria-hidden="true">
              <span className={e.themeMiniName}>{sampleName || '你的名字'}</span>
              <span className={e.themeMiniLine} />
              <span className={e.themeMiniPills}><i /><i /><i /></span>
            </span>
            <span className={e.themeName}>{t.name}</span>
            <span className={e.themeTagline}>{t.tagline}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- 纸面版式选择 ---------- */

function LayoutPicker({ value, onChange }: { value: LayoutId; onChange: (l: LayoutId) => void }) {
  return (
    <div>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.12em', color: 'var(--fg-3)', marginBottom: 12 }}>纸面版式</div>
      <div className={e.layoutRow}>
        {LAYOUT_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className={`${e.layoutCard} ${value === id ? e.layoutCardActive : ''}`}
            onClick={() => onChange(id)}
            aria-pressed={value === id}
            aria-label={LAYOUT_META[id].name}
            title={LAYOUT_META[id].tagline}
          >
            {/* 版式示意图：用色块表达结构，不需要真实渲染 */}
            <span className={e.layoutMini} data-layout={id} aria-hidden="true">
              <i className={e.layoutMiniName} />
              <i className={e.layoutMiniHead} />
              <i className={e.layoutMiniCols}><b /><b /></i>
              <i className={e.layoutMiniLine} />
              <i className={e.layoutMiniLine} />
            </span>
            <span className={e.layoutName}>{LAYOUT_META[id].name}</span>
            <span className={e.layoutTagline}>{LAYOUT_META[id].tagline}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
