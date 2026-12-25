'use client';
/* eslint-disable @next/next/no-img-element -- 校徽预览可以是本地上传地址 / 数据库校徽库接口，不走 next/image 优化管线 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import { withBase } from '@/lib/base-path';
import { resolveSchoolLogo } from '@/lib/resume/school-logo';
import f from './fields.module.css';
import d from './school-logo-dialog.module.css';

interface SchoolLogoOption {
  id: string;
  name: string;
  width: number;
  height: number;
  url: string;
}

type Selection =
  | { kind: 'preset'; id: string; name: string; previewUrl: string; value: string }
  | { kind: 'local'; previewUrl: string; file: File; name: string };

const MAX_LOCAL_LOGO_BYTES = 1024 * 1024;
const ACCEPTED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

/**
 * 校徽字段（教育经历条目内）
 * 只保留两件事：当前校徽预览 + 打开「添加校徽」弹窗（校徽库搜索 / 本地上传）；不再提供 URL 输入。
 */
export function SchoolLogoField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const closeDialog = useCallback(() => setOpen(false), []);
  const preview = resolveSchoolLogo(value);
  return (
    <div className={f.logoField} data-logo-field>
      <div className={f.logoPreview} data-logo-preview>
        {preview ? <img src={preview} alt="校徽预览" /> : <span>无校徽</span>}
      </div>
      <div className={f.logoControls}>
        <div className={f.photoActions}>
          <button type="button" className={f.uploadBtn} data-logo-open onClick={() => setOpen(true)}>
            <Icon name="image" size={13} />
            {value ? '更换校徽' : '选择校徽'}
          </button>
          {value && (
            <button type="button" className={f.removeBtn} onClick={() => onChange('')}>
              <Icon name="trash" size={13} />
              清除
            </button>
          )}
        </div>
        <p className={f.photoHint}>从校徽库搜索选择，或本地上传（≤1MB）；校徽显示在纸面 / PDF 的页眉顶部。</p>
      </div>
      {open && (
        <SchoolLogoDialog
          onCancel={closeDialog}
          onConfirm={(next) => {
            onChange(next);
            toast('校徽已更新');
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}

function SchoolLogoDialog({ onCancel, onConfirm }: { onCancel: () => void; onConfirm: (value: string) => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);
  const requestSeq = useRef(0);

  const [query, setQuery] = useState('');
  const [items, setItems] = useState<SchoolLogoOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selected, setSelected] = useState<Selection | null>(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const revokeObjectUrl = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  };

  const close = () => {
    revokeObjectUrl();
    onCancel();
  };

  // 打开时锁背景滚动、聚焦搜索框、Esc 关闭、Tab 焦点陷阱，关闭后把焦点还给触发按钮
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => searchRef.current?.focus(), 20);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        ev.stopPropagation();
        if (objectUrlRef.current) {
          URL.revokeObjectURL(objectUrlRef.current);
          objectUrlRef.current = null;
        }
        onCancel();
        return;
      }
      if (ev.key !== 'Tab' || !dialogRef.current) return;
      const focusables = [...dialogRef.current.querySelectorAll<HTMLElement>('input, button, select, textarea, a[href]')]
        .filter((el) => !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true');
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
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      prevFocus?.focus?.();
    };
  }, [onCancel]);

  // 校徽库搜索：输入防抖 220ms；空查询即列出全部（当前仅东北大学）
  useEffect(() => {
    const seq = ++requestSeq.current;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(withBase(`/api/school-logos?q=${encodeURIComponent(query.trim())}`), { signal: controller.signal });
        const body = (await res.json().catch(() => null)) as { items?: SchoolLogoOption[]; message?: string } | null;
        if (seq !== requestSeq.current) return;
        if (!res.ok) throw new Error(body?.message ?? `搜索失败（${res.status}）`);
        setItems(Array.isArray(body?.items) ? body.items : []);
        setActiveIndex(0);
      } catch (e) {
        if (controller.signal.aborted || seq !== requestSeq.current) return;
        setItems([]);
        setError(e instanceof Error ? e.message : '搜索校徽失败');
      } finally {
        if (seq === requestSeq.current) setLoading(false);
      }
    }, 220);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const selectPreset = (item: SchoolLogoOption) => {
    revokeObjectUrl();
    setError('');
    setSelected({ kind: 'preset', id: item.id, name: item.name, previewUrl: item.url, value: item.url });
  };

  const onLocalFile = (file: File | undefined) => {
    if (fileRef.current) fileRef.current.value = '';
    if (!file) return;
    setError('');
    if (!ACCEPTED_LOGO_TYPES.has(file.type)) {
      setError('只支持 PNG / JPEG / WebP / GIF 图片');
      return;
    }
    if (file.size > MAX_LOCAL_LOGO_BYTES) {
      setError('校徽图片不能超过 1MB');
      return;
    }
    revokeObjectUrl();
    const objectUrl = URL.createObjectURL(file);
    objectUrlRef.current = objectUrl;
    setSelected({ kind: 'local', previewUrl: objectUrl, file, name: file.name });
  };

  const confirm = async () => {
    if (!selected || submitting) return;
    if (selected.kind === 'preset') {
      onConfirm(selected.value);
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', selected.file);
      const res = await fetch(withBase('/api/uploads'), { method: 'POST', body: form });
      const body = (await res.json().catch(() => null)) as { url?: string; message?: string } | null;
      if (!res.ok || !body?.url) throw new Error(body?.message ?? `上传失败（${res.status}）`);
      onConfirm(body.url);
    } catch (e) {
      setError(e instanceof Error ? e.message : '上传失败');
    } finally {
      setSubmitting(false);
    }
  };

  const onSearchKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'ArrowDown') {
      ev.preventDefault();
      if (items.length > 0) setActiveIndex((i) => (i + 1) % items.length);
    } else if (ev.key === 'ArrowUp') {
      ev.preventDefault();
      if (items.length > 0) setActiveIndex((i) => (i - 1 + items.length) % items.length);
    } else if (ev.key === 'Enter') {
      ev.preventDefault();
      const item = items[activeIndex];
      if (item) selectPreset(item);
    }
  };

  const previewUrl = selected?.previewUrl ?? '';
  const libraryNote = useMemo(() => '校徽库已收录国内 985 / 211 高校校徽（当前已收录：东北大学）', []);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={d.backdrop}
      data-logo-dialog-backdrop
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget && !submitting) close();
      }}
    >
      <div
        className={d.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="school-logo-dialog-title"
        ref={dialogRef}
        data-logo-dialog
      >
        <div className={d.head}>
          <h2 id="school-logo-dialog-title" className={d.title}>添加校徽</h2>
          <button type="button" className={d.closeBtn} aria-label="关闭" disabled={submitting} onClick={close}>
            <Icon name="x" size={16} />
          </button>
        </div>

        <section className={d.section}>
          <div className={d.sectionHead}>
            <span className={d.sectionTitle}>校徽库</span>
            <span className={d.sectionNote}>{libraryNote}</span>
          </div>
          <div className={d.searchRow}>
            <div className={d.searchBox}>
              <Icon name="search" size={15} className={d.searchIcon} />
              <input
                ref={searchRef}
                className={d.searchInput}
                type="search"
                placeholder="请输入学校名称"
                aria-label="搜索学校名称"
                role="combobox"
                aria-expanded={items.length > 0}
                aria-controls="school-logo-options"
                aria-activedescendant={items[activeIndex] ? `school-logo-option-${items[activeIndex].id}` : undefined}
                autoComplete="off"
                data-logo-search
                value={query}
                onChange={(ev) => {
                  setQuery(ev.target.value);
                  setLoading(true);
                }}
                onKeyDown={onSearchKeyDown}
              />
            </div>
            <div className={d.localUpload}>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                className={f.fileInput}
                aria-label="本地上传校徽"
                data-logo-local-input
                onChange={(ev) => onLocalFile(ev.target.files?.[0])}
              />
              <button
                type="button"
                className={d.localBtn}
                disabled={submitting}
                data-logo-local-upload
                onClick={() => fileRef.current?.click()}
              >
                <Icon name="upload" size={14} />
                本地上传
              </button>
            </div>
          </div>
          <p className={d.localHint}>支持上传文件大小不超过 1MB（PNG / JPEG / WebP / GIF）</p>

          <div className={d.optionsWrap}>
            {loading && items.length === 0 ? (
              <p className={d.empty}>搜索中…</p>
            ) : items.length === 0 ? (
              <p className={d.empty} data-logo-empty>未找到匹配的学校校徽，可更换关键词或本地上传</p>
            ) : (
              <ul className={d.options} id="school-logo-options" role="listbox" aria-label="学校校徽列表" data-logo-options>
                {items.map((item, index) => (
                  <li key={item.id} className={d.optionItem} role="presentation">
                    <button
                      type="button"
                      id={`school-logo-option-${item.id}`}
                      role="option"
                      aria-selected={selected?.kind === 'preset' && selected.id === item.id}
                      className={`${d.option} ${index === activeIndex ? d.optionActive : ''} ${selected?.kind === 'preset' && selected.id === item.id ? d.optionSelected : ''}`}
                      data-logo-option={item.id}
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => selectPreset(item)}
                    >
                      <span className={d.optionThumb}><img src={item.url} alt="" /></span>
                      <span className={d.optionName}>{item.name}</span>
                      {selected?.kind === 'preset' && selected.id === item.id && <Icon name="check" size={15} className={d.optionCheck} />}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className={d.section}>
          <div className={d.sectionHead}>
            <span className={d.sectionTitle}>校徽预览</span>
            {selected && <span className={d.sectionNote}>{selected.kind === 'local' ? `本地文件：${selected.name}` : selected.name}</span>}
          </div>
          <div className={d.preview} data-logo-dialog-preview>
            {previewUrl ? (
              <img src={previewUrl} alt="校徽预览" />
            ) : (
              <span className={d.previewPlaceholder}>选择上方学校校徽，或点击「本地上传」后在此预览</span>
            )}
          </div>
          {error && <p className={d.error} role="alert">{error}</p>}
        </section>

        <div className={d.actions}>
          <button type="button" className={d.cancelBtn} disabled={submitting} data-logo-cancel onClick={close}>
            取消
          </button>
          <button type="button" className={d.confirmBtn} disabled={!selected || submitting} data-logo-confirm onClick={() => void confirm()}>
            {submitting ? '上传中…' : '确定'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
