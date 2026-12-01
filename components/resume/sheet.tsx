import s from './sheet.module.css';
import { toBlocks, type Block } from '@/lib/resume/render';
import type { ResumeContent } from '@/lib/resume/schema';

interface SheetProps {
  content: ResumeContent;
  focusModuleId?: string | null;
  className?: string;
  /** 是否在区块上加 data-module 便于外部滚动定位 */
  navigable?: boolean;
}

/**
 * A4 纸面：编辑器右栏预览 + 打印页共用。
 * 纯展示，无交互，可作为 Server Component。
 */
export function Sheet({ content, focusModuleId, className, navigable }: SheetProps) {
  const blocks = toBlocks(content);
  return (
    <div className={`${s.sheetWrap} ${className ?? ''}`} data-sheet>
      {blocks.length === 0 && <div className={s.emptyHint}>从左侧添加模块开始</div>}
      <div className={s.sheet}>
        {blocks.map((b) => (
          <BlockView key={b.moduleId} block={b} focused={b.moduleId === focusModuleId} navigable={navigable} />
        ))}
      </div>
    </div>
  );
}

function BlockView({ block, focused, navigable }: { block: Block; focused: boolean; navigable?: boolean }) {
  const cls = `${s.section} ${focused ? s.sectionFocus : ''}`;
  const attrs = navigable ? { 'data-module': block.moduleId, id: `sheet-${block.moduleId}` } : {};
  if (block.kind === 'basics') {
    return (
      <section className={cls} {...attrs}>
        <div className={s.header}>
          <div className={s.avatar}>{block.avatarUrl ? <img src={block.avatarUrl} alt="" /> : block.name.slice(0, 1)}</div>
          <div>
            <div className={s.name}>{block.name}</div>
            {block.headline && <div className={s.headline}>{block.headline}</div>}
            <div className={s.contact}>
              {block.location && <span>{block.location}</span>}
              {block.email && <a href={`mailto:${block.email}`}>{block.email}</a>}
              {block.phone && <span>{block.phone}</span>}
              {block.links.filter((l) => l.url).map((l, i) => (
                <a key={i} href={l.url} target="_blank" rel="noopener noreferrer">{l.label || l.url.replace(/^https?:\/\//, '')}</a>
              ))}
            </div>
            {block.summary && <p className={s.summary}>{block.summary}</p>}
          </div>
        </div>
      </section>
    );
  }
  if (block.kind === 'about') {
    return (
      <section className={cls} {...attrs}>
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
      <section className={cls} {...attrs}>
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
    <section className={cls} {...attrs}>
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
