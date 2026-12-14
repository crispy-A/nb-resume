import s from './sheet.module.css';
import { toBlocks, type Block } from '@/lib/resume/render';
import type { LayoutId, ResumeContent } from '@/lib/resume/schema';

interface SheetProps {
  content: ResumeContent;
  /** 纸面版式：编辑器的 A4 预览、打印页、服务端 PDF 共用这一套 */
  layout?: LayoutId;
  focusModuleId?: string | null;
  className?: string;
}

/** 双栏版式里放到侧栏的模块类型；联系方式固定在侧栏顶部 */
const SIDE_TYPES = new Set<string>(['skills', 'credentials', 'languages']);

/**
 * A4 纸面：编辑器右栏预览 + 打印页 + 服务端 PDF 共用。
 * 纯展示，无交互，可作为 Server Component。
 * 版式与主题解耦：主题只管配色与字体，这里只管结构与排版风格。
 */
export function Sheet({ content, layout = 'classic', focusModuleId, className }: SheetProps) {
  const blocks = toBlocks(content);
  const basics = blocks.find((b) => b.kind === 'basics');
  const rest = blocks.filter((b) => b.kind !== 'basics');
  const twoColumn = layout === 'twoColumn';
  const side = twoColumn ? rest.filter((b) => SIDE_TYPES.has(b.moduleType)) : [];
  const main = twoColumn ? rest.filter((b) => !SIDE_TYPES.has(b.moduleType)) : rest;
  const render = (list: Block[]) => list.map((b) => <BlockView key={b.moduleId} block={b} focused={b.moduleId === focusModuleId} />);

  return (
    <div className={`${s.sheetWrap} ${className ?? ''}`} data-sheet data-layout={layout}>
      {blocks.length === 0 && <div className={s.emptyHint}>从左侧添加模块开始</div>}
      <div className={s.sheet} data-layout={layout}>
        {basics && <BlockView block={basics} focused={basics.moduleId === focusModuleId} hideContact={twoColumn} />}
        {twoColumn ? (
          <div className={s.columns}>
            <div className={s.mainCol}>{render(main)}</div>
            <aside className={s.sideCol}>
              {basics?.kind === 'basics' && <ContactCard basics={basics} />}
              {render(side)}
            </aside>
          </div>
        ) : (
          render(rest)
        )}
      </div>
    </div>
  );
}

/** 双栏侧栏顶部的联系方式（单栏版式里联系人在页眉里） */
function ContactCard({ basics }: { basics: Extract<Block, { kind: 'basics' }> }) {
  const links = basics.links.filter((l) => l.url);
  if (!basics.location && !basics.email && !basics.phone && links.length === 0) return null;
  return (
    <section className={s.section}>
      <h3 className={s.sectionTitle}>联系方式</h3>
      <div className={s.contactList}>
        {basics.location && <span>{basics.location}</span>}
        {basics.email && <a href={`mailto:${basics.email}`}>{basics.email}</a>}
        {basics.phone && <span>{basics.phone}</span>}
        {links.map((l, i) => (
          <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">{l.label || l.url.replace(/^https?:\/\//, '')}</a>
        ))}
      </div>
    </section>
  );
}

function BlockView({ block, focused, hideContact = false }: { block: Block; focused: boolean; hideContact?: boolean }) {
  const cls = `${s.section} ${focused ? s.sectionFocus : ''}`;
  if (block.kind === 'basics') {
    const hasContact = Boolean(block.location || block.email || block.phone || block.links.some((l) => l.url));
    return (
      <section className={cls}>
        <div className={s.header}>
          <div className={s.avatar}>{block.avatarUrl ? <img src={block.avatarUrl} alt="" /> : block.name.slice(0, 1)}</div>
          <div>
            <div className={s.name}>{block.name}</div>
            {block.headline && <div className={s.headline}>{block.headline}</div>}
            {!hideContact && hasContact && (
              <div className={s.contact}>
                {block.location && <span>{block.location}</span>}
                {block.email && <a href={`mailto:${block.email}`}>{block.email}</a>}
                {block.phone && <span>{block.phone}</span>}
                {block.links.filter((l) => l.url).map((l, i) => (
                  <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">{l.label || l.url.replace(/^https?:\/\//, '')}</a>
                ))}
              </div>
            )}
            {block.summary && <p className={s.summary}>{block.summary}</p>}
          </div>
        </div>
      </section>
    );
  }
  if (block.kind === 'about') {
    return (
      <section className={cls}>
        <h3 className={s.sectionTitle}>{block.title}</h3>
        <div className={s.about}>
          {block.body && <p>{block.body}</p>}
          {block.traits.length > 0 && (
            <div className={s.traits}>
              {block.traits.map((t, i) => <i key={i} className={s.tags}>{t}</i>)}
            </div>
          )}
        </div>
      </section>
    );
  }
  if (block.kind === 'skills') {
    return (
      <section className={cls}>
        <h3 className={s.sectionTitle}>{block.title}</h3>
        <div className={s.skills}>
          {block.groups.map((g) => (
            <div key={g.id} style={{ display: 'contents' }}>
              <b>{g.name}</b>
              <span>
                {g.skills.map((sk, i) => (
                  <span key={i}>
                    {sk.name}
                    {sk.note && <span style={{ color: 'color-mix(in oklch, var(--sheet-fg) 55%, transparent)' }}> {sk.note}</span>}
                    {block.showLevels && sk.level && <span className={s.level}>{'★'.repeat(sk.level)}</span>}
                    {i < g.skills.length - 1 && ' · '}
                  </span>
                ))}
              </span>
            </div>
          ))}
        </div>
      </section>
    );
  }
  // entries
  return (
    <section className={cls}>
      <h3 className={s.sectionTitle}>{block.title}</h3>
      {block.entries.map((e) => (
        <div key={e.id} className={s.entry}>
          <div className={s.line1}>
            <span>
              {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>{e.primary}</a> : e.primary}
              {e.secondary && <span style={{ fontWeight: 400, color: 'color-mix(in oklch, var(--sheet-fg) 70%, transparent)' }}> · {e.secondary}</span>}
            </span>
            {e.period && <time>{e.period}</time>}
          </div>
          {(e.location || e.summary) && (
            <div className={s.line2}>
              <span>{e.summary ?? e.location}</span>
            </div>
          )}
          {e.extra && e.extra.length > 0 && (
            <div className={s.line2}>
              {e.extra.map((x, i) => <span key={i}>{x.label} {x.value}</span>)}
            </div>
          )}
          {e.tags.length > 0 && (
            <div className={s.tags}>
              {e.tags.map((t, i) => <i key={i}>{t}</i>)}
            </div>
          )}
          {e.bullets.length > 0 && (
            <ul className={s.bullets}>
              {e.bullets.map((b, i) => <li key={i}>{b}</li>)}
            </ul>
          )}
          {e.subprojects && e.subprojects.length > 0 && (
            <div className={s.subprojects}>
              {e.subprojects.map((sp) => (
                <div key={sp.id} className={s.subproject}>
                  <div className={s.subHead}>
                    <span className={s.subName}>{sp.name}</span>
                    {sp.role && <span className={s.subRole}>· {sp.role}</span>}
                    {sp.links.map((l, i) => (
                      <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className={s.subLink}>{l.label || l.url} ↗</a>
                    ))}
                  </div>
                  {sp.tags.length > 0 && (
                    <div className={s.tags}>
                      {sp.tags.map((t, i) => <i key={i}>{t}</i>)}
                    </div>
                  )}
                  {sp.bullets.length > 0 && (
                    <ul className={s.bullets}>
                      {sp.bullets.map((b, i) => <li key={i}>{b}</li>)}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          )}
          {e.links && e.links.length > 0 && (
            <div className={s.line2} style={{ marginTop: 2 }}>
              {e.links.map((l, i) => (
                <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>
                  {l.label || l.url} ↗
                </a>
              ))}
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
