'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { GlassBrand } from '@/components/glass/brand';
import { Icon } from '@/components/ui/icon';
import { toast } from '@/components/ui/form';
import g from '@/components/glass/glass.module.css';
import s from './home.module.css';

const FEATURES = [
  {
    key: 'modular',
    icon: 'lines' as const,
    no: '01',
    title: '模块化编辑',
    desc: '10 类内容模块，自由增删、排序与显隐，把简历搭成自己的结构。',
  },
  {
    key: 'paged',
    icon: 'file' as const,
    no: '02',
    title: 'A4 分页预览',
    desc: '实时按 A4 纸张排版，内容超过一页自动续页，每一页都是真正的 A4。',
  },
  {
    key: 'themes',
    icon: 'palette' as const,
    no: '03',
    title: '四主题 × 四版式',
    desc: '从编辑部到学术 CV，内容不变，气质随岗位而变。',
  },
  {
    key: 'publish',
    icon: 'sparkle' as const,
    no: '04',
    title: '展示页 · PDF',
    desc: '保存后即可在只读展示页查看当前版本，并下载排版好的 PDF。',
  },
] as const;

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

export function HomeLanding() {
  const router = useRouter();
  const [active, setActive] = useState(0);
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
      const res = await fetch('/api/auth/start', { method: 'POST', cache: 'no-store' });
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
    document.body.style.overflow = 'hidden';
    const timer = window.setTimeout(() => {
      if (stage === 'key') inputRef.current?.focus();
      else dialogRef.current?.focus();
    }, 40);
    return () => {
      document.body.style.overflow = oldOverflow;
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
      const res = await fetch('/api/auth/claim', {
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
      const res = await fetch('/api/auth/login', {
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

  return (
    <>
      <div className={s.shell} inert={stage !== null ? true : undefined} aria-hidden={stage !== null ? true : undefined}>
        <header className={g.nav}>
          <GlassBrand tag="RESUME STUDIO" />
          <button
            type="button"
            className={s.navStart}
            data-start-button
            onClick={(ev) => void beginStart(ev.currentTarget)}
          >
            <span>START</span>
            <Icon name="arrowRight" size={15} />
          </button>
        </header>

        <section className={s.hero} aria-labelledby="home-title">
          <div className={s.heroCopy}>
            <p className={g.eyebrow}>
              <span className={g.eyebrowDot} aria-hidden="true" />
              RESUMATE · 模块化简历工作台
            </p>
            <div className={s.heroBrand}>
              <span className={s.heroMark} aria-hidden="true">
                <Icon name="sparkle" size={28} strokeWidth={1.7} />
              </span>
              <span className={s.heroBrandName}>Resu<em>Mate</em></span>
            </div>
            <h1 id="home-title" className={s.title}>
              把经历写成一份
              <br />
              <span className={s.titleAccent}>值得投递的简历。</span>
            </h1>
            <p className={s.tagline}>
        ResuMate 把模块化编辑、A4 分页预览、只读展示页与 PDF 收进同一个安静的工作台。你专注内容，剩下的交给它。
            </p>
            <div className={s.heroActions}>
              <button
                type="button"
                className={s.startBtn}
                data-start-button
                onClick={(ev) => void beginStart(ev.currentTarget)}
              >
                <span>START</span>
                <span className={s.startArrow} aria-hidden="true">
                  <Icon name="arrowRight" size={18} />
                </span>
              </button>
              <span className={s.startNote}>
                <Icon name="lock" size={14} />
                使用唯一管理密钥进入
              </span>
            </div>
          </div>

          <div className={s.heroStage}>
            <div className={s.stageGlow} aria-hidden="true" />
            <div
              className={s.demoTilt}
              onPointerMove={(ev) => {
                if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
                const r = ev.currentTarget.getBoundingClientRect();
                const px = (ev.clientX - r.left) / r.width - 0.5;
                const py = (ev.clientY - r.top) / r.height - 0.5;
                ev.currentTarget.style.setProperty('--tilt-y', `${(px * 5).toFixed(2)}deg`);
                ev.currentTarget.style.setProperty('--tilt-x', `${(-py * 4).toFixed(2)}deg`);
              }}
              onPointerLeave={(ev) => {
                ev.currentTarget.style.removeProperty('--tilt-x');
                ev.currentTarget.style.removeProperty('--tilt-y');
              }}
            >
              <div className={s.demoPanel}>
                <div className={s.demoBar}>
                  <span className={s.demoDots} aria-hidden="true"><i /><i /><i /></span>
                  <span className={s.demoLabel}>LIVE WORKBENCH</span>
                  <span className={s.demoLive}><i />ONLINE</span>
                </div>
                <div className={s.demoBody} key={active} id="home-feature-panel" aria-live="polite">
                  {active === 0 && <ModularDemo />}
                  {active === 1 && <PagedDemo />}
                  {active === 2 && <ThemeDemo />}
                  {active === 3 && <PublishDemo />}
                </div>
              </div>
              <span className={`${s.floatChip} ${s.floatChipA}`} aria-hidden="true">A4 · AUTO PAGED</span>
              <span className={`${s.floatChip} ${s.floatChipB}`} aria-hidden="true">4 THEMES × 4 LAYOUTS</span>
            </div>
          </div>
        </section>

        <section className={s.features} aria-label="主要功能">
          <div className={s.featuresHead}>
            <span className={s.featuresKicker}>WHAT IT DOES</span>
            <span className={s.featuresHint}>点选看看 →</span>
          </div>
          <div className={s.featureGrid} role="group" aria-label="选择要预览的功能">
            {FEATURES.map((f, i) => (
              <button
                key={f.key}
                type="button"
                className={`${s.featureBtn} ${active === i ? s.featureBtnActive : ''}`}
                aria-pressed={active === i}
                aria-controls="home-feature-panel"
                onClick={() => setActive(i)}
                onMouseEnter={() => setActive(i)}
              >
                <span className={s.featureTop}>
                  <span className={s.featureIcon} aria-hidden="true"><Icon name={f.icon} size={17} /></span>
                  <span className={s.featureNo}>{f.no}</span>
                </span>
                <span className={s.featureTitle}>{f.title}</span>
                <span className={s.featureDesc}>{f.desc}</span>
              </button>
            ))}
          </div>
        </section>

        <p className={s.footer}>
          <span>ResuMate · 为认真写简历的人而作</span>
          <span className={s.footerTag}>WRITE · ARRANGE · PUBLISH</span>
        </p>
      </div>

      {stage && (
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
      )}
    </>
  );
}

/* ---------- 首屏右侧的四个小演示：纯展示，跟随下方功能按钮切换 ---------- */

function ModularDemo() {
  const rows = [
    { icon: 'user' as const, name: '个人信息', meta: '姓名 · 头衔 · 联系方式', on: true },
    { icon: 'briefcase' as const, name: '实习 / 工作经历', meta: '2 段 · 6 条要点', on: true },
    { icon: 'code' as const, name: '项目经历', meta: '3 个项目', on: true },
    { icon: 'zap' as const, name: '专业技能', meta: '3 组 · 11 项', on: false },
  ];
  return (
    <div className={s.modular} aria-hidden="true">
      <div className={s.demoKicker}>RESUME MODULES · 内容模块</div>
      <div className={s.moduleList}>
        {rows.map((r) => (
          <div key={r.name} className={`${s.moduleMock} ${r.on ? '' : s.moduleMockOff}`}>
            <span className={s.moduleMockIcon}><Icon name={r.icon} size={15} /></span>
            <span className={s.moduleMockText}><b>{r.name}</b><i>{r.meta}</i></span>
            <span className={s.moduleMockGrip} aria-hidden="true"><Icon name="grip" size={15} /></span>
          </div>
        ))}
      </div>
      <span className={s.moduleAdd}><Icon name="plus" size={13} />添加模块</span>
    </div>
  );
}

function PagedDemo() {
  return (
    <div className={s.paged} aria-hidden="true">
      <div className={s.demoKicker}>A4 PAPER PREVIEW · 实时分页</div>
      <div className={s.paperStack}>
        <div className={`${s.miniPaper} ${s.miniPaperBack}`}>
          <span className={s.miniKicker}>EXPERIENCE</span>
          <span className={s.miniName}>实习 / 工作经历</span>
          {[92, 78, 86, 64, 88, 72].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}
          <span className={s.miniKicker}>PROJECTS</span>
          {[90, 70, 82].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}
        </div>
        <div className={`${s.miniPaper} ${s.miniPaperFront}`}>
          <span className={s.miniAvatar}>R</span>
          <span className={s.miniKicker}>RESUME · 01</span>
          <b className={s.miniTitle}>你的名字</b>
          <i style={{ width: '62%' }} />
          <i style={{ width: '84%' }} />
          <span className={s.miniSplit}><i /><i /><i /></span>
          {[94, 88, 74, 90, 66].map((w, i) => <i key={i} style={{ width: `${w}%` }} />)}
        </div>
        <span className={s.pageChip}>01</span>
        <span className={`${s.pageChip} ${s.pageChipTwo}`}>02</span>
      </div>
      <span className={s.pagedBadge}>A4 · 210 × 297 mm <b>自动续页</b></span>
    </div>
  );
}

function ThemeDemo() {
  const themes = [
    { name: '编辑部', cls: s.swatchEditorial },
    { name: '午夜', cls: s.swatchMidnight },
    { name: '薄荷', cls: s.swatchMint },
    { name: '樱花', cls: s.swatchSakura },
  ];
  return (
    <div className={s.themes} aria-hidden="true">
      <div className={s.demoKicker}>PAPER LAYOUTS × THEMES · 外观</div>
      <div className={s.swatchGrid}>
        {themes.map((t, i) => (
          <div key={t.name} className={`${s.swatchCard} ${t.cls}`} style={{ '--d': `${i * 0.06}s` } as CSSProperties}>
            <span className={s.swatchTop}><i /><i /></span>
            <b>{t.name}</b>
            <i /><i /><i />
          </div>
        ))}
      </div>
      <div className={s.layoutRow}>
        {['校招蓝', '双栏经典', '极简单栏', '学术 CV'].map((x, i) => (
          <span key={x} className={i === 0 ? s.layoutOn : undefined}>{x}</span>
        ))}
      </div>
    </div>
  );
}

function PublishDemo() {
  return (
    <div className={s.publish} aria-hidden="true">
      <div className={s.demoKicker}>SHOWCASE & PDF · 交付</div>
      <div className={s.publishWindow}>
        <div className={s.publishChrome}><i /><i /><i /><span>resumate / r / you</span></div>
        <div className={s.publishHero}>
          <span className={s.publishAvatar}>R</span>
          <span><b>你的简历展示页</b><i>读取当前已保存的内容</i></span>
        </div>
        <div className={s.publishLines}><i /><i /><i /></div>
      </div>
      <div className={s.publishRow}>
        <span className={s.publishedPill}><i />已保存 · SYNCED</span>
        <span className={s.pdfChip}><Icon name="download" size={13} />简历.pdf</span>
      </div>
    </div>
  );
}
