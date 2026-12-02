'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import s from './showcase.module.css';
import { Icon } from '@/components/ui/icon';
import { toBlocks, THEMES, type Block, type Entry } from '@/lib/resume/render';
import type { Resume, ThemeId } from '@/lib/resume/schema';

interface ShowcaseProps {
  resume: Resume;
}

export function Showcase({ resume }: ShowcaseProps) {
  const blocks = useMemo(() => toBlocks(resume.content), [resume.content]);
  const basics = blocks.find((b) => b.kind === 'basics');
  const about = blocks.find((b) => b.kind === 'about');
  const skills = blocks.find((b) => b.kind === 'skills');
  const projects = blocks.find((b) => b.kind === 'entries' && b.moduleType === 'projects');
  const experience = blocks.find((b) => b.kind === 'entries' && b.moduleType === 'experience');
  const education = blocks.find((b) => b.kind === 'entries' && b.moduleType === 'education');
  const credentials = blocks.find((b) => b.kind === 'entries' && b.moduleType === 'credentials');
  const languages = blocks.find((b) => b.kind === 'entries' && b.moduleType === 'languages');
  const portfolio = blocks.find((b) => b.kind === 'entries' && b.moduleType === 'portfolio');
  const customs = blocks.filter((b) => b.kind === 'entries' && b.moduleType === 'custom');

  const [theme, setTheme] = useState<ThemeId>(resume.theme);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const featuredProjects = projects?.kind === 'entries' ? projects.entries.filter((e) => e.featured) : [];
  const otherProjects = projects?.kind === 'entries' ? projects.entries.filter((e) => !e.featured) : [];
  const allProjects = [...featuredProjects, ...otherProjects];

  const featuredExperience = experience?.kind === 'entries' ? experience.entries : [];

  const hasAbout = about?.kind === 'about' && !!(about.body || about.traits.length > 0);
  // 条目可能因必填未填被 toBlocks 过滤掉，所以要看到条目而不是只看到 Block
  const hasBackground =
    [education, credentials, languages].some((b) => b?.kind === 'entries' && b.entries.length > 0) ||
    customs.some((c) => c.kind === 'entries' && c.entries.length > 0);

  // 与下方 JSX 的区块顺序一致，供 TOC 使用
  const sectionIds = [
    allProjects.length && 'projects',
    featuredExperience.length && 'experience',
    skills?.kind === 'skills' && skills.groups.length > 0 && 'skills',
    hasBackground && 'background',
    hasAbout && 'about',
    portfolio?.kind === 'entries' && portfolio.entries.length > 0 && 'portfolio',
    'contact',
  ].filter(Boolean) as string[];

  return (
    <div className={s.page}>
      <div className={s.progress} ref={(el) => { if (el) (window as unknown as { __progress?: HTMLElement }).__progress = el; }} aria-hidden="true" />
      <Toolbar theme={theme} onTheme={setTheme} printUrl={`/r/${resume.slug}/print`} />
      <Toc ids={sectionIds} />
      <Animations />

      <div className={s.wrap}>
        {basics?.kind === 'basics' && <Hero basics={basics} />}
        <main>
          {allProjects.length > 0 && projects?.kind === 'entries' && (
            <Section id="projects" label="Projects" title="精选项目">
              <div className={s.projects}>
                {allProjects.map((p, i) => <ProjectCard key={p.id} entry={p} wide={i === 0 && allProjects.length > 1} />)}
              </div>
            </Section>
          )}

          {featuredExperience.length > 0 && experience?.kind === 'entries' && (
            <Section id="experience" label="Experience" title="工作与实习">
              <Timeline entries={featuredExperience} />
            </Section>
          )}

          {skills?.kind === 'skills' && skills.groups.length > 0 && (
            <Section id="skills" label="Skills" title="技能矩阵">
              <div className={s.skills}>
                {skills.groups.map((g) => (
                  <Reveal key={g.id} className={s.skillGroup} stagger>
                    <h3>{g.name}</h3>
                    <ul>
                      {g.skills.map((sk, i) => (
                        <li key={i} style={{ '--i': i } as React.CSSProperties}>
                          <b>{sk.name}</b>
                          {sk.note && <i>{sk.note}</i>}
                          {skills.showLevels && sk.level && <i> {'★'.repeat(sk.level)}</i>}
                        </li>
                      ))}
                    </ul>
                  </Reveal>
                ))}
              </div>
            </Section>
          )}

          {hasBackground && (
            <Section id="background" label="Background" title="教育与其他">
              {education?.kind === 'entries' && education.entries.length > 0 && (
                <SubHeading>{education.title}</SubHeading>
              )}
              {education?.kind === 'entries' && (
                <div className={s.rows}>
                  {education.entries.map((e) => <Row key={e.id} entry={e} />)}
                </div>
              )}
              {credentials?.kind === 'entries' && credentials.entries.length > 0 && (
                <>
                  <SubHeading>{credentials.title}</SubHeading>
                  <div className={s.rows}>
                    {credentials.entries.map((e) => <Row key={e.id} entry={e} />)}
                  </div>
                </>
              )}
              {languages?.kind === 'entries' && languages.entries.length > 0 && (
                <>
                  <SubHeading>{languages.title}</SubHeading>
                  <div className={s.rows}>
                    {languages.entries.map((e) => <Row key={e.id} entry={e} />)}
                  </div>
                </>
              )}
              {customs.map((c) => c.kind === 'entries' && (
                <div key={c.moduleId}>
                  <SubHeading>{c.title}</SubHeading>
                  <div className={s.rows}>
                    {c.entries.map((e) => <Row key={e.id} entry={e} />)}
                  </div>
                </div>
              ))}
            </Section>
          )}

          {hasAbout && about?.kind === 'about' && (
            <Section id="about" label="About" title={about.title}>
              {about.body && <p className={s.aboutBody}>{about.body}</p>}
              {about.traits.length > 0 && (
                <div className={s.aboutTraits}>
                  {about.traits.map((t, i) => <span key={i}>{t}</span>)}
                </div>
              )}
            </Section>
          )}

          {portfolio?.kind === 'entries' && portfolio.entries.length > 0 && (
            <Section id="portfolio" label="Portfolio" title={portfolio.title}>
              <div className={s.portfolioGrid}>
                {portfolio.entries.map((p) => (
                  <a key={p.id} className={s.portfolioItem} href={p.links?.[0]?.url || '#'} target="_blank" rel="noopener noreferrer">
                    {p.coverUrl ? <img src={p.coverUrl} alt={p.primary} loading="lazy" /> : <div className={s.coverFallback}><b>{p.primary.slice(0, 2)}</b></div>}
                    <span className={s.portfolioLabel}>{p.primary}</span>
                  </a>
                ))}
              </div>
            </Section>
          )}
        </main>

        {basics?.kind === 'basics' && <Footer basics={basics} />}
      </div>
    </div>
  );
}

/* ---------- 工具条 ---------- */
function Toolbar({ theme, onTheme, printUrl }: { theme: ThemeId; onTheme: (t: ThemeId) => void; printUrl: string }) {
  return (
    <div className={s.toolbar} role="toolbar" aria-label="页面工具">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          className={`${s.themeDot} ${theme === t.id ? s.themeDotActive : ''}`}
          style={{ background: `linear-gradient(135deg, ${t.swatches[0]} 50%, ${t.swatches[1]} 50%)` }}
          onClick={() => onTheme(t.id)}
          aria-label={`切换到 ${t.name}主题`}
          aria-pressed={theme === t.id}
          title={t.name}
        />
      ))}
      <a className={s.toolBtn} href={printUrl} target="_blank" rel="noopener noreferrer">
        <Icon name="print" size={14} />
        <span>打印</span>
      </a>
    </div>
  );
}

function Toc({ ids }: { ids: string[] }) {
  const labels: Record<string, string> = { projects: '项目', experience: '经历', skills: '技能', background: '背景', portfolio: '作品', about: '关于', contact: '联系' };
  return (
    <nav className={s.toc} aria-label="章节导航">
      {ids.map((id) => (
        <a key={id} href={`#${id}`} data-toc={id}>
          <span>{labels[id] ?? id}</span>
          <i />
        </a>
      ))}
    </nav>
  );
}

/* ---------- Hero ---------- */
function Hero({ basics }: { basics: Extract<Block, { kind: 'basics' }> }) {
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
            <span key={i}><b style={{ animationDelay: `${150 + i * 90}ms` }}>{c}</b></span>
          ))}
        </h1>
        <p className={s.heroTitle} aria-live="polite">
          <Typewriter items={titles} />
          <span className={s.cursor} aria-hidden="true" />
        </p>
        {basics.summary && <p className={s.heroSummary}>{basics.summary}</p>}
        <div className={s.heroActions}>
          <a className={`${s.btn} ${s.btnPrimary}`} href="#projects">看项目</a>
          {basics.email && <a className={s.btn} href={`mailto:${basics.email}`}>联系我</a>}
          <a className={s.btn} href="#contact">
            <Icon name="download" size={16} />
            简历 PDF
          </a>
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

/* ---------- 区块外壳 ---------- */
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

function SubHeading({ children }: { children: ReactNode }) {
  return <h3 className={s.sectionTitle} style={{ fontSize: 20, marginBottom: 8, marginTop: 24 }}>{children}</h3>;
}

function Reveal({ children, className, stagger, style }: { children: ReactNode; className?: string; stagger?: boolean; style?: React.CSSProperties }) {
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
    <div ref={ref} className={`${className ?? ''} ${stagger ? s.skillGroup : s.reveal} ${inView ? (stagger ? s.in : s.revealIn) : ''}`} style={style}>
      {children}
    </div>
  );
}

/* ---------- 项目卡片 ---------- */
function ProjectCard({ entry, wide }: { entry: Entry; wide: boolean }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia?.('(pointer: coarse)').matches) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    const onMove = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.transform = `perspective(1200px) rotateX(${(-y * 3).toFixed(2)}deg) rotateY(${(x * 3).toFixed(2)}deg) translateY(-2px)`;
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(raf);
      el.style.transform = '';
    };
    el.addEventListener('mousemove', onMove);
    el.addEventListener('mouseleave', onLeave);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('mousemove', onMove);
      el.removeEventListener('mouseleave', onLeave);
    };
  }, []);

  const href = entry.links?.[0]?.url;
  const Tag = href ? 'a' : 'article';
  return (
    <Tag
      // @ts-expect-error polymorphic tag
      ref={ref}
      className={`${s.project} ${wide ? s.projectWide : ''} ${s.reveal}`}
      href={href}
      target={href ? '_blank' : undefined}
      rel={href ? 'noopener noreferrer' : undefined}
    >
      <div className={s.cover}>
        {entry.coverUrl ? <img src={entry.coverUrl} alt="" loading="lazy" /> : <div className={s.coverFallback}><b>{entry.primary.slice(0, 2)}</b></div>}
      </div>
      <div className={s.top}>
        {entry.period && <span className={s.year}>{entry.period}</span>}
        {entry.secondary && <span className={s.role}>{entry.secondary}</span>}
      </div>
      <h3 className={s.name}>{entry.primary}</h3>
      {entry.summary && <p className={s.desc}>{entry.summary}</p>}
      {entry.subprojects && entry.subprojects.length > 0 && (
        <div className={s.cardSubprojects}>
          {entry.subprojects.map((sp) => (
            <div key={sp.id} className={s.cardSub}>
              <span className={s.cardSubName}>{sp.name}</span>
              {sp.bullets[0] && <span className={s.cardSubDesc}>{sp.bullets[0]}</span>}
            </div>
          ))}
        </div>
      )}
      {entry.tags.length > 0 && (
        <div className={s.stack}>
          {entry.tags.map((t, i) => <span key={i}>{t}</span>)}
        </div>
      )}
      {href && (
        <span className={s.link}>
          {entry.links![0].label || href.replace(/^https?:\/\//, '')}
          <Icon name="external" size={14} />
        </span>
      )}
    </Tag>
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
      setLit(next);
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
      {entries.map((e) => (
        <div key={e.id} data-entry={e.id} className={`${s.tlItem} ${lit.has(e.id) ? s.lit : ''} ${s.reveal} ${lit.has(e.id) ? s.revealIn : ''}`}>
          <span className={s.tlDot} />
          <div className={s.tlHead}>
            <span className={s.tlOrg}>{e.primary}</span>
            {e.secondary && <span className={s.tlRole}>{e.secondary}</span>}
            {e.period && <span className={s.tlTime}>{e.period}</span>}
          </div>
          {e.bullets.length > 0 && (
            <ul>
              {e.bullets.map((b, i) => <li key={i}>{b}</li>)}
            </ul>
          )}
          {e.subprojects && e.subprojects.length > 0 && (
            <div className={s.subprojects}>
              {e.subprojects.map((sp) => (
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
                </div>
              ))}
            </div>
          )}
          {e.tags.length > 0 && (
            <div className={s.tlTags}>
              {e.tags.map((t, i) => <span key={i}>{t}</span>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/* ---------- 紧凑行 ---------- */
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

/* ---------- 全局动效：进度条 + TOC 高亮 + reveal ---------- */
function Animations() {
  useEffect(() => {
    const progress = (window as unknown as { __progress?: HTMLElement }).__progress;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const onScroll = () => {
      if (progress) {
        const h = document.documentElement;
        progress.style.transform = `scaleX(${h.scrollTop / (h.scrollHeight - h.clientHeight)})`;
      }
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });

    // reveal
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

    // toc
    const tocLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>(`.${s.toc} a`));
    const secIo = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) tocLinks.forEach((a) => a.classList.toggle(s.tocActive, a.dataset.toc === e.target.id));
      });
    }, { rootMargin: '-40% 0px -55% 0px' });
    document.querySelectorAll<HTMLElement>('section[id]').forEach((sec) => secIo.observe(sec));

    void reduced;
    return () => {
      window.removeEventListener('scroll', onScroll);
      io.disconnect();
      secIo.disconnect();
    };
  }, []);

  return null;
}
