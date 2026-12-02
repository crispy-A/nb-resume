'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ZodError } from 'zod';
import type { Module, ModuleType, Resume, ResumeContent, ThemeId } from './schema';
import { createModule, createId, MODULE_META, ResumeContentSchema, countIncomplete } from './schema';

/* ---------- actions ---------- */

export type EditorAction =
  | { type: 'MARK_SAVED' }
  | { type: 'SET_TITLE'; title: string }
  | { type: 'SET_THEME'; theme: ThemeId }
  | { type: 'UPDATE_MODULE_LIST'; modules: Module[] }
  | { type: 'REMOVE_MODULE'; id: string }
  | { type: 'MOVE_MODULE'; id: string; toIndex: number }
  | { type: 'TOGGLE_VISIBLE'; id: string }
  | { type: 'RENAME_MODULE'; id: string; title: string }
  | { type: 'UPDATE_ITEMS'; id: string; items: unknown }
  | { type: 'UPDATE_ITEMS_FN'; id: string; updater: (prev: unknown) => unknown }
  | { type: 'ADD_ITEM'; id: string; item: unknown }
  | { type: 'REMOVE_ITEM'; id: string; itemId: string }
  | { type: 'MOVE_ITEM'; id: string; itemId: string; dir: -1 | 1 }
  | { type: 'UNDO' }
  | { type: 'REDO' };

export interface EditorState {
  id: string;
  slug: string;
  title: string;
  theme: ThemeId;
  content: ResumeContent;
  dirty: boolean;
  past: ResumeContent[];
  future: ResumeContent[];
}

const HISTORY_LIMIT = 50;

export function initEditor(resume: Resume): EditorState {
  return {
    id: resume.id,
    slug: resume.slug,
    title: resume.title,
    theme: resume.theme,
    content: resume.content,
    dirty: false,
    past: [],
    future: [],
  };
}

function withHistory(state: EditorState, nextContent: ResumeContent): EditorState {
  return {
    ...state,
    content: nextContent,
    past: [...state.past.slice(-HISTORY_LIMIT + 1), state.content],
    future: [],
    dirty: true,
  };
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case 'MARK_SAVED':
      return { ...state, dirty: false };

    case 'SET_TITLE':
      return { ...state, title: action.title, dirty: true };

    case 'SET_THEME':
      return { ...state, theme: action.theme, dirty: true };

    case 'UPDATE_MODULE_LIST':
      return withHistory(state, { ...state.content, modules: action.modules });

    case 'REMOVE_MODULE':
      return withHistory(state, { ...state.content, modules: state.content.modules.filter((m) => m.id !== action.id) });

    case 'MOVE_MODULE': {
      const modules = [...state.content.modules];
      const from = modules.findIndex((m) => m.id === action.id);
      if (from < 0) return state;
      const [moved] = modules.splice(from, 1);
      modules.splice(action.toIndex, 0, moved);
      return withHistory(state, { ...state.content, modules });
    }

    case 'TOGGLE_VISIBLE':
      return {
        ...state,
        content: { ...state.content, modules: state.content.modules.map((m) => (m.id === action.id ? { ...m, visible: !m.visible } : m)) },
        dirty: true,
      };

    case 'RENAME_MODULE':
      return {
        ...state,
        content: { ...state.content, modules: state.content.modules.map((m) => (m.id === action.id ? { ...m, title: action.title } : m)) },
        dirty: true,
      };

    case 'UPDATE_ITEMS':
      return withHistory(state, {
        ...state.content,
        modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items: action.items } as Module) : m)),
      });

    case 'UPDATE_ITEMS_FN': {
      const target = state.content.modules.find((m) => m.id === action.id);
      if (!target) return state;
      return withHistory(state, {
        ...state.content,
        modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items: action.updater(m.items) } as Module) : m)),
      });
    }

    case 'ADD_ITEM': {
      const target = state.content.modules.find((m) => m.id === action.id);
      if (!target || !Array.isArray(target.items)) return state;
      return withHistory(state, {
        ...state.content,
        modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items: [...(m.items as unknown[]), action.item] } as Module) : m)),
      });
    }

    case 'REMOVE_ITEM':
      return withHistory(state, {
        ...state.content,
        modules: state.content.modules.map((m) =>
          m.id === action.id && Array.isArray(m.items) ? ({ ...m, items: (m.items as { id: string }[]).filter((i) => i.id !== action.itemId) } as Module) : m,
        ),
      });

    case 'MOVE_ITEM': {
      const target = state.content.modules.find((m) => m.id === action.id);
      if (!target || !Array.isArray(target.items)) return state;
      const items = [...(target.items as { id: string }[])];
      const idx = items.findIndex((i) => i.id === action.itemId);
      const swapWith = idx + action.dir;
      if (idx < 0 || swapWith < 0 || swapWith >= items.length) return state;
      [items[idx], items[swapWith]] = [items[swapWith], items[idx]];
      return withHistory(state, {
        ...state.content,
        modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items } as Module) : m)),
      });
    }

    case 'UNDO': {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return { ...state, content: prev, past: state.past.slice(0, -1), future: [state.content, ...state.future].slice(0, HISTORY_LIMIT), dirty: true };
    }

    case 'REDO': {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return { ...state, content: next, future: rest, past: [...state.past, state.content].slice(-HISTORY_LIMIT), dirty: true };
    }

    default:
      return state;
  }
}

/* ---------- hook ---------- */

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/** 把校验 / 接口错误压成一行给用户看的话 */
function describeIssue(issue: { path: PropertyKey[]; message: string }): string {
  return `${issue.path.map(String).join('.')}: ${issue.message}`;
}

function describeHttpError(status: number, body: unknown): string {
  const b = body as { error?: string; message?: string; issues?: { path: PropertyKey[]; message: string }[] } | null;
  if (b?.error === 'MOJIBAKE_DETECTED') return b.message ?? '内容疑似编码损坏，已拒绝写入';
  if (b?.error === 'INVALID_INPUT' && b.issues?.[0]) return describeIssue(b.issues[0]);
  if (status === 404) return '简历不存在（可能已被删除）';
  return `服务端返回 ${status}`;
}

export function useEditor(initialResume: Resume) {
  const [state, dispatch] = useReducer(editorReducer, initialResume, initEditor);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  /** 保存失败原因，显示在顶栏（title 里是全文） */
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 在 effect 中同步最新 state 给异步保存逻辑使用（避免渲染期写 ref）
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  /** 防抖自动保存 */
  useEffect(() => {
    if (!state.dirty) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const current = latest.current;
      const parsed = ResumeContentSchema.safeParse(current.content);
      if (!parsed.success) {
        const err: ZodError = parsed.error;
        setSaveStatus('error');
        setSaveError(err.issues[0] ? describeIssue(err.issues[0]) : '内容校验未通过');
        return;
      }
      setSaveStatus('saving');
      setSaveError(null);
      // 记录本次要保存的快照：请求期间若有新编辑，完成后不能把 dirty 清掉，
      // 否则新内容要等下一次按键才会再触发保存
      const snapshot = current;
      try {
        const res = await fetch(`/api/resumes/${current.id}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title: snapshot.title, theme: snapshot.theme, content: parsed.data }),
        });
        if (!res.ok) {
          const body = await res.json().catch(() => null);
          throw new Error(describeHttpError(res.status, body));
        }
        setLastSavedAt(new Date());
        const now = latest.current;
        const unchanged = now.content === snapshot.content && now.title === snapshot.title && now.theme === snapshot.theme;
        // 有新编辑：保持 dirty，effect 已经为最新内容排好下一次保存，状态继续显示"保存中"
        if (unchanged) {
          setSaveStatus('saved');
          dispatch({ type: 'MARK_SAVED' });
        }
      } catch (e) {
        setSaveStatus('error');
        setSaveError(e instanceof Error ? e.message : '网络错误');
      }
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [state.content, state.title, state.theme, state.dirty]);

  const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
  const redo = useCallback(() => dispatch({ type: 'REDO' }), []);

  /** Ctrl/Cmd+Z / Ctrl+Shift+Z（输入框内交给浏览器） */
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const inField = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if (inField) return;
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const stats = useMemo(() => {
    let items = 0;
    for (const m of state.content.modules) {
      if (Array.isArray(m.items)) items += m.items.length;
      else if (m.type === 'skills') items += m.items.groups.reduce((n, g) => n + g.skills.length, 0);
      else if (m.items && typeof m.items === 'object') items += 1;
    }
    return {
      modules: state.content.modules.length,
      items,
      visible: state.content.modules.filter((m) => m.visible).length,
      /** 必填未填的条目数（这些条目不会出现在预览 / 展示页） */
      incomplete: countIncomplete(state.content),
    };
  }, [state.content]);

  const updateModuleItems = useCallback((id: string, updater: (prev: unknown) => unknown) => {
    dispatch({ type: 'UPDATE_ITEMS_FN', id, updater });
  }, []);

  /** 添加模块并返回新模块 id */
  const addModule = useCallback((moduleType: ModuleType): string | null => {
    const meta = MODULE_META[moduleType];
    const current = latest.current;
    if (meta.singleton && current.content.modules.some((m) => m.type === moduleType)) return null;
    const created = createModule(moduleType);
    dispatch({ type: 'UPDATE_MODULE_LIST', modules: [...current.content.modules, created] });
    return created.id;
  }, []);

  return {
    state,
    dispatch,
    saveStatus,
    saveError,
    lastSavedAt,
    canUndo: state.past.length > 0,
    canRedo: state.future.length > 0,
    undo,
    redo,
    stats,
    updateModuleItems,
    addModule,
    newId: (prefix: string) => createId(prefix),
  };
}

export type Editor = ReturnType<typeof useEditor>;
