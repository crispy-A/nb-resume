'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react';
import s from './showcase.module.css';
import { Icon } from '@/components/ui/icon';
import { CampusShowcase } from './campus-showcase';
import { toBlocks, THEMES, type Block, type Entry } from '@/lib/resume/render';
import type { ModuleType, Resume, ThemeId } from '@/lib/resume/schema';
import { typographyCssVars } from '@/lib/resume/typography';
import { richTextToPlainText } from '@/lib/resume/rich-text';
import { RichTextView } from '@/components/resume/rich-text-view';

/** 各模块在展示页上的英文小标签 */
const SECTION_LABEL: Partial<Record<ModuleType, string>> = {
  education: 'Education',
  experience: 'Experience',
  projects: 'Projects',
  skills: 'Skills',
  credentials: 'Credentials',
  languages: 'Languages',
  about: 'About',
  portfolio: 'Portfolio',
  custom: 'More',
};

type SectionBlock = Exclude<Block, { kind: 'basics' }>;

/** 双栏版式把这几类模块放到右侧栏（与纸面 Sheet 的规则一致） */
const RAIL_TYPES = new Set<string>(['skills', 'credentials', 'languages']);

const isSectionBlock = (b: Block): b is SectionBlock => b.kind !== 'basics';

/** 条目被必填过滤掉后可能为空，空区块不渲染、不进 TOC */
function hasContent(b: SectionBlock): boolean {
  if (b.kind === 'about') return !!(b.body || b.traits.length > 0);
  if (b.kind === 'skills') return b.groups.length > 0;
  return b.entries.length > 0;
}

/** 「展示页精选」的条目排在前面（项目与经历共用同一语义） */
function featuredFirst(entries: Entry[]): Entry[] {
  const featured = entries.filter((e) => e.featured);
  return featured.length > 0 && featured.length < entries.length ? [...featured, ...entries.filter((e) => !e.featured)] : entries;
}

/** 校招蓝（classic）是固定纸面版式，展示页直接复用分页纸面；其余版式继续主题化展示页。 */
export function Showcase({ resume }: { resume: Resume }) {
  if (resume.layout === 'classic') return <CampusShowcase resume={resume} />;
  return <ThemedShowcase resume={resume} />;
}

function ThemedShowcase({ resume }: { resume: Resume }) {
  const blocks = useMemo(() => toBlocks(resume.content), [resume.content]);
  const basics = blocks.find((b) => b.kind === 'basics');
  // 除 basics 外按编辑器里的模块顺序渲染，标题用模块自己的标题
  const sections = blocks.filter(isSectionBlock).filter(hasContent);
  const projects = sections.find((b) => b.kind === 'entries' && b.moduleType === 'projects');

  const [theme, setTheme] = useState<ThemeId>(resume.theme);
  // 根节点带 data-theme：首屏（SSR 的 HTML）就按简历主题渲染，不必等水合后才换肤；
  // <html> 上的主题仍在 effect 里同步，让 body 背景等页面外的部分跟着变
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  // 版式与纸面共用同一套分区规则：双栏时技能 / 证书 / 语言进右侧栏，章节导航让位给侧栏
  const twoColumn = resume.layout === 'twoColumn';
  const railSections = twoColumn ? sections.filter((b) => RAIL_TYPES.has(b.moduleType)) : [];
  const mainSections = twoColumn ? sections.filter((b) => !RAIL_TYPES.has(b.moduleType)) : sections;

  return (
    <div className={s.page} data-theme={theme} data-layout={resume.layout} style={typographyCssVars(resume.typography)}>
      <ProgressBar />
      <Toolbar theme={theme} onTheme={setTheme} />
      {!twoColumn && <Toc items={sections.map((b) => ({ id: b.moduleId, label: b.title }))} />}
      <Animations />
      <div className={s.wrap}>
        {basics?.kind === 'basics' && <Hero basics={basics} pdfUrl={`/r/${resume.slug}/resume.pdf`} projectsId={projects?.moduleId} />}
        {twoColumn ? (
          <div className={s.twoCol}>
            <main>
              {mainSections.map((b) => (
                <SectionView key={b.moduleId} block={b} />
              ))}
            </main>
            <aside className={s.sideRail}>
              {basics?.kind === 'basics' && <ContactRail basics={basics} />}
              {railSections.map((b) => (
                <SectionView key={b.moduleId} block={b} />
              ))}
            </aside>
          </div>
        ) : (
          <main>
            {sections.map((b) => (
              <SectionView key={b.moduleId} block={b} />
            ))}
          </main>
        )}
        {basics?.kind === 'basics' && <Footer basics={basics} />}
      </div>
    </div>
  );
}

/** 双栏版式的右侧联系方式卡片 */
function ContactRail({ basics }: { basics: Extract<Block, { kind: 'basics' }> }) {
  const links = basics.links.filter((l) => l.url);
  if (!basics.location && !basics.email && !basics.phone && links.length === 0) return null;
  return (
    <div className={s.railCard}>
      <div className={s.railTitle}>联系方式</div>
      {basics.location && <span>{basics.location}</span>}
      {basics.email && <a href={`mailto:${basics.email}`}>{basics.email}</a>}
      {basics.phone && <a href={`tel:${basics.phone}`}>{basics.phone}</a>}
      {links.map((l, i) => (
        <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">{l.label || l.url.replace(/^https?:\/\//, '')} ↗</a>
      ))}
    </div>
  );
}

/* ---------- 工具条 ---------- */
function Toolbar({ theme, onTheme }: { theme: ThemeId; onTheme: (t: ThemeId) => void }) {
  return (
    <div className={s.toolbar} role="toolbar" aria-label="页面工具">
      {/* 主题切换是查看偏好：收进「样式」次级菜单，不与下载 / 联系处在同一视觉层级（文档 9.3 行动优先级） */}
      <details className={s.styleMenu} data-style-menu>
        <summary className={s.styleSummary} aria-label="切换页面样式">样式</summary>
        <div className={s.stylePanel} role="group" aria-label="页面主题">
          {THEMES.map((t) => (
            <button
              key={t.id}
              type="button"
              className={s.styleOption}
              onClick={(ev) => {
                onTheme(t.id);
                ev.currentTarget.closest('details')?.removeAttribute('open');
              }}
              aria-label={`切换到 ${t.name}主题`}
              aria-pressed={theme === t.id}
            >
              <span className={s.themeDot} style={{ background: `linear-gradient(135deg, ${t.swatches[0]} 50%, ${t.swatches[1]} 50%)` }} aria-hidden="true" />
              {t.name}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}

function Toc({ items }: { items: { id: string; label: string }[] }) {
  return (
    <nav className={s.toc} aria-label="章节导航">
      {items.map((it) => (
        <a key={it.id} href={`#${it.id}`} data-toc={it.id}>
          <span>{it.label}</span>
          <i />
        </a>
      ))}
    </nav>
  );
}

/* ---------- 阅读进度 ---------- */
function ProgressBar() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      if (ref.current) ref.current.style.transform = `scaleX(${h.scrollTop / Math.max(1, h.scrollHeight - h.clientHeight)})`;
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return <div ref={ref} className={s.progress} aria-hidden="true" />;
}

/* ---------- Hero ---------- */
interface HeroProps {
  basics: Extract<Block, { kind: 'basics' }>;
  /** 当前简历的 PDF 直链 */
  pdfUrl?: string;
  projectsId?: string;
}

function Hero({ basics, pdfUrl, projectsId }: HeroProps) {
  const chars = Array.from(basics.name);
  const titles = basics.headlines.length > 0 ? basics.headlines : [basics.headline].filter(Boolean);
  return (
    <header className={s.hero} id="top">
      <div>
        <div className={s.heroMeta}>
          {basics.openToWork && (
            <span className={s.status}><i />对外开放机会</span>
          )}
          {basics.location && <span>{basics.location}</span>}
        </div>
        <h1 className={s.heroName} aria-label={basics.name}>
          {chars.map((c, i) => (
            <span key={i}><b>{c}</b></span>
          ))}
        </h1>
        {/* 打字的视觉层只做增强（对读屏隐藏）；无障碍层始终是完整静态的职位列表，不再用 aria-live 反复播报 */}
        <p className={s.heroTitle}>
          <span className={s.srOnly}>{titles.join(' · ')}</span>
          <span className={s.heroTitleVisual} aria-hidden="true">
            <Typewriter items={titles} />
            <span className={s.cursor} aria-hidden="true" />
          </span>
        </p>
        {basics.summary && <p className={s.heroSummary}>{basics.summary}</p>}
        {/* 行动优先级（文档 9.3）：下载 PDF > 联系我 > 查看项目；主题切换已收进右上角「样式」菜单 */}
        <div className={s.heroActions}>
          {pdfUrl && (
            <a className={`${s.btn} ${s.btnPrimary}`} href={pdfUrl} target="_blank" rel="noopener noreferrer">
              <Icon name="download" size={16} />
              简历 PDF
            </a>
          )}
          {basics.email && <a className={s.btn} href={`mailto:${basics.email}`}>联系我</a>}
          {projectsId && <a className={s.btn} href={`#${projectsId}`}>看项目</a>}
        </div>
      </div>
      <div className={s.portrait}>
        <div className={s.portraitGlow} aria-hidden="true" />
        <div className={s.portraitFrame}>
          <div className={s.portraitImg}>
            {basics.avatarUrl ? <img src={basics.avatarUrl} alt={basics.name} /> : basics.name.slice(0, 2)}
          </div>
        </div>
        <div className={s.portraitCard}>
          <b>{basics.headline.split('·')[0].trim() || basics.name}</b>
          {basics.location && <>{basics.location}</>}
          {basics.location && basics.openToWork && <br />}
          {basics.openToWork && <>对外开放机会</>}
        </div>
      </div>
    </header>
  );
}

function Typewriter({ items }: { items: string[] }) {
  const [text, setText] = useState(items[0] ?? '');
  useEffect(() => {
    if (items.length <= 1) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let i = 0, ci = items[0]?.length ?? 0, deleting = true;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const t = items[i];
      ci += deleting ? -1 : 1;
      setText(t.slice(0, ci));
      let wait = deleting ? 28 : 55;
      if (!deleting && ci === t.length) { wait = 1800; deleting = true; }
      else if (deleting && ci === 0) { deleting = false; i = (i + 1) % items.length; wait = 300; }
      timer = setTimeout(tick, wait);
    };
    timer = setTimeout(tick, 1500);
    return () => clearTimeout(timer);
  }, [items]);
  return <>{text}</>;
}

/* ---------- 区块外壳：标题跟随模块标题，顺序跟随编辑器 ---------- */
function SectionView({ block }: { block: SectionBlock }) {
  const label = SECTION_LABEL[block.moduleType] ?? 'More';
  let body: ReactNode = null;
  if (block.kind === 'about') {
    body = (
      <>
        {block.body && <p className={s.aboutBody}>{block.body}</p>}
        {block.traits.length > 0 && (
          <div className={s.aboutTraits}>
            {block.traits.map((t, i) => <span key={i}>{t}</span>)}
          </div>
        )}
      </>
    );
  } else if (block.kind === 'skills') {
    body = (
      <div className={s.skills}>
        {block.groups.map((g) => (
          <StaggerGroup key={g.id} className={s.skillGroup}>
            <h3>{g.name}</h3>
            <ul>
              {g.skills.map((sk, i) => (
                <li key={i} style={{ '--i': i } as CSSProperties}>
                  <b>{sk.name}</b>
                  {sk.note && <i>{sk.note}</i>}
                  {block.showLevels && sk.level && <i> {'★'.repeat(sk.level)}</i>}
                </li>
              ))}
            </ul>
          </StaggerGroup>
        ))}
      </div>
    );
  } else if (block.moduleType === 'projects') {
    body = <ProjectCarousel title={block.title} entries={featuredFirst(block.entries)} />;
  } else if (block.moduleType === 'experience') {
    body = <Timeline entries={featuredFirst(block.entries)} />;
  } else if (block.moduleType === 'portfolio') {
    body = (
      <div className={s.portfolioGrid}>
        {block.entries.map((p) => (
          <a key={p.id} className={s.portfolioItem} href={p.links?.[0]?.url || '#'} target="_blank" rel="noopener noreferrer">
            {p.coverUrl ? <img src={p.coverUrl} alt={p.primary} loading="lazy" /> : <div className={s.coverFallback}><b>{p.primary.slice(0, 2)}</b></div>}
            <span className={s.portfolioLabel}>{p.primary}</span>
          </a>
        ))}
      </div>
    );
  } else {
    body = (
      <div className={s.rows}>
        {block.entries.map((e) => <Row key={e.id} entry={e} />)}
      </div>
    );
  }
  return (
    <Section id={block.moduleId} label={label} title={block.title}>
      {body}
    </Section>
  );
}

function Section({ id, label, title, children }: { id: string; label: string; title: string; children: ReactNode }) {
  return (
    <section className={s.section} id={id}>
      <div className={`${s.sectionHead} ${s.reveal}`}>
        <div className={s.sectionLabel}>{label}</div>
        <div>
          <h2 className={s.sectionTitle}>{title}</h2>
        </div>
      </div>
      {children}
    </section>
  );
}

/** 进入视口后给子元素加 .in（技能项的逐个浮现） */
function StaggerGroup({ children, className }: { children: ReactNode; className: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { setInView(true); io.disconnect(); } }), { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={`${className} ${inView ? s.in : ''}`}>
      {children}
    </div>
  );
}

/* ============================================================
   项目展示
   - 桌面端（>760）：卡片轮播，中间卡片最大最亮，两侧缩小变淡；手动切换（方向键 / 按钮 / 圆点），不再自动轮播
   - 移动端（≤760）：同一批数据的垂直列表（CSS 切换，SSR 就能读到完整摘要），「查看详情」打开同一份详情面板
   - 详情面板：点击卡片 / 查看详情在原位展开（role=dialog aria-modal），Esc / 点击外部收起，关闭后焦点回到触发元素
   ============================================================ */

function ProjectCarousel({ title, entries }: { title: string; entries: Entry[] }) {
  const [active, setActive] = useState(0);
  const [detail, setDetail] = useState(false);
  const restoreFocus = useRef(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const detailRef = useRef<HTMLDivElement>(null);
  const current = entries[active] ?? entries[0];

  const go = (delta: number) => setActive((i) => (i + delta + entries.length) % entries.length);
  const openDetail = (index: number) => {
    setActive(index);
    setDetail(true);
  };
  const closeDetail = () => {
    restoreFocus.current = true;
    setDetail(false);
  };

  // 关闭详情后把焦点还给触发它的元素（桌面卡片或移动端列表里的「查看详情」）
  useEffect(() => {
    if (detail || !restoreFocus.current) return;
    restoreFocus.current = false;
    const candidates = rootRef.current?.querySelectorAll<HTMLElement>(`[data-card="${active}"], [data-project-open="${active}"]`) ?? [];
    for (const el of candidates) {
      if (el.getBoundingClientRect().width > 0) {
        el.focus();
        break;
      }
    }
  }, [detail, active]);

  // 展开详情：把面板滚进视口（移动端从列表底部打开时面板可能在上方视口外；注意页面缩短后
  // 浏览器会钳制 scrollY，所以按 rect 用 scrollBy 往回滚一点而不是 scrollIntoView）、焦点进入关闭按钮；点击面板外关闭
  useEffect(() => {
    if (!detail) return;
    const el = detailRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const margin = 12;
      if (r.top < margin) {
        window.scrollBy({ top: r.top - margin, behavior: 'auto' });
      } else if (r.bottom > window.innerHeight - margin) {
        window.scrollBy({ top: Math.min(r.bottom - window.innerHeight + margin, r.top - margin), behavior: 'auto' });
      }
    }
    closeRef.current?.focus({ preventScroll: true });
    const onDoc = (e: MouseEvent) => {
      if (detailRef.current && !detailRef.current.contains(e.target as Node)) closeDetail();
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [detail]);

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (detail) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeDetail();
      } else if (e.key === 'Tab') {
        // 焦点不跑出详情面板（文档 11.1）
        const list = Array.from(detailRef.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? []);
        if (list.length === 0) return;
        const first = list[0];
        const last = list[list.length - 1];
        const cur = document.activeElement;
        if (e.shiftKey && (cur === first || cur === detailRef.current)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && cur === last) {
          e.preventDefault();
          first.focus();
        }
      }
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      go(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      go(1);
    }
  };

  if (entries.length === 0) return null;

  return (
    <div ref={rootRef} className={s.projectWrap} onKeyDown={onKey}>
      {detail ? (
        <div
          ref={detailRef}
          className={`${s.detail} ${current.coverUrl ? '' : s.detailNoCover}`}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-label={`${current.primary} 详情`}
          onBlur={(e) => {
            // 焦点离开面板才收起；点面板内的文字 relatedTarget 为 null，不算离开
            const next = e.relatedTarget as Node | null;
            if (next && !e.currentTarget.contains(next)) closeDetail();
          }}
        >
          <button ref={closeRef} type="button" className={s.detailClose} onClick={closeDetail} aria-label="收起详情">
            <Icon name="x" size={16} />
          </button>
          {current.coverUrl && (
            <div className={s.detailCover}>
              <img src={current.coverUrl} alt="" />
            </div>
          )}
          <div className={s.detailBody}>
            <div className={s.detailMeta}>
              {current.period && <span className={s.year}>{current.period}</span>}
              {current.secondary && <span className={s.role}>{current.secondary}</span>}
              {current.department && <span className={s.role}>{current.department}</span>}
              {current.location && <span className={s.role}>{current.location}</span>}
            </div>
            <h3 className={s.detailName}>{current.primary}</h3>
            {current.detail ? (
              <RichTextView html={current.detail} className={s.richDetail} />
            ) : current.summary && <p className={s.detailDesc}>{current.summary}</p>}
            {current.submoduleMode && current.subprojects && current.subprojects.length > 0 && (
              <div className={s.subprojects}>
                {current.subprojects.map((sp) => (
                  <div key={sp.id} className={s.subproject}>
                    <div className={s.subHead}>
                      <span className={s.subName}>{sp.name}</span>
                      {sp.role && <span className={s.subRole}>{sp.role}</span>}
                      {sp.links.map((l, i) => (
                        <a key={i} className={s.subLink} href={l.url} target="_blank" rel="noopener noreferrer">
                          {l.label || l.url.replace(/^https?:\/\//, '')}
                          <Icon name="external" size={12} />
                        </a>
                      ))}
                    </div>
                    {!sp.detail && sp.tags.length > 0 && (
                      <div className={s.tlTags}>
                        {sp.tags.map((t, i) => <span key={i}>{t}</span>)}
                      </div>
                    )}
                    {sp.detail ? (
                      <RichTextView html={sp.detail} className={s.richDetail} />
                    ) : sp.bullets.length > 0 && (
                      <ul>
                        {sp.bullets.map((b, i) => <li key={i}>{b}</li>)}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!current.detail && current.tags.length > 0 && (
              <div className={s.stack}>
                {current.tags.map((t, i) => <span key={i}>{t}</span>)}
              </div>
            )}
            {!current.detail && current.links && current.links.length > 0 && (
              <div className={s.detailLinks}>
                {current.links.map((l, i) => (
                  <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">
                    {l.label || l.url.replace(/^https?:\/\//, '')}
                    <Icon name="external" size={12} />
                  </a>
                ))}
              </div>
            )}
            <div className={s.detailNav}>
              <button type="button" className={s.navBtn} onClick={() => go(-1)} aria-label="上一个项目">
                <Icon name="chevronUp" size={16} style={{ transform: 'rotate(-90deg)' }} />
              </button>
              <span className={s.carouselCount}>{active + 1} / {entries.length}</span>
              <button type="button" className={s.navBtn} onClick={() => go(1)} aria-label="下一个项目">
                <Icon name="chevronDown" size={16} style={{ transform: 'rotate(-90deg)' }} />
              </button>
              <span className={s.detailHint}>Esc 或点击外部收起</span>
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className={s.carousel} role="region" aria-roledescription="轮播" aria-label={title} tabIndex={0}>
          <div className={s.carouselViewport}>
            <div className={s.carouselTrack} style={{ '--i': active } as CSSProperties}>
              {entries.map((p, i) => {
                const d = Math.abs(i - active);
                const cls = [s.card, d === 0 && s.cardActive, d === 1 && s.cardNear, d >= 2 && s.cardFar].filter(Boolean).join(' ');
                return (
                  <button
                    key={p.id}
                    type="button"
                    data-card={i}
                    className={cls}
                    onClick={() => (i === active ? openDetail(i) : setActive(i))}
                    aria-current={i === active ? 'true' : undefined}
                    aria-label={`${i === active ? '查看详情：' : ''}${p.primary}`}
                  >
                    <div className={s.cover}>
                      {p.coverUrl ? <img src={p.coverUrl} alt="" loading="lazy" /> : <div className={s.coverFallback}><b>{p.primary.slice(0, 2)}</b></div>}
                    </div>
                    <div className={s.cardBody}>
                      <div className={s.cardTop}>
                        {p.period && <span className={s.year}>{p.period}</span>}
                        {p.secondary && <span className={s.role}>{p.secondary}</span>}
                      </div>
                      <span className={s.name}>{p.primary}</span>
                      {p.detail ? (
                        <span className={s.desc}>{richTextToPlainText(p.detail).slice(0, 110)}</span>
                      ) : p.summary && <span className={s.desc}>{p.summary}</span>}
                      {p.submoduleMode && p.subprojects && p.subprojects.length > 0 && (
                        <span className={s.cardSubs}>
                          {p.subprojects.map((sp) => <span key={sp.id}>{sp.name}</span>)}
                        </span>
                      )}
                      {!p.detail && p.tags.length > 0 && (
                        <span className={s.stack}>
                          {p.tags.slice(0, 6).map((t, k) => <span key={k}>{t}</span>)}
                        </span>
                      )}
                      {i === active && (
                        <span className={s.cardCta}>点击查看详情<Icon name="chevronDown" size={14} /></span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          <div className={s.carouselFoot}>
            <button type="button" className={s.navBtn} onClick={() => go(-1)} aria-label="上一个项目">
              <Icon name="chevronUp" size={16} style={{ transform: 'rotate(-90deg)' }} />
            </button>
            <div className={s.dots}>
              {entries.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  aria-label={`第 ${i + 1} 个：${p.primary}`}
                  aria-current={i === active ? 'true' : undefined}
                  className={`${s.dot} ${i === active ? s.dotActive : ''}`}
                  onClick={() => setActive(i)}
                />
              ))}
            </div>
            <button type="button" className={s.navBtn} onClick={() => go(1)} aria-label="下一个项目">
              <Icon name="chevronDown" size={16} style={{ transform: 'rotate(-90deg)' }} />
            </button>
          </div>
          </div>
          {/* 移动端线性降级：同一批项目的垂直列表，摘要 / 标签全在 DOM 里，轮播不是唯一入口 */}
          <ul className={s.projectList} data-project-list aria-label={`${title}（列表）`}>
            {entries.map((p, i) => (
              <li key={p.id} className={s.projectItem}>
                {(p.period || p.secondary) && (
                  <div className={s.projectItemMeta}>
                    {p.period && <span className={s.year}>{p.period}</span>}
                    {p.secondary && <span className={s.role}>{p.secondary}</span>}
                  </div>
                )}
                <h3 className={s.projectItemName}>{p.primary}</h3>
                {p.detail ? (
                  <div className={s.projectItemDesc}><RichTextView html={p.detail} className={s.richDetail} /></div>
                ) : p.summary && <p className={s.projectItemDesc}>{p.summary}</p>}
                {p.submoduleMode && p.subprojects && p.subprojects.length > 0 && (
                  <div className={s.cardSubs}>
                    {p.subprojects.map((sp) => <span key={sp.id}>{sp.name}</span>)}
                  </div>
                )}
                {!p.detail && p.tags.length > 0 && (
                  <div className={s.projectItemTags}>
                    {p.tags.map((t, k) => <span key={k}>{t}</span>)}
                  </div>
                )}
                <button
                  type="button"
                  className={s.projectItemBtn}
                  data-project-open={i}
                  onClick={() => openDetail(i)}
                  aria-label={`查看详情：${p.primary}`}
                >
                  查看详情
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

/* ---------- 时间轴 ---------- */
function Timeline({ entries }: { entries: Entry[] }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState<Set<string>>(new Set());

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    let raf = 0;
    const update = () => {
      const r = wrap.getBoundingClientRect();
      const vh = window.innerHeight;
      const passed = Math.min(Math.max(vh * 0.55 - r.top, 0), r.height);
      if (barRef.current) barRef.current.style.height = `${passed}px`;
      const next = new Set<string>();
      wrap.querySelectorAll<HTMLElement>('[data-entry]').forEach((el) => {
        if (el.getBoundingClientRect().top < vh * 0.55) next.add(el.dataset.entry!);
      });
      // 每帧滚动都会进来，集合没变就不要触发重渲染
      setLit((prev) => {
        if (prev.size === next.size && [...next].every((x) => prev.has(x))) return prev;
        return next;
      });
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div className={s.timeline} ref={wrapRef}>
      <div className={s.timelineProgress} ref={barRef} />
      {entries.map((e) => {
        const meta = [e.secondary, e.department, e.location].filter(Boolean).join(' · ');
        return (
          <div key={e.id} data-entry={e.id} className={`${s.tlItem} ${lit.has(e.id) ? s.lit : ''} ${s.reveal} ${lit.has(e.id) ? s.revealIn : ''}`}>
            <span className={s.tlDot} />
            <div className={s.tlHead}>
              <span className={s.tlOrg}>{e.primary}</span>
              {meta && <span className={s.tlRole}>{meta}</span>}
              {e.period && <span className={s.tlTime}>{e.period}</span>}
            </div>
            {e.detail ? (
              <RichTextView html={e.detail} className={s.richDetail} />
            ) : e.bullets.length > 0 && (
              <ul>
                {e.bullets.map((b, i) => <li key={i}>{b}</li>)}
              </ul>
            )}
            {e.submoduleMode && e.subprojects && e.subprojects.length > 0 && (
              <div className={s.subprojects}>
                {e.subprojects.map((sp) => (
                  <div key={sp.id} className={s.subproject}>
                    <div className={s.subHead}>
                      <span className={s.subName}>{sp.name}</span>
                      {sp.role && <span className={s.subRole}>{sp.role}</span>}
                    </div>
                    {sp.detail ? (
                      <RichTextView html={sp.detail} className={s.richDetail} />
                    ) : (
                      <>
                        {sp.tags.length > 0 && (
                          <div className={s.tlTags}>
                            {sp.tags.map((t, i) => <span key={i}>{t}</span>)}
                          </div>
                        )}
                        {sp.bullets.length > 0 && (
                          <ul>
                            {sp.bullets.map((b, i) => <li key={i}>{b}</li>)}
                          </ul>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            )}
            {!e.detail && e.tags.length > 0 && (
              <div className={s.tlTags}>
                {e.tags.map((t, i) => <span key={i}>{t}</span>)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- 紧凑行（教育 / 证书 / 语言 / 自定义） ---------- */
function Row({ entry }: { entry: Entry }) {
  return (
    <div className={`${s.row} ${s.reveal}`}>
      <div>
        <div className={s.rowTitle}>
          {entry.url ? <a href={entry.url} target="_blank" rel="noopener noreferrer">{entry.primary}</a> : entry.primary}
          {entry.secondary && <span style={{ fontWeight: 400, color: 'var(--fg-2)', fontSize: 16 }}> · {entry.secondary}</span>}
        </div>
        {entry.extra?.map((x, i) => <div key={i} className={s.rowMeta}>{x.label} {x.value}</div>)}
        {entry.bullets[0] && <div className={s.rowDesc}>{entry.bullets[0]}</div>}
        {entry.tags.length > 0 && <div className={s.rowTags}>{entry.tags.map((t, i) => <span key={i}>{t}</span>)}</div>}
      </div>
      {entry.period && <div className={s.rowTime}>{entry.period}</div>}
    </div>
  );
}

/* ---------- 页脚 ---------- */
function Footer({ basics }: { basics: Extract<Block, { kind: 'basics' }> }) {
  // 文案只从数据推导（求职状态 / 邮箱），不写死任何示例句子
  const cta = basics.openToWork ? '正在寻找新的机会。' : '欢迎联系。';
  return (
    <footer className={s.footer} id="contact">
      <div className={`${s.footerInner} ${s.reveal}`}>
        <h2 className={s.footerCta}>
          {cta}
          {basics.email && (
            <>
              <br />
              <a href={`mailto:${basics.email}`}>发封邮件</a>
              {basics.openToWork && '，聊聊你的团队。'}
            </>
          )}
        </h2>
        <div className={s.footerLinks}>
          {basics.links.filter((l) => l.url).map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">
              <Icon name="link" size={14} />
              {l.label || l.url.replace(/^https?:\/\//, '')}
            </a>
          ))}
          {basics.phone && <a href={`tel:${basics.phone}`}><Icon name="phone" size={14} />{basics.phone}</a>}
        </div>
      </div>
      <div className={s.footerBottom}>
        <span>© {new Date().getFullYear()} {basics.name}</span>
      </div>
    </footer>
  );
}

/* ---------- 全局动效：TOC 高亮 + 区块 reveal ---------- */
function Animations() {
  useEffect(() => {
    const reveals = Array.from(document.querySelectorAll<HTMLElement>(`.${s.reveal}`));
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add(s.revealIn);
          io.unobserve(e.target);
        }
      });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    reveals.forEach((el) => io.observe(el));

    const tocLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>(`.${s.toc} a`));
    const secIo = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) tocLinks.forEach((a) => a.classList.toggle(s.tocActive, a.dataset.toc === e.target.id));
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    document.querySelectorAll<HTMLElement>('section[id]').forEach((sec) => secIo.observe(sec));

    return () => {
      io.disconnect();
      secIo.disconnect();
    };
  }, []);

  return null;
}
