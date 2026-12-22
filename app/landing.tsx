'use client';

import Image, { type StaticImageData } from 'next/image';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { GlassBackdrop } from '@/components/glass/backdrop';
import { useGlassPointer } from '@/components/glass/use-glass-pointer';
import { Icon, type IconName } from '@/components/ui/icon';
import { useStartGate } from './start-gate';
import g from '@/components/glass/glass.module.css';
import s from './landing.module.css';
import showcaseCampus from './home-shots/showcase-campus.webp';
import showcaseTwoColumn from './home-shots/showcase-two-column.webp';
import showcaseMinimal from './home-shots/showcase-minimal.webp';
import showcaseAcademic from './home-shots/showcase-academic.webp';
import editorShot from './home-shots/editor.webp';
import adminShot from './home-shots/admin.webp';

const PAGE_COUNT = 6;

const layoutPreviews: {
  id: string;
  name: string;
  en: string;
  image: StaticImageData;
  alt: string;
}[] = [
  {
    id: 'classic',
    name: '校招蓝',
    en: 'Campus',
    image: showcaseCampus,
    alt: '校招蓝版式对应的主题化展示页：编辑部主题的姓名首屏与简历 PDF 入口',
  },
  {
    id: 'twoColumn',
    name: '双栏经典',
    en: 'Two column',
    image: showcaseTwoColumn,
    alt: '双栏经典版式的只读展示页：左侧经历与右侧联系方式、技能栏',
  },
  {
    id: 'minimal',
    name: '极简单栏',
    en: 'Minimal',
    image: showcaseMinimal,
    alt: '极简单栏版式的只读展示页：留白、细线与简洁的小节标题',
  },
  {
    id: 'academic',
    name: '学术 CV',
    en: 'Academic',
    image: showcaseAcademic,
    alt: '学术 CV 版式的只读展示页：衬线字体与学术风格的小节标题',
  },
];

const viewChips: { icon: IconName; label: string }[] = [
  { icon: 'edit', label: '编辑预览' },
  { icon: 'eye', label: '只读展示' },
  { icon: 'file', label: 'A4 分页' },
  { icon: 'download', label: 'PDF 下载' },
];

const editorPoints: { icon: IconName; title: string; desc: string }[] = [
  { icon: 'lines', title: '模块自由编排', desc: '拖拽排序 · 随时显隐 · 重命名' },
  { icon: 'file', title: 'A4 分页预览', desc: '自动续页，与 PDF 同源' },
  { icon: 'edit', title: '通用富文本', desc: '加粗 · 列表 · 对齐 · 链接' },
  { icon: 'check', title: '简历体检', desc: '要点质量、必填项、链接逐项检查' },
];

const shipPoints: { icon: IconName; title: string; desc: string }[] = [
  { icon: 'check', title: '自动保存', desc: '800 ms 落库，保存即当前版' },
  { icon: 'download', title: '真 PDF', desc: '下载时按当前内容生成' },
  { icon: 'copy', title: '多份简历', desc: '搜索、排序、复制为新版本' },
  { icon: 'lock', title: '自托管', desc: '数据、图片与 PDF 都在自己的服务器' },
];

const enter = (order: number): CSSProperties => ({ transitionDelay: `${order * 70}ms` });

// 首屏复位要在浏览器绘制前完成；服务端渲染时退回 useEffect（避免 useLayoutEffect 的 SSR 警告）
const useSafeLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * 首页 · 一屏一页的产品展示。
 * - 每屏 100svh，CSS scroll-snap 按页吸附；滚轮、触控、键盘都能翻页
 * - 首次进入 / 刷新强制回到第一页（见 app/page.tsx 的前置 script 与本组件的 effect）
 * - 只有 JS 就绪后才启用「进入本屏再显影」的增强；无 JS / reduced-motion 下内容全部可见
 */
export function LandingPage() {
  const deckRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [enhanced, setEnhanced] = useState(false);
  const { beginStart, dialog, isOpen } = useStartGate();
  useGlassPointer(deckRef);

  const goToSlide = useCallback((index: number) => {
    const slide = deckRef.current?.querySelector<HTMLElement>(`[data-slide="${index}"]`);
    if (!slide) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    slide.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }, []);

  useSafeLayoutEffect(() => {
    const deck = deckRef.current;
    if (!deck) return;
    const root = document.documentElement;
    const previousRestoration = history.scrollRestoration;
    const previousSnap = root.style.scrollSnapType;
    const slides = Array.from(deck.querySelectorAll<HTMLElement>('[data-slide]'));

    history.scrollRestoration = 'manual';
    root.style.scrollSnapType = 'y mandatory';
    window.scrollTo(0, 0);
    // 通过 <Link> 回来时 Activity 会保留上次的 state；回到第一页时把当前页也归零
    setActive(0);

    // 焦点落在页面中央的那一屏就是当前页；一条屏缝上只可能有一屏命中
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const index = Number((entry.target as HTMLElement).dataset.slide);
          if (Number.isInteger(index) && index >= 0 && index < PAGE_COUNT) setActive(index);
        }
      },
      { rootMargin: '-49% 0px -49% 0px', threshold: 0 },
    );
    slides.forEach((slide) => observer.observe(slide));

    // 等这一帧滚回顶部后再开启动效，避免非当前页的内容闪现
    let raf = requestAnimationFrame(() => {
      raf = requestAnimationFrame(() => setEnhanced(true));
    });

    // 滚轮按页：原生 mandatory snap 下，一格滚轮（约 100px）越不过半屏，会弹回本页。
    // 这里把滚轮手势翻译成「上一页 / 下一页」；触控与键盘仍走原生滚动 + snap。
    // 触控板的惯性事件会持续到来：锁定到本次滚动结束（至少 620ms）且滚轮安静 220ms 后才解锁。
    let wheelAcc = 0;
    let wheelLocked = false;
    let wheelLockUntil = 0;
    let lastWheelAt = 0;
    let unlockTimer = 0;
    const WHEEL_THRESHOLD = 28;
    const WHEEL_QUIET = 220;
    const scheduleUnlock = (delay: number) => {
      window.clearTimeout(unlockTimer);
      unlockTimer = window.setTimeout(function checkUnlock() {
        const now = performance.now();
        const waitLock = wheelLockUntil - now;
        const waitQuiet = WHEEL_QUIET - (now - lastWheelAt);
        if (waitLock > 0 || waitQuiet > 0) {
          unlockTimer = window.setTimeout(checkUnlock, Math.max(waitLock, waitQuiet, 1));
          return;
        }
        wheelLocked = false;
        wheelAcc = 0;
      }, Math.max(delay, 1));
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.defaultPrevented) return;
      // START 弹层打开时不要替背景翻页（滚动锁由弹层负责）
      if (document.querySelector('[data-start-dialog]')) return;
      const scale = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
      const dx = event.deltaX * scale;
      const dy = event.deltaY * scale;
      if (dy === 0 || Math.abs(dx) > Math.abs(dy)) return;
      event.preventDefault();
      lastWheelAt = performance.now();
      if (wheelLocked) {
        scheduleUnlock(WHEEL_QUIET);
        return;
      }
      if (Math.sign(wheelAcc) !== Math.sign(dy)) wheelAcc = 0;
      wheelAcc += dy;
      if (Math.abs(wheelAcc) < WHEEL_THRESHOLD) return;
      const current = Math.round(window.scrollY / window.innerHeight);
      const target = Math.min(PAGE_COUNT - 1, Math.max(0, current + Math.sign(wheelAcc)));
      wheelAcc = 0;
      if (target === current) return;
      wheelLocked = true;
      wheelLockUntil = lastWheelAt + 620;
      scheduleUnlock(620);
      goToSlide(target);
    };
    window.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('wheel', onWheel);
      window.clearTimeout(unlockTimer);
      history.scrollRestoration = previousRestoration;
      root.style.scrollSnapType = previousSnap;
    };
  }, [goToSlide]);

  const jump = (event: MouseEvent<HTMLAnchorElement>, index: number) => {
    event.preventDefault();
    goToSlide(index);
  };

  const pageState = (index: number) => ({
    'data-slide': index,
    'data-active': active === index ? 'true' : undefined,
  });

  return (
    <div ref={deckRef} className={`${g.theme} ${s.page}`} data-home-deck="true" data-enhanced={enhanced ? 'true' : undefined}>
      <GlassBackdrop />

      <main className={s.deck} inert={isOpen ? true : undefined} aria-hidden={isOpen ? true : undefined}>
        {/* ───────────────── 第 1 页 · 封面 ───────────────── */}
        <section
          id="cover"
          className={`${s.slide} ${s.cover}`}
          aria-labelledby="cover-title"
          {...pageState(0)}
        >
          <div className={s.coverHalo} aria-hidden="true" />
          <div className={s.coverInner}>
            <div className={`${s.brandLockup} ${s.reveal}`} style={enter(0)}>
              <span className={s.brandMark} aria-hidden="true">
                <Icon name="sparkle" size={40} strokeWidth={1.7} />
              </span>
              <span className={s.brandWord}>
                Resu<em>Mate</em>
              </span>
            </div>

            <h1 id="cover-title" className={`${s.coverTitle} ${s.reveal}`} style={enter(1)}>
              把经历，<span className={s.accent}>写成作品。</span>
            </h1>

            <p className={`${s.coverDesc} ${s.reveal}`} style={enter(2)}>
              模块化简历工具。一份内容，A4 分页预览、只读展示页与 PDF 始终如一。
            </p>

            <div className={`${s.coverAction} ${s.reveal}`} style={enter(3)}>
              <button
                type="button"
                className={s.start}
                data-start-button
                aria-label="Start：使用管理密钥进入工作台"
                onClick={(event) => void beginStart(event.currentTarget)}
              >
                Start
                <span className={s.startArrow} aria-hidden="true">
                  <Icon name="arrowRight" size={18} />
                </span>
              </button>
            </div>
          </div>

          <a className={s.explore} href="#source" onClick={(event) => jump(event, 1)}>
            <span className={s.exploreText}>产品展示</span>
            <span className={s.exploreIcon} aria-hidden="true">
              <Icon name="chevronDown" size={16} />
            </span>
          </a>
        </section>

        {/* ───────────────── 第 2 页 · 一份内容，四种呈现 ───────────────── */}
        <section
          id="source"
          className={`${s.slide} ${s.split} ${s.source}`}
          aria-labelledby="source-title"
          {...pageState(1)}
        >
          <div className={s.copy}>
            <p className={`${s.kicker} ${s.reveal}`} style={enter(0)}>
              <span className={s.kickerIndex}>01</span>
              <span>ONE SOURCE · EVERY VIEW</span>
            </p>
            <h2 id="source-title" className={`${s.heading} ${s.reveal}`} style={enter(1)}>
              写一次，<span className={s.accent}>处处成立。</span>
            </h2>
            <p className={`${s.lede} ${s.reveal}`} style={enter(2)}>
              一份结构化内容，同时呈现为编辑预览、只读展示页、A4 分页预览与 PDF。内容与外观分离，改一处，每个视图都保持一致。
            </p>
            <ul className={`${s.viewChips} ${s.reveal}`} style={enter(3)}>
              {viewChips.map((chip) => (
                <li key={chip.label}>
                  <span className={s.chipIcon} aria-hidden="true">
                    <Icon name={chip.icon} size={15} />
                  </span>
                  {chip.label}
                </li>
              ))}
            </ul>
          </div>

          <div className={`${s.visual} ${s.sourceVisual} ${s.reveal}`} style={enter(2)}>
            <div className={s.visualGlow} aria-hidden="true" />
            <figure className={`${s.browser} ${s.browserSource}`}>
              <div className={s.browserBar} aria-hidden="true">
                <span className={s.dots}>
                  <i />
                  <i />
                  <i />
                </span>
                <span className={s.address}>resumate.me/r/kexin</span>
              </div>
              <div className={s.shotWrap}>
                <Image
                  src={showcaseCampus}
                  alt="ResuMate 展示页（HTML 网页版）：编辑部主题的姓名首屏与简历 PDF 下载入口"
                  className={s.shot}
                  sizes="(max-width: 900px) 92vw, 620px"
                  placeholder="blur"
                />
              </div>
            </figure>
            <div className={`${s.pdfFloat} ${s.floatCard}`} aria-hidden="true">
              <span className={s.pdfBadge}>PDF</span>
              <span className={s.floatText}>
                <strong>resume.pdf</strong>
                <small>A4 · 一键下载</small>
              </span>
            </div>
          </div>
        </section>

        {/* ───────────────── 第 3 页 · 模块化编辑器 ───────────────── */}
        <section
          id="editor"
          className={`${s.slide} ${s.split} ${s.visualFirst} ${s.editor}`}
          aria-labelledby="editor-title"
          {...pageState(2)}
        >
          <div className={`${s.copy} ${s.copyRight}`}>
            <p className={`${s.kicker} ${s.reveal}`} style={enter(0)}>
              <span className={s.kickerIndex}>02</span>
              <span>MODULAR EDITOR</span>
            </p>
            <h2 id="editor-title" className={`${s.heading} ${s.reveal}`} style={enter(1)}>
              像搭积木一样，<span className={s.accent}>写简历。</span>
            </h2>
            <p className={`${s.lede} ${s.reveal}`} style={enter(2)}>
              十类内容模块，按你的方式排布。改一个字，右侧 A4 分页预览即时更新；停笔 800 ms，自动保存。
            </p>
            <ul className={`${s.points} ${s.reveal}`} style={enter(3)}>
              {editorPoints.map((point) => (
                <li key={point.title} className={s.point}>
                  <span className={s.pointIcon} aria-hidden="true">
                    <Icon name={point.icon} size={18} />
                  </span>
                  <span className={s.pointText}>
                    <strong>{point.title}</strong>
                    <span>{point.desc}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${s.visual} ${s.editorVisual} ${s.reveal}`} style={enter(2)}>
            <div className={s.visualGlow} aria-hidden="true" />
            <figure className={`${s.browser} ${s.browserEditor}`}>
              <div className={s.browserBar} aria-hidden="true">
                <span className={s.dots}>
                  <i />
                  <i />
                  <i />
                </span>
                <span className={s.address}>resumate.me/edit</span>
              </div>
              <div className={s.shotWrap}>
                <Image
                  src={editorShot}
                  alt="ResuMate 编辑器：左侧模块导航与体检入口、中间编辑表单、右侧 A4 分页预览"
                  className={s.shot}
                  sizes="(max-width: 900px) 94vw, 640px"
                  placeholder="blur"
                />
              </div>
            </figure>
            <span className={`${s.floatingPill} ${s.autosavePill}`} aria-hidden="true">
              <i className={s.okDot} />
              自动保存 · 800 ms
            </span>
          </div>
        </section>

        {/* ───────────────── 第 4 页 · 版式与主题 ───────────────── */}
        <section
          id="showcase"
          className={`${s.slide} ${s.split} ${s.showcase}`}
          aria-labelledby="showcase-title"
          {...pageState(3)}
        >
          <div className={s.copy}>
            <p className={`${s.kicker} ${s.reveal}`} style={enter(0)}>
              <span className={s.kickerIndex}>03</span>
              <span>LAYOUTS &amp; THEMES</span>
            </p>
            <h2 id="showcase-title" className={`${s.heading} ${s.reveal}`} style={enter(1)}>
              同一份内容，<span className={s.accent}>不同的气质。</span>
            </h2>
            <p className={`${s.lede} ${s.reveal}`} style={enter(2)}>
              校招蓝、双栏经典、极简单栏、学术 CV 四套纸面版式，按场景切换；展示页统一为主题化网页，可搭配编辑部、午夜、薄荷、樱花四套主题。
            </p>
            <p className={`${s.layoutLine} ${s.reveal}`} style={enter(3)}>
              <span className={s.layoutLabel}>四套主题</span>
              编辑部 <i>/</i> 午夜 <i>/</i> 薄荷 <i>/</i> 樱花
            </p>
          </div>

          <div className={`${s.visual} ${s.themeGrid} ${s.reveal}`} style={enter(2)}>
            {layoutPreviews.map((layout) => (
              <figure key={layout.id} className={`${s.themeCard} ${s[`tone_${layout.id}`]}`}>
                <div className={s.themeShot}>
                  <Image
                    src={layout.image}
                    alt={layout.alt}
                    className={s.shot}
                    sizes="(max-width: 900px) 43vw, 286px"
                    placeholder="blur"
                  />
                </div>
                <figcaption className={s.themeCaption}>
                  <span className={s.themeSwatch} aria-hidden="true" />
                  <strong>{layout.name}</strong>
                  <span className={s.themeEn}>{layout.en}</span>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* ───────────────── 第 5 页 · 自动保存、PDF 与后台 ───────────────── */}
        <section
          id="publish"
          className={`${s.slide} ${s.split} ${s.visualFirst} ${s.ship}`}
          aria-labelledby="ship-title"
          {...pageState(4)}
        >
          <div className={`${s.copy} ${s.copyRight}`}>
            <p className={`${s.kicker} ${s.reveal}`} style={enter(0)}>
              <span className={s.kickerIndex}>04</span>
              <span>AUTOSAVE &amp; OWN</span>
            </p>
            <h2 id="ship-title" className={`${s.heading} ${s.reveal}`} style={enter(1)}>
              存下来，<span className={s.accent}>就是成品。</span>
            </h2>
            <p className={`${s.lede} ${s.reveal}`} style={enter(2)}>
              不再有草稿与发布两态：保存的内容就是只读展示页与 PDF 读取的当前版本。每次下载都按当前内容生成 A4 PDF，多份简历各管各的版本。
            </p>
            <ul className={`${s.shipGrid} ${s.reveal}`} style={enter(3)}>
              {shipPoints.map((point) => (
                <li key={point.title} className={s.shipItem}>
                  <span className={s.shipIcon} aria-hidden="true">
                    <Icon name={point.icon} size={16} />
                  </span>
                  <span className={s.shipText}>
                    <strong>{point.title}</strong>
                    <span>{point.desc}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className={`${s.visual} ${s.adminVisual} ${s.reveal}`} style={enter(2)}>
            <div className={s.visualGlow} aria-hidden="true" />
            <figure className={`${s.browser} ${s.browserAdmin}`}>
              <div className={s.browserBar} aria-hidden="true">
                <span className={s.dots}>
                  <i />
                  <i />
                  <i />
                </span>
                <span className={s.address}>resumate.me/admin</span>
              </div>
              <div className={s.shotWrap}>
                <Image
                  src={adminShot}
                  alt="ResuMate 后台：简历管理列表，包含搜索、排序与新建入口"
                  className={s.shot}
                  sizes="(max-width: 900px) 94vw, 640px"
                  placeholder="blur"
                />
              </div>
            </figure>
            <div className={`${s.pdfFloat} ${s.floatCard} ${s.pdfFloatAdmin}`} aria-hidden="true">
              <span className={s.pdfBadge}>PDF</span>
              <span className={s.floatText}>
                <strong>resume.pdf</strong>
                <small>按需生成 · 直接下载</small>
              </span>
            </div>
          </div>
        </section>

        {/* ───────────────── 第 6 页 · 收尾 ───────────────── */}
        <section
          id="start"
          className={`${s.slide} ${s.finale}`}
          aria-labelledby="finale-title"
          {...pageState(5)}
        >
          <div className={s.finaleInner}>
            <span className={`${s.finaleMark} ${s.reveal}`} aria-hidden="true" style={enter(0)}>
              <Icon name="sparkle" size={24} strokeWidth={1.7} />
            </span>
            <p className={`${s.kicker} ${s.finaleKicker} ${s.reveal}`} style={enter(0)}>
              READY WHEN YOU ARE
            </p>
            <h2 id="finale-title" className={`${s.finaleTitle} ${s.reveal}`} style={enter(1)}>
              下一份简历，<span className={s.accent}>从 Start 开始。</span>
            </h2>
            <p className={`${s.finaleDesc} ${s.reveal}`} style={enter(2)}>
              自托管、单用户；首次进入会引导你保存唯一的管理密钥。你的内容、图片与 PDF 都留在自己的服务器上。
            </p>
            <div className={`${s.finaleActions} ${s.reveal}`} style={enter(3)}>
              <button
                type="button"
                className={s.start}
                data-start-button
                onClick={(event) => void beginStart(event.currentTarget)}
              >
                进入工作台
                <span className={s.startArrow} aria-hidden="true">
                  <Icon name="arrowRight" size={18} />
                </span>
              </button>
              <button type="button" className={s.secondaryAction} onClick={() => goToSlide(1)}>
                再看一次产品展示
                <Icon name="chevronDown" size={16} />
              </button>
            </div>
          </div>

          <div className={s.finaleFoot}>
            <a className={s.toTop} href="#cover" onClick={(event) => jump(event, 0)}>
              <Icon name="up" size={14} />
              回到第一页
            </a>
            <span>ResuMate · 一份内容，处处成立</span>
          </div>
        </section>
      </main>
      {dialog}
    </div>
  );
}
