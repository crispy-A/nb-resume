'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import { withBase } from '@/lib/base-path';
import s from './start-gate.module.css';

type AuthStartResponse =
  | { state: 'authenticated' }
  | { state: 'setup'; key: string }
  | { state: 'locked' }
  | { message?: string };

type DialogStage = 'setup' | 'key' | null;

/** 只接受站内相对地址，避免 ?next=//evil.com 之类的开放跳转；默认进管理页。 */
function safeNextFromLocation(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\') || next.startsWith('/login')) {
    return '/admin';
  }
  return next;
}

/** 把生成的密钥写进剪贴板；非安全上下文没有 Clipboard API 时退回 execCommand。 */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* 例如 http 局域网 IP，没有 clipboard API */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

/**
 * 首页 START 的管理密钥入口（沿用原首页 START 弹层的交互）：
 * 首次进入先展示唯一管理密钥、确认保存后建立会话；之后只接受输入密钥。
 * 返回的 dialog 是一棵浮层，由调用方渲染在 inert 的内容之外（仍在 .theme 主题容器内）。
 */
export function useStartGate(): {
  beginStart: (trigger?: HTMLElement | null) => Promise<void>;
  dialog: ReactNode;
  isOpen: boolean;
} {
  const router = useRouter();
  const [stage, setStage] = useState<DialogStage>(null);
  const [generatedKey, setGeneratedKey] = useState('');
  const [inputKey, setInputKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const opening = useRef(false);
  const autoOpened = useRef(false);
  const previousFocus = useRef<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const goInside = useCallback(() => {
    const target = safeNextFromLocation();
    setStage(null);
    router.replace(target);
    router.refresh();
  }, [router]);

  const beginStart = useCallback(async (trigger?: HTMLElement | null) => {
    if (opening.current) return;
    opening.current = true;
    previousFocus.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    try {
      const res = await fetch(withBase('/api/auth/start'), { method: 'POST', cache: 'no-store' });
      const body = (await res.json().catch(() => null)) as AuthStartResponse | null;
      if (!res.ok || !body || !('state' in body)) {
        throw new Error(body && 'message' in body ? body.message : `入口暂时不可用（${res.status}）`);
      }
      if (body.state === 'authenticated') {
        goInside();
        return;
      }
      if (body.state === 'setup') {
        setGeneratedKey(body.key);
        setCopied(false);
        setSaved(false);
        setError(null);
        setStage('setup');
        return;
      }
      setInputKey('');
      setError(null);
      setStage('key');
    } catch (e) {
      previousFocus.current = null;
      toast(e instanceof Error ? e.message : '网络错误，请重试');
    } finally {
      opening.current = false;
    }
  }, [goInside]);

  // 从受保护页被重定向到 /?start=1 时自动打开入口。只尝试一次，避免开发态 effect 重放。
  useEffect(() => {
    if (autoOpened.current) return;
    if (new URLSearchParams(window.location.search).get('start') !== '1') return;
    // 放到下一拍再触发，避免在 effect 体内同步调用会 setState 的异步入口（也兼容 StrictMode 的 effect 重放）。
    const timer = window.setTimeout(() => {
      if (autoOpened.current) return;
      autoOpened.current = true;
      void beginStart();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [beginStart]);

  const closeDialog = useCallback(() => {
    if (submitting) return;
    setStage(null);
    setGeneratedKey('');
    setInputKey('');
    setCopied(false);
    setSaved(false);
    setError(null);
    const el = previousFocus.current;
    previousFocus.current = null;
    requestAnimationFrame(() => {
      if (el?.isConnected) el.focus();
    });
  }, [submitting]);

  // 对话框打开：锁背景滚动 + 初始聚焦。Escape / Tab 焦点陷阱在下面单独处理。
  useEffect(() => {
    if (!stage) return;
    const oldOverflow = document.body.style.overflow;
    const root = document.documentElement;
    const oldRootOverflow = root.style.overflow;
    document.body.style.overflow = 'hidden';
    // 首页的 scroll-snap 在 <html> 上；只锁 body 仍可能被滚轮 / PageDown 带着翻页
    root.style.overflow = 'hidden';
    const timer = window.setTimeout(() => {
      if (stage === 'key') inputRef.current?.focus();
      else dialogRef.current?.focus();
    }, 40);
    return () => {
      document.body.style.overflow = oldOverflow;
      root.style.overflow = oldRootOverflow;
      window.clearTimeout(timer);
    };
  }, [stage]);

  useEffect(() => {
    if (!stage) return;
    function onKeyDown(ev: KeyboardEvent) {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeDialog();
        return;
      }
      if (ev.key !== 'Tab' || !dialogRef.current) return;
      const focusables = [...dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href]')].filter(
        (el) => el.getClientRects().length > 0,
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = document.activeElement;
      if (ev.shiftKey && (current === first || current === dialogRef.current)) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && current === last) {
        ev.preventDefault();
        first.focus();
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [stage, closeDialog]);

  const onCopyKey = async () => {
    const ok = await copyText(generatedKey);
    if (!ok) {
      setError('复制失败，请手动选择上面的密钥复制');
      return;
    }
    setCopied(true);
    setError(null);
  };

  const handleClaim = async () => {
    if (!saved || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(withBase('/api/auth/claim'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: generatedKey }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (res.ok) {
        goInside();
        return;
      }
      if (res.status === 409) {
        // 另一个标签页已经确认过：切回输入模式，不重复展示完整密钥
        setStage('key');
        setGeneratedKey('');
        setInputKey('');
        setError(body?.message ?? '密钥已保存过，请输入密钥进入');
        return;
      }
      setError(body?.message ?? `进入失败（${res.status}）`);
    } catch {
      setError('网络错误，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const handleKeySubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!inputKey.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(withBase('/api/auth/login'), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: inputKey.trim() }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (res.ok) {
        goInside();
        return;
      }
      setError(body?.message ?? (res.status === 401 ? '密钥不正确' : `进入失败（${res.status}）`));
    } catch {
      setError('网络错误，请重试');
    } finally {
      setSubmitting(false);
    }
  };

  const dialog = stage ? (
    <div
      className={s.overlay}
      data-start-dialog
      onMouseDown={(ev) => {
        if (ev.target === ev.currentTarget) closeDialog();
      }}
    >
      <div
        ref={dialogRef}
        className={s.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="start-dialog-title"
        tabIndex={-1}
        data-stage={stage}
      >
        <button type="button" className={s.dialogClose} onClick={closeDialog} aria-label="关闭" disabled={submitting}>
          <Icon name="x" size={16} />
        </button>

        {stage === 'setup' ? (
          <>
            <p className={s.dialogKicker}>FIRST RUN · 首次启动</p>
            <h2 id="start-dialog-title" className={s.dialogTitle}>保存你的管理密钥</h2>
            <p className={s.dialogText}>
              这是项目启动时生成的<strong>唯一密钥</strong>，用于进入简历管理页。请立即复制并妥善保存——确认后界面不会再展示它。
            </p>
            <div className={s.keyBox}>
              <code data-admin-key>{generatedKey}</code>
            </div>
            <div className={s.copyRow}>
              <button type="button" className={s.copyBtn} onClick={() => void onCopyKey()}>
                <Icon name={copied ? 'check' : 'copy'} size={15} />
                {copied ? '已复制' : '复制密钥'}
              </button>
              <span className={s.copyHint}>{copied ? '请把它保存到安全的地方' : '建议存进密码管理器'}</span>
            </div>
            <label className={s.savedLabel}>
              <input
                type="checkbox"
                checked={saved}
                onChange={(ev) => setSaved(ev.target.checked)}
                disabled={submitting}
              />
              <span>我已复制并妥善保存了这个密钥</span>
            </label>
            {error && <p className={s.dialogError} role="alert">{error}</p>}
            <button
              type="button"
              className={s.claimBtn}
              onClick={() => void handleClaim()}
              disabled={!saved || submitting}
            >
              {submitting ? '正在进入…' : '进入管理页'}
              <Icon name="arrowRight" size={16} />
            </button>
            <p className={s.dialogFoot}>密钥遗失后：删除数据目录里的 auth-key.json 并重启项目，可生成新密钥（旧会话会失效）。</p>
          </>
        ) : (
          <>
            <p className={s.dialogKicker}>WELCOME BACK · 再次进入</p>
            <h2 id="start-dialog-title" className={s.dialogTitle}>输入管理密钥</h2>
            <p className={s.dialogText}>输入或粘贴首次启动时保存的唯一密钥，继续进入简历管理页。</p>
            <form onSubmit={(ev) => void handleKeySubmit(ev)}>
              <label htmlFor="start-key-input" className={s.inputLabel}>管理密钥</label>
              <input
                ref={inputRef}
                id="start-key-input"
                className={s.keyInput}
                type="password"
                value={inputKey}
                onChange={(ev) => setInputKey(ev.target.value)}
                placeholder="粘贴或输入密钥"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                disabled={submitting}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'start-key-error' : undefined}
              />
              {error && <p id="start-key-error" className={s.dialogError} role="alert">{error}</p>}
              <button type="submit" className={s.claimBtn} disabled={!inputKey.trim() || submitting}>
                {submitting ? '正在验证…' : '进入管理页'}
                <Icon name="arrowRight" size={16} />
              </button>
            </form>
            <p className={s.dialogFoot}>密钥仅保存在你的设备里；遗失后需要重置数据目录里的密钥文件。</p>
          </>
        )}
      </div>
    </div>
  ) : null;

  return { beginStart, dialog, isOpen: stage !== null };
}
