'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import e from './editor.module.css';
import s from '@/components/ui/ui.module.css';
import { Icon, type IconName } from '@/components/ui/icon';
import { PaginatedSheet } from '@/components/resume/paginated-sheet';
import { ModuleEditor, ADDABLE_TYPES } from './module-editors';
import { useEditor, type Editor } from '@/lib/resume/editor';
import {
  MODULE_META,
  LAYOUT_IDS,
  LAYOUT_META,
  DEFAULT_TYPOGRAPHY,
  TYPOGRAPHY_LIMITS,
  type LayoutId,
  type Module,
  type ModuleType,
  type Resume,
  type ResumeTypography,
  type ThemeId,
} from '@/lib/resume/schema';
import { clampFontScale, clampLineHeight, isDefaultTypography, stepFontScale, stepLineHeight } from '@/lib/resume/typography';
import { moduleNavStatus } from '@/lib/resume/module-status';
import { THEMES } from '@/lib/resume/render';
import { toast } from '@/components/ui/form';
import { withBase } from '@/lib/base-path';
import { LogoutButton } from '@/components/auth/logout-button';
import { PdfDownloadLink } from '@/components/pdf-download';

const MODULE_ICON: Record<ModuleType, IconName> = {
  basics: 'user', about: 'quote', education: 'cap', experience: 'briefcase', projects: 'code',
  skills: 'zap', credentials: 'award', languages: 'globe', portfolio: 'image', custom: 'lines',
};
/** 桌面端左栏折叠偏好的 localStorage key（仅浏览器本地，不进数据库） */
const NAV_COLLAPSED_KEY = 'resumate.editor.nav-collapsed';
const NAV_COLLAPSED_EVENT = 'resumate:nav-collapsed';
/** localStorage 不可用时的内存兜底（仅本页会话） */
let navCollapsedMemory = false;

function readNavCollapsed(): boolean {
  try {
    return window.localStorage.getItem(NAV_COLLAPSED_KEY) === '1';
  } catch {
    return navCollapsedMemory;
  }
}

function writeNavCollapsed(next: boolean): void {
  navCollapsedMemory = next;
  try {
    window.localStorage.setItem(NAV_COLLAPSED_KEY, next ? '1' : '0');
  } catch {
    /* localStorage 不可用时退回内存兜底 */
  }
  window.dispatchEvent(new Event(NAV_COLLAPSED_EVENT));
}

function subscribeNavCollapsed(onChange: () => void): () => void {
  window.addEventListener('storage', onChange);
  window.addEventListener(NAV_COLLAPSED_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(NAV_COLLAPSED_EVENT, onChange);
  };
}

function getServerNavCollapsed(): boolean {
  return false;
}

interface EditorPageProps {
  initialResume: Resume;
}

export function EditorPage({ initialResume }: EditorPageProps) {
  const editor = useEditor(initialResume);
  const { state } = editor;
  const [activeId, setActiveId] = useState<string | null>(state.content.modules[0]?.id ?? null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  /** 桌面端左栏是否收起（移动端仍用 ☰ 抽屉；偏好存 localStorage，由 useSyncExternalStore 同步） */
  const navCollapsed = useSyncExternalStore(subscribeNavCollapsed, readNavCollapsed, getServerNavCollapsed);
  /** 窄屏下左栏 / 右栏变成浮层，由顶栏按钮唤出 */
  const [panel, setPanel] = useState<'nav' | 'preview' | null>(null);
  /** 顶栏「更多」菜单是否展开 */
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  /** 顶栏「外观」下拉框是否展开 */
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const appearanceRef = useRef<HTMLDivElement>(null);
  /** 窄屏顶栏放不下内联文字样式：≤760 时改为收进外观下拉框 */
  const [mobileTopbar, setMobileTopbar] = useState(false);
  const [deleting, setDeleting] = useState(false);
  /** 删除后整页跳转时，别被 beforeunload 的「未保存」提示拦一道（内容已经删掉了） */
  const skipUnloadGuard = useRef(false);
  const mainRef = useRef<HTMLDivElement>(null);
  const appRef = useRef<HTMLDivElement>(null);
  const basicsModule = state.content.modules.find((m) => m.type === 'basics');
  const basicsName = (basicsModule?.items as { name?: string } | undefined)?.name ?? '';

  const goTo = (id: string) => {
    setActiveId(id);
    setPanel(null);
    document.getElementById(`m-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // 打开编辑页的入场动效（纯 CSS，见 editor.module.css）只在首次挂载播放：
  // 根节点带着 data-enter 渲染，动画放完后直接摘掉属性，之后新增 / 删除 / 重排模块或切布局都不会重播。
  // 只改 DOM 属性、不 setState，不触发重渲染。
  useEffect(() => {
    const timer = window.setTimeout(() => appRef.current?.removeAttribute('data-enter'), 700);
    return () => window.clearTimeout(timer);
  }, []);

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

  // 「外观」下拉框：点外面或按 Esc 关闭
  useEffect(() => {
    if (!appearanceOpen) return;
    function onDown(ev: MouseEvent) {
      if (appearanceRef.current && !appearanceRef.current.contains(ev.target as Node)) setAppearanceOpen(false);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key === 'Escape') setAppearanceOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [appearanceOpen]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const sync = () => setMobileTopbar(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // 窄屏抽屉 / 预览浮层：Esc 关闭（点遮罩由 .scrim 的 onClick 负责）
  useEffect(() => {
    if (!panel) return;
    function onKey(ev: KeyboardEvent) {
      if (ev.key === 'Escape') setPanel(null);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [panel]);

  const toggleNav = () => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setPanel((p) => (p === 'nav' ? null : 'nav'));
      return;
    }
    writeNavCollapsed(!readNavCollapsed());
  };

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
    if (!confirm(`删除模块「${m.title}」及其所有内容？`)) return;
    editor.dispatch({ type: 'REMOVE_MODULE', id });
    // 用删除后的剩余模块算新的激活项，不能用还没更新的 state
    const rest = state.content.modules.filter((x) => x.id !== id);
    if (activeId === id) setActiveId(rest[0]?.id ?? null);
  };

  const viewUrl = withBase(`/r/${state.slug}`);
  const viewHref = viewUrl;

  const handleDelete = async () => {
    if (!confirm(`删除「${state.title}」？删除后无法恢复。`)) return;
    setDeleting(true);
    try {
      const res = await fetch(withBase(`/api/resumes/${state.id}`), { method: 'DELETE' });
      if (!res.ok) throw new Error(`服务端返回 ${res.status}`);
      skipUnloadGuard.current = true;
      // 必须整页跳转：客户端路由缓存里还留着这份简历的页面，整页刷新才会清掉
      window.location.assign(withBase('/admin'));
    } catch (err) {
      setDeleting(false);
      toast(`删除失败：${err instanceof Error ? err.message : '网络错误'}`);
    }
  };

  /* ---------- 统一状态区（文档 6.1）：顶栏只保留一个状态位 ---------- */

  type StatusPhase = 'saving' | 'saved' | 'save-error' | 'idle';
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
  } else if (editor.saveStatus === 'saving' || state.dirty) {
    // 防抖窗口内（已输入、尚未发出保存请求）也应显示「保存中」，不能显示上一轮的「已保存」
    phase = 'saving';
    statusText = '保存中';
    statusShort = '保存中';
  } else {
    phase = editor.saveStatus === 'saved' ? 'saved' : 'idle';
    statusText = '已保存';
    statusShort = '已保存';
  }
  const statusBody = (
    <>
      <span className={e.statusFull}>{statusText}</span>
      <span className={e.statusShort}>{statusShort}</span>
    </>
  );
  // data-status 保留旧取值域（idle / saving / saved / error）：冒烟脚本靠它判断「自动保存到达已保存」
  const dataStatus = phase === 'save-error' ? 'error' : phase === 'saving' ? 'saving' : phase === 'saved' ? 'saved' : 'idle';
  /** 桌面端左栏收起（移动端不看这个状态，仍用 ☰ 抽屉） */
  const desktopNavCollapsed = navCollapsed && !mobileTopbar;
  const navToggleLabel = mobileTopbar ? '模块导航' : navCollapsed ? '展开模块导航' : '收起模块导航';

  return (
    <div className={e.app} ref={appRef} data-enter="">
      <header className={e.topbar}>
        <div className={e.topbarLeft}>
          <Link href="/admin" className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.backLink}`} aria-label="返回后台" title="返回后台">
            <Icon name="arrowLeft" size={16} />
          </Link>
          <button
            type="button"
            className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.mToggleNav}`}
            onClick={toggleNav}
            aria-label={navToggleLabel}
            title={navToggleLabel}
            aria-controls="editor-nav"
            aria-expanded={mobileTopbar ? panel === 'nav' : !navCollapsed}
          >
            <Icon name="lines" />
          </button>
          {/* 移动端顶栏中间：当前模块（桌面端显示简历标题输入框） */}
          <span className={e.mobileCurrent} data-mobile-current>{state.content.modules.find((m) => m.id === activeId)?.title ?? '编辑内容'}</span>
          <input
            className={e.titleInput}
            value={state.title}
            maxLength={60}
            onChange={(ev) => editor.dispatch({ type: 'SET_TITLE', title: ev.target.value })}
            aria-label="简历标题"
          />
        </div>
        <div className={e.topbarCenter}>
          {!mobileTopbar && (
            <TypographyToolbar
              value={state.typography}
              onChange={(typography) => editor.dispatch({ type: 'SET_TYPOGRAPHY', typography })}
            />
          )}
        </div>
        <div className={e.topbarRight}>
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
          <span className={e.topbarRightRule} aria-hidden="true" />
          <div className={e.topbarActions}>
            <button
              type="button"
              className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.mTogglePreview}`}
              onClick={() => setPanel((p) => (p === 'preview' ? null : 'preview'))}
              aria-label="A4 预览"
              title="A4 预览"
              aria-expanded={panel === 'preview'}
            >
              <Icon name="file" />
            </button>
            {/* 外观：纸面版式 + 展示页主题（四套版式通用）；窄屏下文字排版也收在这里 */}
            <div className={e.appearanceWrap} ref={appearanceRef}>
              <button
                type="button"
                className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.appearanceBtn}`}
                data-appearance-trigger
                aria-haspopup="dialog"
                aria-expanded={appearanceOpen}
                aria-controls="appearance-panel"
                aria-label="外观"
                title="外观（纸面版式与展示页主题）"
                onClick={() => {
                  setAppearanceOpen((open) => {
                    const next = !open;
                    if (next) {
                      setPanel(null);
                      setMoreOpen(false);
                    }
                    return next;
                  });
                }}
              >
                <Icon name="palette" />
              </button>
              {appearanceOpen && (
                <div id="appearance-panel" className={e.appearancePanel} data-appearance-panel role="dialog" aria-label="外观设置">
                  <div className={e.appearancePopHead}>
                    <span className={e.appearancePopTitle}>外观设置</span>
                    <button type="button" className={e.appearanceClose} onClick={() => setAppearanceOpen(false)} aria-label="关闭外观设置">
                      <Icon name="x" size={14} />
                    </button>
                  </div>
                  <div className={e.appearancePopBody}>
                    <LayoutPicker value={state.layout} onChange={(layout) => editor.dispatch({ type: 'SET_LAYOUT', layout })} />
                    {mobileTopbar && (
                      <TypographyPicker value={state.typography} onChange={(typography) => editor.dispatch({ type: 'SET_TYPOGRAPHY', typography })} />
                    )}
                    <ThemePicker value={state.theme} onChange={(theme) => editor.dispatch({ type: 'SET_THEME', theme })} sampleName={basicsName} />
                  </div>
                </div>
              )}
            </div>
            {/* 预览：打开展示页（只读查看当前已保存的简历，需要管理会话） */}
            <a
              href={viewHref}
              target="_blank"
              rel="noopener noreferrer"
              className={`${s.btn} ${s.btnPrimary} ${s.btnIcon} ${e.previewBtn}`}
              title="打开展示页（只读查看已保存的内容）"
              aria-label="预览"
            >
              <Icon name="eye" />
            </a>
            <div className={`${e.moreWrap} ${e.topbarMore}`} ref={moreRef}>
              <button
                type="button"
                className={`${s.btn} ${s.btnGhost} ${s.btnIcon}`}
                aria-haspopup="menu"
                aria-expanded={moreOpen}
                aria-label="更多操作"
                title="更多操作"
                onClick={() => setMoreOpen((v) => !v)}
              >
                <Icon name="more" />
              </button>
              {moreOpen && (
                <div className={e.moreMenu} role="menu" aria-label="更多操作">
                  <PdfDownloadLink href={`${viewUrl}/resume.pdf`} className={s.menuItem} role="menuitem" ariaLabel="下载 PDF" onStart={() => setMoreOpen(false)}>
                    <Icon name="download" size={14} />
                    下载 PDF
                  </PdfDownloadLink>
                  <div className={s.menuSep} role="separator" />
                  <LogoutButton menuItem />
                  <button type="button" role="menuitem" className={`${s.menuItem} ${s.menuItemDanger}`} onClick={() => { setMoreOpen(false); void handleDelete(); }} disabled={deleting}>
                    <Icon name="trash" size={14} />
                    {deleting ? '删除中…' : '删除简历'}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* 窄屏（≤1200）抽屉 / 预览浮层的遮罩：只在打开时渲染，点外部关闭 */}
      {panel && <div className={e.scrim} aria-hidden="true" onClick={() => setPanel(null)} />}

      <div className={`${e.layout} ${desktopNavCollapsed ? e.layoutNavCollapsed : ''}`}>
        {/* 左栏：模块导航（移动端为抽屉；桌面端可用顶栏按钮收起 / 展开） */}
        <aside id="editor-nav" className={`${e.nav} ${panel === 'nav' ? e.navOpen : ''} ${desktopNavCollapsed ? e.navRailMode : ''}`} aria-label="侧栏">
          {desktopNavCollapsed ? (
            <NavRail modules={state.content.modules} activeId={activeId} onSelect={goTo} />
          ) : (
            <div className={e.navPanel}>
              <div className={e.navHead}>
                <span>简历模块</span>
                <span className={e.navHeadRight}>
                  <span className={e.navHeadCount}>{editor.stats.visible}/{editor.stats.modules} 显示</span>
                  <button type="button" className={e.panelClose} onClick={() => setPanel(null)} aria-label="收起侧栏"><Icon name="x" size={14} /></button>
                </span>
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
          )}
          {/* 移动端（≤760）工具区：桌面顶栏的返回后台 / 标题 / A4 预览 / 更多操作都收进抽屉底部，
              顶栏只保留 ☰ | 当前模块 | 保存状态 | 预览（文档 9.2 / 原则 5） */}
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
              <button type="button" className={e.navMobileBtn} onClick={() => setPanel('preview')} data-mobile-a4>
                <Icon name="file" size={15} />
                A4 预览
              </button>
            </div>
            <div className={e.navMobileMenu} role="menu" aria-label="更多操作">
              <PdfDownloadLink href={`${viewUrl}/resume.pdf`} className={e.navMobileItem} role="menuitem" ariaLabel="下载 PDF" onStart={() => setPanel(null)}>
                <Icon name="download" size={14} />
                下载 PDF
              </PdfDownloadLink>
              <LogoutButton menuItem className={e.navMobileItem} />
              <button type="button" role="menuitem" className={`${e.navMobileItem} ${e.navMobileDanger}`} onClick={() => { setPanel(null); void handleDelete(); }} disabled={deleting}>
                <Icon name="trash" size={14} />
                {deleting ? '删除中…' : '删除简历'}
              </button>
            </div>
          </div>
        </aside>

        {/* 中栏 */}
        <main className={e.main} ref={mainRef}>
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
              onRemove={() => removeModule(m.id)}
            />
          ))}
        </main>

        {/* 右栏 */}
        <aside className={`${e.preview} ${panel === 'preview' ? e.previewOpen : ''}`} aria-label="实时预览">
          <div className={e.previewHead}>
            <span data-preview-title>A4 预览 · {LAYOUT_META[state.layout].name} · {pageCount} 页</span>
            <div className={e.previewHeadRight}>
              <button type="button" className={e.zoomBtn} onClick={() => setZoom((z) => Math.max(0.7, +(z - 0.1).toFixed(2)))} aria-label="缩小">−</button>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, minWidth: 36, textAlign: 'center' }}>{Math.round(zoom * 100)}%</span>
              <button type="button" className={e.zoomBtn} onClick={() => setZoom((z) => Math.min(1.4, +(z + 0.1).toFixed(2)))} aria-label="放大">+</button>
              <button type="button" className={e.panelClose} onClick={() => setPanel(null)} aria-label="收起预览"><Icon name="x" size={14} /></button>
            </div>
          </div>
          <div className={e.previewScroll}>
            {/* zoom 会真实改变布局尺寸（不像 transform 缩放留空白 / 溢出） */}
            <div className={e.previewInner} style={{ zoom }}>
            <PaginatedSheet
              content={state.content}
              layout={state.layout}
              typography={state.typography}
              focusModuleId={activeId}
              onPageCountChange={setPageCount}
            />
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ---------- 收起后的图标导航栏 ---------- */

function NavRail({ modules, activeId, onSelect }: { modules: Module[]; activeId: string | null; onSelect: (id: string) => void }) {
  return (
    <nav className={e.navRail} aria-label="模块导航（图标）">
      <div className={e.navRailList}>
        {modules.map((m) => {
          const status = moduleNavStatus(m);
          const isActive = m.id === activeId;
          return (
            <button
              key={m.id}
              type="button"
              className={`${e.navRailItem} ${isActive ? e.navRailItemActive : ''} ${!m.visible ? e.navRailHidden : ''}`}
              data-module={m.id}
              data-nav-status={status.tone}
              aria-current={isActive ? 'true' : undefined}
              aria-label={`${m.title}，${status.text}`}
              title={`${m.title} · ${status.text}`}
              onClick={() => onSelect(m.id)}
            >
              <Icon name={MODULE_ICON[m.type]} size={18} />
              {status.tone === 'warn' && <i className={e.navRailDot} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </nav>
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

function ModuleSection({ module, active, editor, onRemove }: { module: Module; active: boolean; editor: Editor; onRemove: () => void }) {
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
      {module.type === 'basics' && <p className={e.moduleDesc}>招聘方看到的第一眼。头像建议用正装或干净背景的方照，一句话简介控制在 80 字以内。</p>}
      <ModuleEditor module={module} editor={editor} />
    </section>
  );
}

/* ---------- 顶栏内联文字样式：字号 / 行距 / 加粗 / 恢复默认 ---------- */

function TypographyToolbar({ value, onChange }: { value: ResumeTypography; onChange: (t: ResumeTypography) => void }) {
  const set = (patch: Partial<ResumeTypography>) => onChange({ ...value, ...patch });
  const pct = Math.round(value.fontScale * 100);
  const isDefault = isDefaultTypography(value);
  return (
    <div className={e.topbarTypo} data-typography-picker role="group" aria-label="文字样式">
      <div className={e.topbarTypoField}>
        <span className={e.topbarTypoName} aria-hidden="true">字号</span>
        <button
          type="button"
          className={e.topbarStep}
          onClick={() => set({ fontScale: stepFontScale(value.fontScale, -1) })}
          disabled={value.fontScale <= TYPOGRAPHY_LIMITS.fontScale.min}
          aria-label="减小字体大小"
          title="减小字体大小"
        >
          A−
        </button>
        <input
          data-typo-font-scale
          className={e.topbarRange}
          type="range"
          min={TYPOGRAPHY_LIMITS.fontScale.min}
          max={TYPOGRAPHY_LIMITS.fontScale.max}
          step={TYPOGRAPHY_LIMITS.fontScale.step}
          value={value.fontScale}
          onChange={(ev) => set({ fontScale: clampFontScale(Number(ev.target.value)) })}
          aria-label="字体大小"
          aria-valuetext={`${pct}%`}
        />
        <button
          type="button"
          className={e.topbarStep}
          onClick={() => set({ fontScale: stepFontScale(value.fontScale, 1) })}
          disabled={value.fontScale >= TYPOGRAPHY_LIMITS.fontScale.max}
          aria-label="增大字体大小"
          title="增大字体大小"
        >
          A+
        </button>
        <span className={e.topbarValue} aria-hidden="true">{pct}%</span>
      </div>
      <span className={e.topbarRule} aria-hidden="true" />
      <div className={e.topbarTypoField}>
        <span className={e.topbarTypoName} aria-hidden="true">行距</span>
        <button
          type="button"
          className={e.topbarStep}
          onClick={() => set({ lineHeight: stepLineHeight(value.lineHeight, -1) })}
          disabled={value.lineHeight <= TYPOGRAPHY_LIMITS.lineHeight.min}
          aria-label="减小行间距"
          title="减小行间距"
        >
          −
        </button>
        <input
          data-typo-line-height
          className={e.topbarRange}
          type="range"
          min={TYPOGRAPHY_LIMITS.lineHeight.min}
          max={TYPOGRAPHY_LIMITS.lineHeight.max}
          step={TYPOGRAPHY_LIMITS.lineHeight.step}
          value={value.lineHeight}
          onChange={(ev) => set({ lineHeight: clampLineHeight(Number(ev.target.value)) })}
          aria-label="行间距"
          aria-valuetext={`${value.lineHeight.toFixed(2)} 倍`}
        />
        <button
          type="button"
          className={e.topbarStep}
          onClick={() => set({ lineHeight: stepLineHeight(value.lineHeight, 1) })}
          disabled={value.lineHeight >= TYPOGRAPHY_LIMITS.lineHeight.max}
          aria-label="增大行间距"
          title="增大行间距"
        >
          +
        </button>
        <span className={e.topbarValue} aria-hidden="true">{value.lineHeight.toFixed(2)}×</span>
      </div>
      <span className={e.topbarRule} aria-hidden="true" />
      <button
        type="button"
        className={`${e.topbarBoldBtn} ${value.bodyBold ? e.topbarBoldOn : ''}`}
        aria-pressed={value.bodyBold}
        aria-label="正文加粗"
        title="正文加粗"
        onClick={() => set({ bodyBold: !value.bodyBold })}
        data-typo-body-bold
      >
        <span className={e.topbarBoldGlyph} aria-hidden="true">B</span>
        <span className={e.topbarBoldText}>加粗</span>
      </button>
      <button
        type="button"
        className={e.topbarReset}
        onClick={() => onChange({ ...DEFAULT_TYPOGRAPHY })}
        disabled={isDefault}
        data-typo-reset
        aria-label="恢复默认文字排版"
        title="恢复默认文字排版"
      >
        <Icon name="undo" size={13} />
        <span className={e.topbarResetText}>恢复默认</span>
      </button>
    </div>
  );
}

/* ---------- 主题选择 ---------- */

function ThemePicker({ value, onChange, sampleName }: { value: ThemeId; onChange: (t: ThemeId) => void; sampleName: string }) {
  return (
    <div className={e.themePicker} data-theme-picker>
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
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- 纸面版式选择 ---------- */

function LayoutPicker({ value, onChange }: { value: LayoutId; onChange: (l: LayoutId) => void }) {
  return (
    <div className={e.layoutPicker}>
      <div style={{ fontSize: 11, textTransform: 'uppercase', letterSpacing: '0.1em', color: 'var(--fg-3)', marginBottom: 10 }}>纸面版式</div>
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
          </button>
        ))}
      </div>
    </div>
  );
}

/* ---------- 文字排版：字体大小 / 行间距 / 正文加粗 ---------- */

function TypographyPicker({ value, onChange }: { value: ResumeTypography; onChange: (t: ResumeTypography) => void }) {
  const set = (patch: Partial<ResumeTypography>) => onChange({ ...value, ...patch });
  const pct = Math.round(value.fontScale * 100);
  const isDefault = isDefaultTypography(value);
  return (
    <div className={e.typoPanel} data-typography-picker>
      <div className={e.typoHead}>
        <span className={e.typoTitle}>文字排版</span>
        <button
          type="button"
          className={e.typoReset}
          onClick={() => onChange({ ...DEFAULT_TYPOGRAPHY })}
          disabled={isDefault}
          data-typo-reset
        >
          恢复默认
        </button>
      </div>

      <div className={e.typoGrid}>
        <div className={e.typoField}>
          <label className={e.typoName} htmlFor="typo-font-scale">字体大小</label>
          <output className={e.typoValue} htmlFor="typo-font-scale">{pct}%</output>
          <div className={e.typoControl}>
            <button
              type="button"
              className={e.typoStep}
              onClick={() => set({ fontScale: stepFontScale(value.fontScale, -1) })}
              disabled={value.fontScale <= TYPOGRAPHY_LIMITS.fontScale.min}
              aria-label="减小字体大小"
            >
              A−
            </button>
            <input
              id="typo-font-scale"
              data-typo-font-scale
              className={e.typoRange}
              type="range"
              min={TYPOGRAPHY_LIMITS.fontScale.min}
              max={TYPOGRAPHY_LIMITS.fontScale.max}
              step={TYPOGRAPHY_LIMITS.fontScale.step}
              value={value.fontScale}
              onChange={(ev) => set({ fontScale: clampFontScale(Number(ev.target.value)) })}
              aria-label="字体大小"
              aria-valuetext={`${pct}%`}
            />
            <button
              type="button"
              className={e.typoStep}
              onClick={() => set({ fontScale: stepFontScale(value.fontScale, 1) })}
              disabled={value.fontScale >= TYPOGRAPHY_LIMITS.fontScale.max}
              aria-label="增大字体大小"
            >
              A+
            </button>
          </div>
        </div>

        <div className={e.typoField}>
          <label className={e.typoName} htmlFor="typo-line-height">行间距</label>
          <output className={e.typoValue} htmlFor="typo-line-height">{value.lineHeight.toFixed(2)}×</output>
          <div className={e.typoControl}>
            <button
              type="button"
              className={e.typoStep}
              onClick={() => set({ lineHeight: stepLineHeight(value.lineHeight, -1) })}
              disabled={value.lineHeight <= TYPOGRAPHY_LIMITS.lineHeight.min}
              aria-label="减小行间距"
            >
              −
            </button>
            <input
              id="typo-line-height"
              data-typo-line-height
              className={e.typoRange}
              type="range"
              min={TYPOGRAPHY_LIMITS.lineHeight.min}
              max={TYPOGRAPHY_LIMITS.lineHeight.max}
              step={TYPOGRAPHY_LIMITS.lineHeight.step}
              value={value.lineHeight}
              onChange={(ev) => set({ lineHeight: clampLineHeight(Number(ev.target.value)) })}
              aria-label="行间距"
              aria-valuetext={`${value.lineHeight.toFixed(2)} 倍`}
            />
            <button
              type="button"
              className={e.typoStep}
              onClick={() => set({ lineHeight: stepLineHeight(value.lineHeight, 1) })}
              disabled={value.lineHeight >= TYPOGRAPHY_LIMITS.lineHeight.max}
              aria-label="增大行间距"
            >
              +
            </button>
          </div>
        </div>

        <div className={e.typoField}>
          <span className={e.typoName} id="typo-body-bold-label">加粗</span>
          <span className={e.typoValue}>{value.bodyBold ? '已开启' : '关闭'}</span>
          <div className={e.typoControl}>
            <button
              type="button"
              className={`${e.typoBoldToggle} ${value.bodyBold ? e.typoBoldOn : ''}`}
              aria-pressed={value.bodyBold}
              aria-labelledby="typo-body-bold-label"
              onClick={() => set({ bodyBold: !value.bodyBold })}
              data-typo-body-bold
            >
              <span className={e.typoBoldGlyph} aria-hidden="true">B</span>
              {value.bodyBold ? '正文已加粗' : '加粗正文'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
