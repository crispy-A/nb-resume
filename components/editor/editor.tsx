'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import e from './editor.module.css';
import s from '@/components/ui/ui.module.css';
import { Icon, type IconName } from '@/components/ui/icon';
import { Sheet } from '@/components/resume/sheet';
import { ModuleEditor, ADDABLE_TYPES } from './module-editors';
import { useEditor, type Editor } from '@/lib/resume/editor';
import { MODULE_META, LAYOUT_IDS, LAYOUT_META, type LayoutId, type Module, type ModuleType, type Resume, type ResumeContent, type ThemeId } from '@/lib/resume/schema';
import { THEMES } from '@/lib/resume/render';
import { toast } from '@/components/ui/form';
import { LogoutButton } from '@/components/auth/logout-button';

const MODULE_ICON: Record<ModuleType, IconName> = {
  basics: 'user', about: 'quote', education: 'cap', experience: 'briefcase', projects: 'code',
  skills: 'zap', credentials: 'award', languages: 'globe', portfolio: 'image', custom: 'lines',
};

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
  /** 窄屏下左栏 / 右栏变成浮层，由顶栏按钮唤出 */
  const [panel, setPanel] = useState<'nav' | 'preview' | null>(null);
  const mainRef = useRef<HTMLDivElement>(null);
  const basicsName = (state.content.modules.find((m) => m.type === 'basics')?.items as { name?: string } | undefined)?.name ?? '';

  const goTo = (id: string) => {
    setActiveId(id);
    setPanel(null);
    document.getElementById(`m-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
      if (state.dirty) {
        ev.preventDefault();
        ev.returnValue = '';
      }
    }
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [state.dirty]);

  // 发布成功 / 失败给一条 toast。打开页面时 publishedAt 可能已有值，第一次 effect 跳过
  const lastPublishedAt = useRef(editor.state.publishedAt);
  useEffect(() => {
    if (editor.state.publishedAt !== lastPublishedAt.current) {
      lastPublishedAt.current = editor.state.publishedAt;
      toast('已发布，展示页已更新');
    }
  }, [editor.state.publishedAt]);
  useEffect(() => {
    if (editor.publishError) toast(editor.publishError);
  }, [editor.publishError]);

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

  return (
    <div className={e.app}>
      <header className={e.topbar}>
        <div className={e.topbarLeft}>
          <Link href="/admin" className={e.logo} title="返回后台">Resu<em>mate</em></Link>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.mToggleNav}`} onClick={() => setPanel((p) => (p === 'nav' ? null : 'nav'))} aria-label="模块导航" aria-expanded={panel === 'nav'}>
            <Icon name="lines" />
          </button>
          <span className={e.crumb}>{viewUrl}</span>
          <input
            className={e.titleInput}
            value={state.title}
            maxLength={60}
            onChange={(ev) => editor.dispatch({ type: 'SET_TITLE', title: ev.target.value })}
            aria-label="简历标题"
          />
        </div>
        <div className={e.topbarRight}>
          {editor.stats.incomplete > 0 && (
            <span className={`${s.badge} ${s.badgeWarn} ${e.incompleteBadge}`} title="必填项为空的条目不会出现在预览和展示页">
              {editor.stats.incomplete} 处未完善
            </span>
          )}
          <span className={e.saveStatus} data-status={editor.saveStatus} aria-live="polite" title={editor.saveError ?? undefined}>
            <i className={e.saveDot} />
            {editor.saveStatus === 'idle' && '就绪'}
            {editor.saveStatus === 'saving' && '保存中'}
            {editor.saveStatus === 'saved' && '已保存'}
            {editor.saveStatus === 'error' && (editor.saveError ? `保存失败：${editor.saveError}` : '保存失败')}
          </span>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon}`} onClick={editor.undo} disabled={!editor.canUndo} aria-label="撤销" title="撤销 (Ctrl+Z)"><Icon name="undo" /></button>
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon}`} onClick={editor.redo} disabled={!editor.canRedo} aria-label="重做" title="重做 (Ctrl+Shift+Z)"><Icon name="redo" /></button>
          <span className={s.dividerV} />
          <button type="button" className={`${s.btn} ${s.btnGhost} ${s.btnIcon} ${e.mTogglePreview}`} onClick={() => setPanel((p) => (p === 'preview' ? null : 'preview'))} aria-label="A4 预览" aria-expanded={panel === 'preview'}>
            <Icon name="file" />
          </button>
          {/* 导出走浏览器直接下载（同源带 cookie），不经过编辑器状态 */}
          <a
            href={`/api/resumes/${state.id}/export`}
            download={`${state.slug}.resumate.json`}
            className={`${s.btn} ${s.btnGhost} ${s.btnIcon}`}
            title="导出 JSON（备份或迁移到另一个实例）"
            aria-label="导出 JSON"
          >
            <Icon name="download" />
          </a>
          {publishedOnce && (
            <a
              href={`/r/${state.slug}/resume.pdf`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${s.btn} ${s.btnGhost} ${s.btnIcon}`}
              title="下载已发布的 PDF"
              aria-label="下载 PDF"
            >
              <Icon name="file" />
            </a>
          )}
          {authRequired && <LogoutButton />}
          {/* 发布只针对内容；标题与主题的改动即时生效，不需要发布 */}
          {editor.publishError && (
            <span className={e.saveStatus} data-status="error" title={editor.publishError}>发布失败：{editor.publishError}</span>
          )}
          <button
            type="button"
            className={`${s.btn} ${editor.hasUnpublishedChanges ? s.btnPrimary : s.btnGhost}`}
            onClick={editor.publish}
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
            <span className={s.btnLabel}>
              {editor.publishing ? '发布中…' : editor.hasUnpublishedChanges ? (publishedOnce ? '发布修改' : '发布') : '已发布'}
            </span>
          </button>
          <a href={viewHref} target="_blank" rel="noopener noreferrer" className={s.btn}>
            <Icon name="eye" />
            <span className={s.btnLabel}>{editor.hasUnpublishedChanges ? '预览草稿' : '查看展示页'}</span>
          </a>
          <a href={printHref} target="_blank" rel="noopener noreferrer" className={`${s.btn} ${s.btnGhost}`}>
            <Icon name="print" />
            <span className={s.btnLabel}>打印 / PDF</span>
          </a>
        </div>
      </header>

      <div className={e.layout}>
        {/* 左栏 */}
        <aside className={`${e.nav} ${panel === 'nav' ? e.navOpen : ''}`} aria-label="模块导航">
          <div className={e.navHead}>
            <span>简历模块</span>
            <span style={{ textTransform: 'none', letterSpacing: 0 }}>{editor.stats.visible}/{editor.stats.modules} 显示</span>
            <button type="button" className={e.panelClose} onClick={() => setPanel(null)} aria-label="收起模块导航"><Icon name="x" size={14} /></button>
          </div>
          <NavList modules={state.content.modules} activeId={activeId} onSelect={goTo} onToggle={(id) => editor.dispatch({ type: 'TOGGLE_VISIBLE', id })} onMove={(id, to) => editor.dispatch({ type: 'MOVE_MODULE', id, toIndex: to })} />
          <div className={e.navFoot}>
            <button type="button" className={`${s.btn} ${s.btnSm}`} style={{ width: '100%', justifyContent: 'center' }} onClick={() => setShowAddMenu((v) => !v)}>
              <Icon name="plus" size={14} />
              添加模块
            </button>
            {showAddMenu && <AddMenu onPick={addModule} onClose={() => setShowAddMenu(false)} existing={state.content.modules.map((m) => m.type)} />}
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
          <div style={{ padding: '24px 32px 40px', display: 'flex', flexDirection: 'column', gap: 28 }}>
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
          <div className={e.previewScroll}>
            {/* zoom 会真实改变布局尺寸（不像 transform 缩放留空白 / 溢出） */}
            <div className={e.previewInner} style={{ zoom }}>
              <Sheet content={state.content} layout={state.layout} focusModuleId={activeId} />
            </div>
          </div>
        </aside>
      </div>
    </div>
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
        const cls = [e.navItem, isActive && e.navItemActive, !m.visible && e.navItemHidden, dragging === m.id && e.navItemDragging, dropTarget?.id === m.id && (dropTarget.where === 'before' ? e.navItemDropBefore : e.navItemDropAfter)].filter(Boolean).join(' ');
        return (
          <div
            key={m.id}
            className={cls}
            draggable
            data-module={m.id}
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
              <small>{summarize(m)}</small>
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

function summarize(m: Module): string {
  if (m.type === 'skills') return `${m.items.groups.length} 组 · ${m.items.groups.reduce((n, g) => n + g.skills.length, 0)} 项`;
  if (Array.isArray(m.items)) return m.items.length === 0 ? '空' : `${m.items.length} 条`;
  return MODULE_META[m.type].group;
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
      {module.type === 'experience' && <p className={e.moduleDesc}>一段实习可以包含多个项目，每个项目写 2 到 4 个要点，以动词开头，尽量带数字。下面的检测会实时提示。</p>}
      {module.type === 'projects' && <p className={e.moduleDesc}>大项目可以拆成多个子模块，每个模块各自的要点单独维护；小项目留空子模块，直接写要点即可。</p>}
      {module.type === 'basics' && <p className={e.moduleDesc}>招聘方看到的第一眼。头像建议用正装或干净背景的方照，一句话简介控制在 80 字以内。</p>}
      <ModuleEditor module={module} editor={editor} />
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
