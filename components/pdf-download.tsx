'use client';

import { useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import p from './pdf-download.module.css';

type Phase = 'idle' | 'working' | 'error';

interface DownloadState {
  phase: Phase;
  elapsed: number;
  error: string;
}

const IDLE: DownloadState = { phase: 'idle', elapsed: 0, error: '' };

/**
 * 下载任务的全局状态放在模块级 store，而不是组件内部 state：
 * 点击「下载 PDF」后菜单会立刻收起，菜单项组件随之卸载——如果状态和 toast 挂在组件里，
 * 进度提示会跟着一起消失（甚至会因卸载清理中断请求）。所以由 <PdfDownloadHost />（挂在根布局）统一渲染 toast。
 */
let state: DownloadState = IDLE;
const listeners = new Set<() => void>();
let tickTimer: ReturnType<typeof setInterval> | null = null;
let dismissTimer: ReturnType<typeof setTimeout> | null = null;

function update(patch: Partial<DownloadState>): void {
  state = { ...state, ...patch };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): DownloadState {
  return state;
}

function getServerSnapshot(): DownloadState {
  return IDLE;
}

function clearTimers(): void {
  if (tickTimer !== null) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  if (dismissTimer !== null) {
    clearTimeout(dismissTimer);
    dismissTimer = null;
  }
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  // 优先 RFC 5987 的 filename*（服务端用它带中文名），退回 ASCII filename
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (star) {
    try {
      return decodeURIComponent(star[1].trim());
    } catch {
      /* 解码失败退回 ASCII filename */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain?.[1]?.trim() || null;
}

/** 启动一次 PDF 下载：立刻显示进度提示，拿到文件后自动触发浏览器保存 */
export function startPdfDownload(href: string): void {
  if (state.phase === 'working') return;
  clearTimers();
  update({ phase: 'working', elapsed: 0, error: '' });
  const startedAt = Date.now();
  tickTimer = setInterval(() => {
    if (state.phase === 'working') update({ elapsed: Math.floor((Date.now() - startedAt) / 1000) });
  }, 1000);

  void (async () => {
    try {
      // 同源请求自动带会话 Cookie；不走 HTTP 缓存（是否复用由服务端 PDF 缓存决定）
      const res = await fetch(href, { credentials: 'same-origin', cache: 'no-store' });
      if (!res.ok) {
        let message = `生成失败（HTTP ${res.status}）`;
        try {
          const data: unknown = await res.json();
          const m = (data as { message?: unknown } | null)?.message;
          if (typeof m === 'string' && m) message = m;
        } catch {
          /* 非 JSON 响应：用默认文案 */
        }
        throw new Error(message);
      }
      const blob = await res.blob();
      const filename = filenameFromDisposition(res.headers.get('content-disposition')) ?? 'resume.pdf';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      clearTimers();
      update({ phase: 'idle', elapsed: 0 });
    } catch (e) {
      const message = e instanceof Error ? e.message : '请稍后重试';
      if (tickTimer !== null) {
        clearInterval(tickTimer);
        tickTimer = null;
      }
      update({ phase: 'error', error: message });
      dismissTimer = setTimeout(() => {
        dismissTimer = null;
        if (state.phase === 'error') update({ phase: 'idle', error: '' });
      }, 8000);
    }
  })();
}

/** 关闭错误提示（或外部需要时重置下载状态） */
export function dismissPdfDownloadToast(): void {
  clearTimers();
  update({ phase: 'idle', elapsed: 0, error: '' });
}

export interface PdfDownloadLinkProps {
  href: string;
  className?: string;
  role?: string;
  ariaLabel?: string;
  title?: string;
  children: ReactNode;
  /** 点击开始生成时回调（例如收起当前菜单）；进度提示由根布局的 Host 渲染，不受菜单收起影响 */
  onStart?: () => void;
}

/**
 * 下载 PDF 链接：平时就是普通 <a href>（中键 / 新标签打开仍可用）；
 * 左键点击改为 fetch 拉取，同时在右下角立刻显示「正在生成 PDF…」进度提示。
 * 服务端生成 PDF 期间（首次生成可能需要十几秒）浏览器直链只能空白等待，
 * 有了这里的即时反馈用户能知道正在生成；拿到文件后自动触发保存。
 */
export function PdfDownloadLink({ href, className, role, ariaLabel, title, children, onStart }: PdfDownloadLinkProps) {
  const onClick = (ev: MouseEvent<HTMLAnchorElement>) => {
    // 带修饰键 / 中键等保持浏览器原生行为（新标签打开直链）
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
    ev.preventDefault();
    onStart?.();
    startPdfDownload(href);
  };

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={className}
      role={role}
      aria-label={ariaLabel}
      title={title}
      onClick={onClick}
    >
      {children}
    </a>
  );
}

/** 全局 PDF 下载进度 / 错误提示（挂在 app/layout.tsx，整站只渲染一个） */
export function PdfDownloadHost() {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  if (snapshot.phase === 'idle' || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={p.toast}
      data-pdf-download-toast
      data-pdf-state={snapshot.phase}
      role={snapshot.phase === 'error' ? 'alert' : 'status'}
      aria-live="polite"
    >
      {snapshot.phase === 'working' ? (
        <>
          <div className={p.head}>
            <span className={p.title}>正在生成 PDF…</span>
            <span className={p.meta}>{snapshot.elapsed > 0 ? `已等待 ${snapshot.elapsed}s` : '请稍候'}</span>
          </div>
          <div className={p.bar} role="progressbar" aria-label="正在生成 PDF" aria-valuetext={`已等待 ${snapshot.elapsed} 秒`}>
            <span />
          </div>
          <p className={p.hint}>
            {snapshot.elapsed >= 40 ? '服务器较忙，仍在生成，请稍候…' : '首次生成约需十几秒，完成后会自动开始下载'}
          </p>
        </>
      ) : (
        <>
          <div className={p.head}>
            <span className={p.title}>PDF 生成失败</span>
            <button type="button" className={p.close} onClick={dismissPdfDownloadToast} aria-label="关闭提示">
              ×
            </button>
          </div>
          <p className={p.error}>{snapshot.error}（可再次点击下载重试）</p>
        </>
      )}
    </div>,
    document.body,
  );
}
