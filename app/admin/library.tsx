'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import { withBase } from '@/lib/base-path';
import {
  filterAndSortLibrary, suggestCopyTitle, uniqueCopySlug, validateCopySlug,
  type LibraryCard, type LibrarySort,
} from '@/lib/resume/library';
import { NewResumeButton } from './new-button';
import s from './admin.module.css';

const SORTS: { key: LibrarySort; label: string }[] = [
  { key: 'updated', label: '最近更新' },
  { key: 'created', label: '最近创建' },
  { key: 'title', label: '标题 A→Z' },
];

/**
 * 后台简历档案区（客户端）：搜索 / 排序 / 卡片动作收敛（主按钮 + 「更多」菜单）
 * 数据由服务端页面按登录态取好并格式化时间（服务端 TZ），这里只做展示与交互。
 */
export function ResumeLibrary({ items }: { items: LibraryCard[] }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<LibrarySort>('updated');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  /** 卡片菜单位置：按钮下方空间不足时向上展开（移动端卡片在视口底部时尤其需要） */
  const [menuUpId, setMenuUpId] = useState<string | null>(null);
  const [duplicating, setDuplicating] = useState<LibraryCard | null>(null);
  const [renaming, setRenaming] = useState<LibraryCard | null>(null);
  const [deletedIds, setDeletedIds] = useState<Set<string>>(() => new Set());
  const [busyId, setBusyId] = useState<string | null>(null);

  const live = useMemo(() => items.filter((it) => !deletedIds.has(it.id)), [items, deletedIds]);
  const visible = useMemo(() => filterAndSortLibrary(live, { query, sort }), [live, query, sort]);
  const existingSlugs = useMemo(() => live.map((it) => it.slug), [live]);

  // 卡片「更多」菜单：点菜单外或按 Esc 关闭
  useEffect(() => {
    if (!openMenuId) return;
    function onDown(ev: MouseEvent) {
      if (!(ev.target as Element | null)?.closest('[data-card-menu-root]')) setOpenMenuId(null);
    }
    function onKey(ev: KeyboardEvent) {
      if (ev.key === 'Escape') setOpenMenuId(null);
    }
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [openMenuId]);

  const clearQuery = () => setQuery('');

  const handleDelete = async (card: LibraryCard) => {
    setOpenMenuId(null);
    if (!confirm(`删除「${card.title}」？删除后无法恢复。`)) return;
    setBusyId(card.id);
    try {
      const res = await fetch(withBase(`/api/resumes/${card.id}`), { method: 'DELETE' });
      if (!res.ok) throw new Error(`服务端返回 ${res.status}`);
      setDeletedIds((prev) => new Set(prev).add(card.id));
      toast(`已删除「${card.title}」`);
      // 重新拉一遍服务端列表（别人也可能在别的页面改过；只剩 0 份时会切回首启引导）
      router.refresh();
    } catch (e) {
      toast(`删除失败：${e instanceof Error ? e.message : '网络错误'}`);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <p className={s.srOnly}>
        共 {live.length} 份简历。{visible.length !== live.length ? `当前搜索显示 ${visible.length} 份。` : ''}
      </p>

      <section className={s.library} aria-labelledby="my-resumes-title">
        <div className={s.listHead}>
          <div className={s.listHeading}>
            <h1 className={s.listTitle} id="my-resumes-title">
              <b>我的简历</b>
              <span className={s.listTitleEn}>MY RESUMES</span>
            </h1>
            <span className={s.listCount}>
              <span className={s.countFiles}>{String(live.length).padStart(2, '0')} 份简历</span>
            </span>
          </div>

          <div className={s.toolbar} data-admin-toolbar>
            <div className={s.searchBox}>
              <Icon name="search" size={17} className={s.searchIcon} />
              <input
                type="search"
                className={s.searchInput}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索简历标题或 slug…"
                aria-label="搜索简历"
              />
              {query && (
                <button type="button" className={s.searchClear} onClick={() => setQuery('')} aria-label="清除搜索">
                  <Icon name="x" size={13} />
                </button>
              )}
            </div>
            <label className={s.sortBox}>
              <span className={s.sortLabel}>排序</span>
              <select className={s.sortSelect} value={sort} onChange={(e) => setSort(e.target.value as LibrarySort)} aria-label="排序方式">
                {SORTS.map((o) => (
                  <option key={o.key} value={o.key}>{o.label}</option>
                ))}
              </select>
            </label>
            <NewResumeButton iconOnly />
          </div>
        </div>

        {visible.length === 0 ? (
          <div className={s.filterEmpty} data-filter-empty>
            <span className={s.filterEmptyIcon} aria-hidden="true">
              <Icon name="search" size={20} />
            </span>
            <p>没有匹配的简历</p>
            <button type="button" className={s.filterEmptyBtn} onClick={clearQuery}>清除搜索</button>
          </div>
        ) : (
          <div className={s.grid}>
            {visible.map((card, i) => {
              const menuOpen = openMenuId === card.id;
              return (
                <article
                  key={card.id}
                  className={s.card}
                  data-menu-open={menuOpen ? 'true' : undefined}
                  data-resume-id={card.id}
                >
                  <div className={s.cardTop}>
                    <span className={s.sector}>S-{String(i + 1).padStart(2, '0')}</span>
                  </div>
                  <h3 className={s.cardTitle}>
                    {/* 整张卡片可点：链接用 ::after 铺满卡片，操作区浮在它上面 */}
                    <Link className={s.cardLink} href={`/edit/${card.id}`}>{card.title}</Link>
                  </h3>
                  <div className={s.cardMeta}>
                    <span className={s.slug}>/r/{card.slug}</span>
                    <span title={card.updatedFull}>更新于 {card.updatedLabel}</span>
                  </div>
                  <div className={s.cardActions}>
                    <Link className={`${s.link} ${s.cardPrimary}`} href={`/edit/${card.id}`}>
                      <Icon name="edit" size={14} />
                      继续编辑
                    </Link>
                    <div className={s.menuWrap} data-card-menu-root>
                      <button
                        type="button"
                        className={`${s.link} ${s.menuBtn}`}
                        aria-haspopup="menu"
                        aria-expanded={menuOpen}
                        aria-label={`${card.title} 的更多操作`}
                        onClick={(e) => {
                          if (menuOpen) {
                            setOpenMenuId(null);
                            return;
                          }
                          const rect = e.currentTarget.getBoundingClientRect();
                          const below = window.innerHeight - rect.bottom;
                          const above = rect.top;
                          setMenuUpId(below < 280 && above > below ? card.id : null);
                          setOpenMenuId(card.id);
                        }}
                      >
                        <Icon name="more" size={15} />
                        更多
                      </button>
                      {menuOpen && (
                        <div
                          className={s.cardMenu}
                          role="menu"
                          aria-label={`${card.title} 的更多操作`}
                          data-placement={menuUpId === card.id ? 'top' : undefined}
                        >
                          <a role="menuitem" className={s.menuItem} href={withBase(`/r/${card.slug}`)} target="_blank" rel="noopener noreferrer">
                            <Icon name="eye" size={15} />打开展示页
                          </a>
                          <button type="button" role="menuitem" className={s.menuItem} onClick={() => { setOpenMenuId(null); setRenaming(card); }}>
                            <Icon name="rename" size={15} />重命名…
                          </button>
                          <button type="button" role="menuitem" className={s.menuItem} onClick={() => { setOpenMenuId(null); setDuplicating(card); }}>
                            <Icon name="copy" size={15} />复制为新简历…
                          </button>
                          <div className={s.menuSep} role="separator" />
                          <button
                            type="button"
                            role="menuitem"
                            className={`${s.menuItem} ${s.menuItemDanger}`}
                            onClick={() => void handleDelete(card)}
                            disabled={busyId === card.id}
                          >
                            <Icon name="trash" size={15} />{busyId === card.id ? '删除中…' : '删除简历'}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {duplicating && (
        <DuplicateDialog source={duplicating} existingSlugs={existingSlugs} onClose={() => setDuplicating(null)} />
      )}
      {renaming && <RenameDialog card={renaming} onClose={() => setRenaming(null)} />}
    </>
  );
}

/* ---------- 复制为新简历对话框（文档 8.1） ---------- */

function DuplicateDialog({ source, existingSlugs, onClose }: { source: LibraryCard; existingSlugs: string[]; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(() => suggestCopyTitle(source.title));
  const [slug, setSlug] = useState(() => uniqueCopySlug(source.slug, existingSlugs));
  const [copyAppearance, setCopyAppearance] = useState(true);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // 打开时聚焦标题输入框
  useEffect(() => {
    titleRef.current?.focus();
    titleRef.current?.select();
  }, []);

  // Esc 关闭；Tab 在对话框内循环
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key === 'Tab' && dialogRef.current) {
        const focusables = [...dialogRef.current.querySelectorAll<HTMLElement>('input, button, select, textarea, a[href]')].filter((el) => !el.hasAttribute('disabled'));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const titleTrimmed = title.trim();
  const titleError = titleTrimmed.length === 0 ? '标题不能为空' : titleTrimmed.length > 60 ? '标题最多 60 个字符' : null;
  const slugError = validateCopySlug(slug, existingSlugs);
  const blocked = Boolean(titleError || slugError || submitting);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (blocked) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const res = await fetch(withBase(`/api/resumes/${source.id}/duplicate`), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: titleTrimmed, slug: slug.trim(), copyAppearance }),
      });
      const body = (await res.json().catch(() => null)) as { error?: string; resume?: { id: string } } | null;
      if (res.status === 409) {
        setServerError('该 slug 已被占用，换一个');
        setSubmitting(false);
        return;
      }
      if (!res.ok || !body?.resume) throw new Error(res.status === 400 ? '标题或 slug 不符合要求' : `复制失败（${res.status}）`);
      toast('已复制为新简历，开始编辑吧');
      router.push(`/edit/${body.resume.id}`);
    } catch (e) {
      setServerError(e instanceof Error ? e.message : '复制失败');
      setSubmitting(false);
    }
  };

  return (
    <div
      className={s.modalBackdrop}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className={s.modal} role="dialog" aria-modal="true" aria-labelledby="dup-dialog-title" ref={dialogRef} data-duplicate-dialog>
        <h2 id="dup-dialog-title" className={s.modalTitle}>复制为新简历</h2>
        <p className={s.modalSub}>
          原简历：<b>{source.title}</b>
          <br />
          复制当前保存的完整内容，生成一份独立的<strong>新简历</strong>。
        </p>
        <form className={s.modalForm} onSubmit={submit} noValidate>
          <label className={s.modalField}>
            <span className={s.modalLabel}>新标题</span>
            <input
              ref={titleRef}
              className={s.modalInput}
              value={title}
              maxLength={60}
              onChange={(e) => setTitle(e.target.value)}
              aria-invalid={titleError ? true : undefined}
              aria-label="新标题"
            />
            {titleError && <span className={s.modalFieldError}>{titleError}</span>}
          </label>
          <label className={s.modalField}>
          <span className={s.modalLabel}>新 slug（展示页地址）</span>
            <input
              className={s.modalInput}
              value={slug}
              maxLength={60}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => { setSlug(e.target.value); setServerError(null); }}
              aria-invalid={slugError ? true : undefined}
              aria-label="新 slug"
            />
            {slugError ? (
              <span className={s.modalFieldError}>{slugError}</span>
            ) : (
          <span className={s.modalFieldHelp}>展示页地址（需登录访问）：/r/{slug.trim()}</span>
            )}
          </label>
          <label className={s.modalCheck}>
            <input type="checkbox" checked={copyAppearance} onChange={(e) => setCopyAppearance(e.target.checked)} />
            <span>
              同时复制主题、版式与文字排版
              <small>不勾选则使用默认外观（暖白主题 + 校招蓝 + 标准字号与行距）</small>
            </span>
          </label>
          {(serverError || titleError || slugError) && (
            <p className={s.modalError} role="alert">
              {serverError ?? titleError ?? slugError}
            </p>
          )}
          <div className={s.modalActions}>
            <button type="button" className={s.modalCancel} onClick={onClose} disabled={submitting}>
              取消
            </button>
            <button type="submit" className={s.modalPrimary} disabled={blocked}>
              {submitting ? '复制中…' : '复制并编辑'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ---------- 重命名简历对话框 ---------- */

function RenameDialog({ card, onClose }: { card: LibraryCard; onClose: () => void }) {
  const router = useRouter();
  const [title, setTitle] = useState(card.title);
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  // 打开时聚焦标题输入框并全选，方便直接改写
  useEffect(() => {
    titleRef.current?.focus();
    titleRef.current?.select();
  }, []);

  // Esc 关闭；Tab 在对话框内循环
  useEffect(() => {
    function onKey(ev: KeyboardEvent) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key === 'Tab' && dialogRef.current) {
        const focusables = [...dialogRef.current.querySelectorAll<HTMLElement>('input, button, select, textarea, a[href]')].filter((el) => !el.hasAttribute('disabled'));
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const trimmed = title.trim();
  const titleError = trimmed.length === 0 ? '标题不能为空' : trimmed.length > 60 ? '标题最多 60 个字符' : null;
  const unchanged = trimmed === card.title;
  const blocked = Boolean(titleError || unchanged || submitting);

  const submit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (blocked) return;
    setSubmitting(true);
    setServerError(null);
    try {
      const res = await fetch(withBase(`/api/resumes/${card.id}`), {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title: trimmed }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        throw new Error(res.status === 401 ? '登录已过期，请重新登录' : body?.message ?? `重命名失败（${res.status}）`);
      }
      toast(`已重命名为「${trimmed}」`);
      onClose();
      // 重新拉服务端列表：卡片标题、更新时间和排序都跟着刷新
      router.refresh();
    } catch (e) {
      setServerError(e instanceof Error ? e.message : '重命名失败');
      setSubmitting(false);
    }
  };

  return (
    <div
      className={s.modalBackdrop}
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) onClose();
      }}
    >
      <div className={s.modal} role="dialog" aria-modal="true" aria-labelledby="rename-dialog-title" ref={dialogRef} data-rename-dialog>
        <h2 id="rename-dialog-title" className={s.modalTitle}>重命名简历</h2>
        <p className={s.modalSub}>
          只修改简历标题；内容、slug 与外观不变。
        </p>
        <form className={s.modalForm} onSubmit={submit} noValidate>
          <label className={s.modalField}>
            <span className={s.modalLabel}>新标题</span>
            <input
              ref={titleRef}
              className={s.modalInput}
              value={title}
              maxLength={60}
              onChange={(e) => {
                setTitle(e.target.value);
                setServerError(null);
              }}
              aria-invalid={titleError ? true : undefined}
              aria-label="新标题"
            />
            {titleError && <span className={s.modalFieldError}>{titleError}</span>}
          </label>
          {serverError && (
            <p className={s.modalError} role="alert">
              {serverError}
            </p>
          )}
          <div className={s.modalActions}>
            <button type="button" className={s.modalCancel} onClick={onClose} disabled={submitting}>
              取消
            </button>
            <button type="submit" className={s.modalPrimary} disabled={blocked}>
              {submitting ? '保存中…' : '保存'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
