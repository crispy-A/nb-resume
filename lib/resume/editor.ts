'use client';

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ZodError } from 'zod';
import type { LayoutId, Module, ModuleType, Resume, ResumeContent, ResumeTypography, ThemeId } from './schema';
import { createModule, createId, DEFAULT_TYPOGRAPHY, MODULE_META, ResumeContentSchema, countIncomplete } from './schema';

/* ---------- actions ---------- */

export type EditorAction =
  | { type: 'MARK_SAVED' }
  | { type: 'SET_TITLE'; title: string }
  | { type: 'SET_THEME'; theme: ThemeId }
  | { type: 'SET_LAYOUT'; layout: LayoutId }
  | { type: 'SET_TYPOGRAPHY'; typography: ResumeTypography }
  | { type: 'UPDATE_MODULE_LIST'; modules: Module[] }
  | { type: 'REMOVE_MODULE'; id: string }
  | { type: 'MOVE_MODULE'; id: string; toIndex: number }
  | { type: 'TOGGLE_VISIBLE'; id: string }
  | { type: 'RENAME_MODULE'; id: string; title: string }
  | { type: 'UPDATE_ITEMS'; id: string; items: unknown }
  | { type: 'UPDATE_ITEMS_FN'; id: string; updater: (prev: unknown) => unknown }
  | { type: 'ADD_ITEM'; id: string; item: unknown }
  | { type: 'REMOVE_ITEM'; id: string; itemId: string }
  | { type: 'MOVE_ITEM'; id: string; itemId: string; dir: -1 | 1 };

export interface EditorState {
  id: string;
  slug: string;
  title: string;
  theme: ThemeId;
  /** 纸面版式：和主题一样保存后立即生效 */
  layout: LayoutId;
  /** 文档级文字排版：字号 / 行间距 / 正文加粗 */
  typography: ResumeTypography;
  content: ResumeContent;
  dirty: boolean;
}

export function initEditor(resume: Resume): EditorState {
  return {
    id: resume.id,
    slug: resume.slug,
    title: resume.title,
    theme: resume.theme,
    layout: resume.layout,
    typography: resume.typography ?? { ...DEFAULT_TYPOGRAPHY },
    content: resume.content,
    dirty: false,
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

    case 'SET_LAYOUT':
      return { ...state, layout: action.layout, dirty: true };

    case 'SET_TYPOGRAPHY':
      return { ...state, typography: action.typography, dirty: true };

    case 'UPDATE_MODULE_LIST':
      return { ...state, content: { ...state.content, modules: action.modules }, dirty: true };

    case 'REMOVE_MODULE':
      return { ...state, content: { ...state.content, modules: state.content.modules.filter((m) => m.id !== action.id) }, dirty: true };

    case 'MOVE_MODULE': {
      const modules = [...state.content.modules];
      const from = modules.findIndex((m) => m.id === action.id);
      if (from < 0) return state;
      const [moved] = modules.splice(from, 1);
      modules.splice(action.toIndex, 0, moved);
      return { ...state, content: { ...state.content, modules }, dirty: true };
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
      return {
        ...state,
        content: {
          ...state.content,
          modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items: action.items } as Module) : m)),
        },
        dirty: true,
      };

    case 'UPDATE_ITEMS_FN': {
      const target = state.content.modules.find((m) => m.id === action.id);
      if (!target) return state;
      return {
        ...state,
        content: {
          ...state.content,
          modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items: action.updater(m.items) } as Module) : m)),
        },
        dirty: true,
      };
    }

    case 'ADD_ITEM': {
      const target = state.content.modules.find((m) => m.id === action.id);
      if (!target || !Array.isArray(target.items)) return state;
      return {
        ...state,
        content: {
          ...state.content,
          modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items: [...(m.items as unknown[]), action.item] } as Module) : m)),
        },
        dirty: true,
      };
    }

    case 'REMOVE_ITEM':
      return {
        ...state,
        content: {
          ...state.content,
          modules: state.content.modules.map((m) =>
            m.id === action.id && Array.isArray(m.items) ? ({ ...m, items: (m.items as { id: string }[]).filter((i) => i.id !== action.itemId) } as Module) : m,
          ),
        },
        dirty: true,
      };

    case 'MOVE_ITEM': {
      const target = state.content.modules.find((m) => m.id === action.id);
      if (!target || !Array.isArray(target.items)) return state;
      const items = [...(target.items as { id: string }[])];
      const idx = items.findIndex((i) => i.id === action.itemId);
      const swapWith = idx + action.dir;
      if (idx < 0 || swapWith < 0 || swapWith >= items.length) return state;
      [items[idx], items[swapWith]] = [items[swapWith], items[idx]];
      return {
        ...state,
        content: {
          ...state.content,
          modules: state.content.modules.map((m) => (m.id === action.id ? ({ ...m, items } as Module) : m)),
        },
        dirty: true,
      };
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
  if (status === 401) return '管理会话已失效，请返回首页重新输入密钥';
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
  /** 保存串行化：有请求在途时不发第二个，两次 PATCH 乱序返回会让旧内容覆盖新内容 */
  const inFlight = useRef(false);
  /** 在途期间又到了保存时机：当前请求完成后立刻再存一次 */
  const rerun = useRef(false);
  // 在 effect 中同步最新 state 给异步保存逻辑使用（避免渲染期写 ref）
  const latest = useRef(state);
  useEffect(() => {
    latest.current = state;
  }, [state]);

  const save = useCallback(async () => {
    if (inFlight.current) {
      rerun.current = true;
      return;
    }
    inFlight.current = true;
    try {
      // 循环而不是递归：在途期间又到了保存时机（rerun）就紧接着再存一次，请求始终串行
      do {
        rerun.current = false;
        const current = latest.current;
        if (!current.dirty) continue;
        const parsed = ResumeContentSchema.safeParse(current.content);
        if (!parsed.success) {
          const err: ZodError = parsed.error;
          const message = err.issues[0] ? describeIssue(err.issues[0]) : '内容校验未通过';
          setSaveStatus('error');
          setSaveError(message);
          continue;
        }
        // 记录本次要保存的快照：请求期间若有新编辑，完成后不能把 dirty 清掉，
        // 否则新内容要等下一次按键才会再触发保存
        const snapshot = current;
        try {
          setSaveStatus('saving');
          setSaveError(null);
          const res = await fetch(`/api/resumes/${current.id}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ title: snapshot.title, theme: snapshot.theme, layout: snapshot.layout, typography: snapshot.typography, content: parsed.data }),
          });
          if (!res.ok) {
            const body = await res.json().catch(() => null);
            throw new Error(describeHttpError(res.status, body));
          }
          setLastSavedAt(new Date());
          const now = latest.current;
          const unchanged = now.content === snapshot.content && now.title === snapshot.title && now.theme === snapshot.theme && now.layout === snapshot.layout && now.typography === snapshot.typography;
          // 有新编辑：保持 dirty，状态继续显示"保存中"；新内容由防抖 effect 重新排期，或在途期间已排期则走 rerun
          if (unchanged) {
            setSaveStatus('saved');
            dispatch({ type: 'MARK_SAVED' });
          }
        } catch (e) {
          setSaveStatus('error');
          setSaveError(e instanceof Error ? e.message : '网络错误');
        }
      } while (rerun.current);
    } finally {
      inFlight.current = false;
    }
  }, []);

  /** 防抖自动保存：内容 / 标题 / 外观（主题、版式、文字排版）变化后 800ms 落库，保存后即时生效。 */
  useEffect(() => {
    if (!state.dirty) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      void save();
    }, 800);
    return () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
    };
  }, [state.content, state.title, state.theme, state.layout, state.typography, state.dirty, save]);

  // 编辑器卸载（站内跳转到别的页面）时，把防抖窗口里的改动立刻存掉，否则最后 800ms 的输入会静默丢失。
  // 整页跳转 / 关闭标签页由 beforeunload 的提示兜底，但站内的 <Link> 导航不会触发 beforeunload。
  // fetch 不随组件卸载而中断，所以这里发出去的保存会正常完成。
  useEffect(
    () => () => {
      if (saveTimer.current) clearTimeout(saveTimer.current);
      if (latest.current.dirty) void save();
    },
    [save],
  );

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
    stats,
    updateModuleItems,
    addModule,
    newId: (prefix: string) => createId(prefix),
  };
}

export type Editor = ReturnType<typeof useEditor>;
