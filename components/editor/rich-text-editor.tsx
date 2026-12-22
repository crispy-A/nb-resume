'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import r from './rich-text-editor.module.css';
import { Icon } from '@/components/ui/icon';
import {
  escapeHtml,
  isRichTextEmpty,
  normalizeRichTextHref,
  sanitizeRichTextHtml,
} from '@/lib/resume/rich-text';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  ariaLabel?: string;
}

type AlignCommand = 'justifyLeft' | 'justifyCenter' | 'justifyRight' | 'justifyFull';
type FormatKey = 'bold' | 'italic' | AlignCommand | 'insertUnorderedList' | 'insertOrderedList';

const FORMAT_KEYS: FormatKey[] = [
  'bold', 'italic', 'justifyLeft', 'justifyCenter', 'justifyRight', 'justifyFull',
  'insertUnorderedList', 'insertOrderedList',
];

const HISTORY_LIMIT = 100;
/** 连续键入在这个窗口内合并成一步撤销 */
const TYPING_COALESCE_MS = 800;

interface HistoryState {
  snapshots: string[];
  index: number;
  lastAt: number;
}

/* ---------- 工具栏图标（用 SVG 绘制对齐 / 列表 / 缩进，不依赖图标库） ---------- */

function AlignGlyph({ kind }: { kind: 'left' | 'center' | 'right' | 'justify' }) {
  const lines =
    kind === 'left' ? [[4, 20], [4, 14], [4, 20], [4, 12]]
      : kind === 'center' ? [[4, 20], [7, 17], [4, 20], [8, 16]]
        : kind === 'right' ? [[4, 20], [10, 20], [4, 20], [12, 20]]
          : [[4, 20], [4, 20], [4, 20], [4, 20]];
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
      {lines.map(([x1, x2], i) => <line key={i} x1={x1} y1={5 + i * 4.8} x2={x2} y2={5 + i * 4.8} />)}
    </svg>
  );
}

function ListGlyph({ ordered }: { ordered: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      {[5, 12, 19].map((y, i) => (
        <g key={y}>
          {ordered
            ? <text x="1.5" y={y + 2.2} fontSize="7" fill="currentColor" stroke="none" fontFamily="Arial, sans-serif">{i + 1}.</text>
            : <circle cx="4" cy={y - 0.5} r="1.2" fill="currentColor" stroke="none" />}
          <line x1="10" y1={y} x2="22" y2={y} />
        </g>
      ))}
    </svg>
  );
}

function IndentGlyph({ outdent }: { outdent: boolean }) {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={outdent ? 'M8 7H20M8 17H20M4 12H20M4 12l3-3M4 12l3 3' : 'M8 7H20M8 17H20M4 12H20M8 12l3-3M8 12l3 3'} />
    </svg>
  );
}

function ClearGlyph() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M5 6h9M9.5 6l-2.2 11M4 20h11M15.5 14.5l4 4M19.5 14.5l-4 4" />
    </svg>
  );
}

/** 通用富文本编辑框：选区格式工具栏 + 受控 HTML + 自身撤销 / 重做历史。 */
export function RichTextEditor({ value, onChange, placeholder = '请输入内容…', ariaLabel = '富文本编辑框' }: RichTextEditorProps) {
  const [initialHtml] = useState(() => sanitizeRichTextHtml(value));
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const lastEmitted = useRef(initialHtml);
  const history = useRef<HistoryState>({ snapshots: [initialHtml], index: 0, lastAt: 0 });
  const commandRef = useRef(false);
  const [isEmpty, setIsEmpty] = useState(() => isRichTextEmpty(initialHtml));
  const [historyUI, setHistoryUI] = useState({ undo: false, redo: false });
  const [active, setActive] = useState<Record<string, boolean>>({});
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkError, setLinkError] = useState('');
  const linkInputRef = useRef<HTMLInputElement>(null);
  const linkButtonRef = useRef<HTMLButtonElement>(null);

  const syncHistoryUI = useCallback(() => {
    const h = history.current;
    setHistoryUI({ undo: h.index > 0, redo: h.index < h.snapshots.length - 1 });
  }, []);

  const syncActive = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.commonAncestorContainer)) return;
    const next: Record<string, boolean> = {};
    for (const key of FORMAT_KEYS) {
      try { next[key] = document.queryCommandState(key); } catch { next[key] = false; }
    }
    setActive(next);
  }, []);

  // 外部值（保存回填 / 切换条目）变化：只在非本次编辑产生时同步
  useEffect(() => {
    const next = sanitizeRichTextHtml(value);
    if (next === lastEmitted.current) return;
    const el = editorRef.current;
    if (el) el.innerHTML = next;
    lastEmitted.current = next;
    history.current = { snapshots: [next], index: 0, lastAt: 0 };
    setIsEmpty(isRichTextEmpty(next));
    syncHistoryUI();
  }, [value, syncHistoryUI]);

  useEffect(() => {
    if (!linkOpen) return;
    linkInputRef.current?.focus();
    linkInputRef.current?.select();
  }, [linkOpen]);

  // 记录选区 / 同步工具栏按下态
  useEffect(() => {
    function onSelectionChange() {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        savedRange.current = range.cloneRange();
        syncActive();
      }
    }
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [syncActive]);

  const commit = useCallback((rawHtml: string, coalesce: boolean) => {
    const sanitized = sanitizeRichTextHtml(rawHtml);
    const clean = isRichTextEmpty(sanitized) ? '' : sanitized;
    if (clean === lastEmitted.current) return;
    const h = history.current;
    const now = Date.now();
    if (coalesce && h.index === h.snapshots.length - 1 && now - h.lastAt <= TYPING_COALESCE_MS) {
      h.snapshots[h.index] = clean;
    } else {
      h.snapshots = [...h.snapshots.slice(0, h.index + 1), clean].slice(-HISTORY_LIMIT);
      h.index = h.snapshots.length - 1;
    }
    h.lastAt = now;
    lastEmitted.current = clean;
    setIsEmpty(isRichTextEmpty(clean));
    syncHistoryUI();
    onChange(clean);
  }, [onChange, syncHistoryUI]);

  const flush = useCallback((coalesce: boolean) => {
    const el = editorRef.current;
    if (!el) return;
    commit(el.innerHTML, coalesce);
  }, [commit]);

  const restoreSelection = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    const sel = window.getSelection();
    const inside = sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer);
    el.focus({ preventScroll: true });
    if (!inside && savedRange.current) {
      try {
        sel?.removeAllRanges();
        sel?.addRange(savedRange.current);
      } catch { /* 节点可能已被重渲染替换，忽略 */ }
    }
  }, []);

  const runCommand = useCallback((command: string, commandValue?: string) => {
    const el = editorRef.current;
    if (!el) return;
    restoreSelection();
    commandRef.current = true;
    try { document.execCommand(command, false, commandValue); } catch { /* 老浏览器不支持时忽略 */ }
    commandRef.current = false;
    flush(false);
    syncActive();
  }, [flush, restoreSelection, syncActive]);

  const applyHistory = useCallback((direction: -1 | 1) => {
    const h = history.current;
    const nextIndex = h.index + direction;
    if (nextIndex < 0 || nextIndex >= h.snapshots.length) return;
    h.index = nextIndex;
    h.lastAt = 0;
    const html = h.snapshots[nextIndex];
    const el = editorRef.current;
    if (el) el.innerHTML = html;
    lastEmitted.current = html;
    setIsEmpty(isRichTextEmpty(html));
    syncHistoryUI();
    onChange(html);
    el?.focus({ preventScroll: true });
    if (el) {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);
    }
    syncActive();
  }, [onChange, syncActive, syncHistoryUI]);

  const openLink = useCallback(() => {
    // 工具栏 mousedown 已阻止焦点变化；这里再捕获一次当前编辑器选区
    const el = editorRef.current;
    const sel = window.getSelection();
    if (el && sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
      savedRange.current = sel.getRangeAt(0).cloneRange();
    }
    setLinkUrl('');
    setLinkError('');
    setLinkOpen(true);
  }, []);

  const closeLink = useCallback(() => {
    setLinkOpen(false);
    setLinkError('');
    linkButtonRef.current?.focus({ preventScroll: true });
  }, []);

  const applyLink = useCallback(() => {
    const href = normalizeRichTextHref(linkUrl);
    if (!href) {
      setLinkError('请输入有效链接（http / https / mailto / tel）');
      linkInputRef.current?.focus();
      return;
    }
    const el = editorRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    const range = savedRange.current;
    const sel = window.getSelection();
    if (range) {
      try {
        sel?.removeAllRanges();
        sel?.addRange(range);
      } catch { /* 忽略过期的选区 */ }
    }
    commandRef.current = true;
    try {
      if (range && range.collapsed) {
        document.execCommand('insertHTML', false, `<a href="${escapeHtml(href)}">${escapeHtml(href.replace(/^mailto:/i, ''))}</a>`);
      } else {
        document.execCommand('createLink', false, href);
      }
    } catch { /* 忽略 */ }
    commandRef.current = false;
    setLinkOpen(false);
    setLinkError('');
    flush(false);
    syncActive();
  }, [flush, linkUrl, syncActive]);

  const handlePaste = useCallback((ev: React.ClipboardEvent<HTMLDivElement>) => {
    const text = ev.clipboardData.getData('text/plain');
    ev.preventDefault();
    if (!text) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    try {
      if (document.execCommand('insertText', false, text)) {
        flush(true);
        return;
      }
    } catch { /* fallback below */ }
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const frag = document.createDocumentFragment();
      text.split('\n').forEach((line, i) => {
        if (i > 0) frag.appendChild(document.createElement('br'));
        frag.appendChild(document.createTextNode(line));
      });
      range.insertNode(frag);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
    }
    flush(true);
  }, [flush]);

  const onKeyDown = useCallback((ev: React.KeyboardEvent<HTMLDivElement>) => {
    const mod = ev.metaKey || ev.ctrlKey;
    if (mod && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      applyHistory(ev.shiftKey ? 1 : -1);
      return;
    }
    if (mod && ev.key.toLowerCase() === 'y') {
      ev.preventDefault();
      applyHistory(1);
    }
  }, [applyHistory]);

  const toolButton = (key: FormatKey, label: string, glyph: React.ReactNode) => (
    <button
      type="button"
      className={`${r.toolBtn} ${active[key] ? r.toolBtnOn : ''}`}
      aria-label={label}
      aria-pressed={Boolean(active[key])}
      title={label}
      data-rich-cmd={key}
      onMouseDown={(ev) => ev.preventDefault()}
      onClick={() => runCommand(key)}
    >
      {glyph}
    </button>
  );

  return (
    <div className={r.root} data-rich-text-editor>
      <div className={r.toolbar} role="toolbar" aria-label="富文本格式工具栏" data-rich-text-toolbar>
        <div className={r.group}>
          <button type="button" className={r.toolBtn} aria-label="撤销" title="撤销 (Ctrl+Z)" disabled={!historyUI.undo} onMouseDown={(ev) => ev.preventDefault()} onClick={() => applyHistory(-1)} data-rich-undo>
            <Icon name="undo" size={16} />
          </button>
          <button type="button" className={r.toolBtn} aria-label="重做" title="重做 (Ctrl+Shift+Z)" disabled={!historyUI.redo} onMouseDown={(ev) => ev.preventDefault()} onClick={() => applyHistory(1)} data-rich-redo>
            <Icon name="redo" size={16} />
          </button>
        </div>
        <span className={r.sep} aria-hidden="true" />
        <div className={r.group}>
          {toolButton('bold', '加粗', <span className={r.boldGlyph} aria-hidden="true">B</span>)}
          {toolButton('italic', '斜体', <span className={r.italicGlyph} aria-hidden="true">I</span>)}
        </div>
        <span className={r.sep} aria-hidden="true" />
        <div className={r.group}>
          {toolButton('justifyLeft', '左对齐', <AlignGlyph kind="left" />)}
          {toolButton('justifyCenter', '居中对齐', <AlignGlyph kind="center" />)}
          {toolButton('justifyRight', '右对齐', <AlignGlyph kind="right" />)}
          {toolButton('justifyFull', '两端对齐', <AlignGlyph kind="justify" />)}
        </div>
        <span className={r.sep} aria-hidden="true" />
        <div className={r.group}>
          {toolButton('insertUnorderedList', '无序列表', <ListGlyph ordered={false} />)}
          {toolButton('insertOrderedList', '有序列表', <ListGlyph ordered />)}
        </div>
        <span className={r.sep} aria-hidden="true" />
        <div className={r.group}>
          <button type="button" className={r.toolBtn} aria-label="减少缩进" title="减少缩进" data-rich-cmd="outdent" onMouseDown={(ev) => ev.preventDefault()} onClick={() => runCommand('outdent')}>
            <IndentGlyph outdent />
          </button>
          <button type="button" className={r.toolBtn} aria-label="增加缩进" title="增加缩进" data-rich-cmd="indent" onMouseDown={(ev) => ev.preventDefault()} onClick={() => runCommand('indent')}>
            <IndentGlyph outdent={false} />
          </button>
        </div>
        <span className={r.sep} aria-hidden="true" />
        <div className={r.group}>
          <button
            ref={linkButtonRef}
            type="button"
            className={`${r.toolBtn} ${linkOpen ? r.toolBtnOn : ''}`}
            aria-label="插入链接"
            aria-expanded={linkOpen}
            title="插入链接"
            data-rich-cmd="link"
            onMouseDown={(ev) => ev.preventDefault()}
            onClick={() => (linkOpen ? closeLink() : openLink())}
          >
            <Icon name="link" size={16} />
          </button>
          <button type="button" className={r.toolBtn} aria-label="清除格式" title="清除格式" data-rich-cmd="removeFormat" onMouseDown={(ev) => ev.preventDefault()} onClick={() => runCommand('removeFormat')}>
            <ClearGlyph />
          </button>
        </div>
      </div>
      {linkOpen && (
        <div className={r.linkPanel} role="group" aria-label="插入链接">
          <input
            ref={linkInputRef}
            className={r.linkInput}
            type="url"
            inputMode="url"
            value={linkUrl}
            placeholder="https://example.com"
            aria-label="链接地址"
            onChange={(ev) => { setLinkUrl(ev.target.value); setLinkError(''); }}
            onKeyDown={(ev) => {
              if (ev.key === 'Enter') { ev.preventDefault(); applyLink(); }
              if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeLink(); }
            }}
          />
          <button type="button" className={r.linkApply} onClick={applyLink}>应用链接</button>
          <button type="button" className={r.linkCancel} onClick={closeLink}>取消</button>
          {linkError && <span className={r.linkError} role="alert">{linkError}</span>}
        </div>
      )}
      <div className={r.editorWrap}>
        <div
          ref={editorRef}
          className={`rich-text ${r.editable}`}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-multiline="true"
          aria-label={ariaLabel}
          data-rich-text-input
          spellCheck
          dangerouslySetInnerHTML={{ __html: initialHtml }}
          onInput={() => { if (!commandRef.current) flush(true); }}
          onKeyDown={onKeyDown}
          onPaste={handlePaste}
          onBlur={() => flush(true)}
          onDrop={(ev) => ev.preventDefault()}
          onKeyUp={syncActive}
          onMouseUp={syncActive}
        />
        {isEmpty && <div className={r.placeholder} aria-hidden="true">{placeholder}</div>}
      </div>
    </div>
  );
}
