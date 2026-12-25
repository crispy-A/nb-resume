import s from './sheet.module.css';
import { blockHasContent, toBlocks, type BasicsBlock, type Block, type Entry } from '@/lib/resume/render';
import type { LayoutId, ModuleType, ResumeContent, ResumeTypography } from '@/lib/resume/schema';
import { typographyCssVars } from '@/lib/resume/typography';
import { Icon, type IconName } from '@/components/ui/icon';
import { RichTextView } from './rich-text-view';

interface SheetProps {
  content: ResumeContent;
  /** 纸面版式：编辑器 A4 预览、服务端 PDF 共用这一套 */
  layout?: LayoutId;
  /** 文字排版（字号倍率 / 行间距 / 正文加粗）；缺省用标准排版 */
  typography?: ResumeTypography;
  focusModuleId?: string | null;
  className?: string;
}

/** 双栏版式里放到侧栏的模块类型；联系方式固定在侧栏顶部 */
const SIDE_TYPES = new Set<string>(['skills', 'credentials', 'languages']);

/**
 * A4 纸面：编辑器单张预览 / 服务端内部 PDF 模板共用这一套结构与样式。
 * 编辑器的「A4 分页预览」用下面的 SheetFlow + PaginatedSheet 按列切页；SheetFlow 本身仍是纯展示。
 */
export function Sheet({ content, layout = 'classic', typography, focusModuleId, className }: SheetProps) {
  // 空区块（条目全被必填过滤掉）不渲染，避免只留一个空标题
  const blocks = toBlocks(content).filter(blockHasContent);
  return (
    <div className={`${s.sheetWrap} ${className ?? ''}`} data-sheet data-layout={layout} style={typographyCssVars(typography)}>
      {blocks.length === 0 && <div className={s.emptyHint}>从左侧添加模块开始</div>}
      <div className={s.sheet} data-layout={layout}>
        <SheetSections blocks={blocks} layout={layout} focusModuleId={focusModuleId} />
      </div>
    </div>
  );
}

/**
 * 分页预览用的一页内容流：同一套 Sheet DOM 与样式放进 CSS 多栏（column）容器，
 * 高度固定为一页 A4 的版心、每个 column = 一页；PaginatedSheet 再把每个 column 平移裁切出来。
 */
export function SheetFlow({ content, layout = 'classic', typography, focusModuleId, continuous = false }: Omit<SheetProps, 'className'> & { continuous?: boolean }) {
  const blocks = toBlocks(content).filter(blockHasContent);
  return (
    <div
      className={`${s.sheet} ${s.flowSheet}`}
      data-sheet
      data-layout={layout}
      data-paged={continuous ? undefined : 'true'}
      data-flow-mode={continuous ? 'continuous' : 'columns'}
      data-sheet-flow
      style={typographyCssVars(typography)}
    >
      {blocks.length === 0 && <div className={s.emptyHint}>从左侧添加模块开始</div>}
      <SheetSections blocks={blocks} layout={layout} focusModuleId={focusModuleId} />
    </div>
  );
}

function SheetSections({ blocks, layout, focusModuleId }: { blocks: Block[]; layout: LayoutId; focusModuleId?: string | null }) {
  // 校招蓝（沿用 classic id，兼容老数据）用独立的结构与文案层，其余版式继续走原来的通用 BlockView。
  if (layout === 'classic') return <CampusSections blocks={blocks} focusModuleId={focusModuleId} />;
  const basics = blocks.find((b) => b.kind === 'basics');
  const rest = blocks.filter((b) => b.kind !== 'basics');
  const twoColumn = layout === 'twoColumn';
  const side = twoColumn ? rest.filter((b) => SIDE_TYPES.has(b.moduleType)) : [];
  const main = twoColumn ? rest.filter((b) => !SIDE_TYPES.has(b.moduleType)) : rest;
  const render = (list: Block[]) => list.map((b) => <BlockView key={b.moduleId} block={b} focused={b.moduleId === focusModuleId} />);

  return (
    <>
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
    </>
  );
}

/* ============================================================
   校招蓝（classic id）专属纸面结构
   参考一页式校招简历：左照片 + 右侧姓名 / 联系方式 / 求职方向 + 右上学校标记，
   蓝色小节标题加分隔线，宋体为主，日期右对齐。数据仍全部来自同一份 ResumeContent。
   ============================================================ */

type NonBasicsBlock = Exclude<Block, { kind: 'basics' }>;

function CampusIcon({ name }: { name: IconName }) {
  return <Icon name={name} size={11} className={s.campusIcon} />;
}

function CampusSections({ blocks, focusModuleId }: { blocks: Block[]; focusModuleId?: string | null }) {
  const basics = blocks.find((b): b is BasicsBlock => b.kind === 'basics');
  const rest = blocks.filter((b): b is NonBasicsBlock => b.kind !== 'basics');
  const education = rest.find((b) => b.kind === 'entries' && b.moduleType === 'education');
  const firstEdu = education?.kind === 'entries' ? education.entries[0] : undefined;
  const schoolName = firstEdu?.primary ?? '';
  const schoolLogo = firstEdu?.logoUrl ?? '';
  return (
    <>
      {basics && <CampusHeader block={basics} schoolName={schoolName} schoolLogo={schoolLogo} focused={basics.moduleId === focusModuleId} />}
      {rest.map((block) => (
        <CampusBlock
          key={block.moduleId}
          block={block}
          focused={block.moduleId === focusModuleId}
          logoUsedEntryId={block.moduleType === 'education' ? firstEdu?.id : undefined}
        />
      ))}
    </>
  );
}

function CampusHeader({ block, schoolName, schoolLogo, focused }: { block: BasicsBlock; schoolName: string; schoolLogo: string; focused: boolean }) {
  const links = block.links.filter((l) => l.url);
  const hasContacts = Boolean(block.phone || block.email || block.location || links.length > 0);
  return (
    <section className={`${s.section} ${s.campusHeaderSection} ${focused ? s.sectionFocus : ''}`}>
      <div className={s.campusHeader} data-resume-header="campus" data-has-photo={block.avatarUrl ? 'true' : 'false'}>
        {block.avatarUrl && (
          <div className={s.campusAvatar}>
            <img src={block.avatarUrl} alt="" />
          </div>
        )}
        <div className={s.campusIdentity}>
          <div className={s.campusName}>{block.name}</div>
          {hasContacts && (
            <div className={s.campusContacts}>
              {block.phone && <span className={s.campusContact}><CampusIcon name="phone" />{block.phone}</span>}
              {block.email && <a href={`mailto:${block.email}`} className={s.campusContact}><CampusIcon name="mail" />{block.email}</a>}
              {block.location && <span className={s.campusContact}><CampusIcon name="pin" />{block.location}</span>}
              {links.map((l, i) => (
                <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className={s.campusContact}>
                  <CampusIcon name="link" />{l.label || l.url.replace(/^https?:\/\//, '')}
                </a>
              ))}
            </div>
          )}
          {block.headline && (
            <div className={s.campusHeadline}>
              <CampusIcon name="briefcase" />
              <span>{block.headline}</span>
            </div>
          )}
          {/* 一句话简介（block.summary）只在展示页显示，不上纸面 / PDF */}
        </div>
        {(schoolLogo || schoolName) && (
          <div className={s.campusSchool} aria-hidden="true">
            {schoolLogo ? <img className={s.campusSchoolLogo} src={schoolLogo} alt={schoolName ? `${schoolName}校徽` : '校徽'} /> : <span className={s.campusSchoolName}>{schoolName}</span>}
          </div>
        )}
      </div>
    </section>
  );
}

function CampusBlock({ block, focused, logoUsedEntryId }: { block: NonBasicsBlock; focused: boolean; logoUsedEntryId?: string }) {
  const cls = `${s.section} ${s.campusSection} ${focused ? s.sectionFocus : ''}`;

  if (block.kind === 'about') {
    return (
      <section className={cls}>
        <h3 className={s.sectionTitle}>{block.title}</h3>
        {block.body && <p className={s.campusPara}>{block.body}</p>}
        {block.traits.length > 0 && (
          <div className={s.campusTraits}>
            {block.traits.map((t, i) => <span key={i}>{t}</span>)}
          </div>
        )}
      </section>
    );
  }

  if (block.kind === 'skills') {
    return (
      <section className={cls}>
        <h3 className={s.sectionTitle}>{block.title}</h3>
        <div className={s.campusSkills}>
          {block.groups.map((g) => (
            <p key={g.id} className={s.campusSkillLine}>
              <b>{g.name}：</b>
              {g.skills.map((sk, i) => (
                <span key={i}>
                  {sk.name}
                  {block.showLevels && sk.level ? <span className={s.level}>{'★'.repeat(sk.level)}</span> : null}
                  {i < g.skills.length - 1 ? ' / ' : ''}
                </span>
              ))}
            </p>
          ))}
        </div>
      </section>
    );
  }

  if (block.moduleType === 'languages') {
    return (
      <section className={cls}>
        <h3 className={s.sectionTitle}>{block.title}</h3>
        <p className={s.campusLanguages}>
          {block.entries.map((e, i) => (
            <span key={e.id}>
              <b>{e.primary}</b>
              {e.secondary ? `（${e.secondary}）` : ''}
              {i < block.entries.length - 1 ? '，' : ''}
            </span>
          ))}
        </p>
      </section>
    );
  }

  return (
    <section className={cls}>
      <h3 className={s.sectionTitle}>{block.title}</h3>
      {block.entries.map((e) => (
        <CampusEntry key={e.id} entry={e} moduleType={block.moduleType} hideLogo={e.id === logoUsedEntryId} />
      ))}
    </section>
  );
}

function CampusEntry({ entry: e, moduleType, hideLogo }: { entry: Entry; moduleType: ModuleType; hideLogo?: boolean }) {
  const isEdu = moduleType === 'education';
  const isRich = moduleType === 'experience' || moduleType === 'projects';
  const hasDetail = isRich && Boolean(e.detail && e.detail.trim());
  const showLegacyBody = !isRich || !hasDetail;
  const subline = [e.secondary, e.department, e.location, ...(e.extra ?? []).map((x) => `${x.label} ${x.value}`)].filter(Boolean).join(' · ');
  const showSubprojects = Boolean(e.subprojects && e.subprojects.length > 0 && (!isRich || e.submoduleMode));
  return (
    <article className={s.campusEntry}>
      <div className={s.campusEntryHead}>
        <div className={s.campusEntryTitle}>
          {isEdu && !hideLogo && e.logoUrl && <img className={s.campusEntryLogo} src={e.logoUrl} alt="" />}
          {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.primary}</a> : e.primary}
        </div>
        {e.period && <time className={s.campusPeriod}>{e.period}</time>}
      </div>
      {subline && <div className={s.campusEntrySub}>{subline}</div>}
      {showLegacyBody && e.links && e.links.length > 0 && (
        <div className={s.campusLinks}>
          {e.links.map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className={s.campusLink}>{l.url}</a>
          ))}
        </div>
      )}
      {showLegacyBody && e.summary && <p className={s.campusEntrySummary}>{e.summary}</p>}
      {hasDetail && <RichTextView html={e.detail} className={s.campusRichText} />}
      {showLegacyBody && e.tags.length > 0 && (
        isEdu ? (
          <p className={s.campusCourseLine}><b>主修课程：</b>{e.tags.join('、')}</p>
        ) : (
          <p className={s.campusTagLine}>{e.tags.join(' · ')}</p>
        )
      )}
      {showLegacyBody && e.bullets.length > 0 && (
        <ul className={s.bullets}>
          {e.bullets.map((b, i) => <li key={i}>{b}</li>)}
        </ul>
      )}
      {showSubprojects && e.subprojects && (
        <div className={s.campusSubs}>
          {e.subprojects.map((sp) => (
            <div key={sp.id} className={s.campusSub}>
              {(sp.name || sp.role) && (
                <div className={s.campusSubHead}>
                  <b>{sp.name}</b>
                  {sp.role && <span> · {sp.role}</span>}
                </div>
              )}
              {(!isRich || !sp.detail) && sp.links.length > 0 && (
                <div className={s.campusLinks}>
                  {sp.links.map((l, i) => (
                    <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" className={s.campusLink}>{l.url}</a>
                  ))}
                </div>
              )}
              {(!isRich || !sp.detail) && sp.tags.length > 0 && <p className={s.campusTagLine}>{sp.tags.join(' · ')}</p>}
              {isRich && sp.detail ? (
                <RichTextView html={sp.detail} className={s.campusRichText} />
              ) : sp.bullets.length > 0 && (
                <ul className={s.bullets}>
                  {sp.bullets.map((b, i) => <li key={i}>{b}</li>)}
                </ul>
              )}
            </div>
          ))}
        </div>
      )}
    </article>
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
        <div className={s.header} data-has-photo={block.avatarUrl ? 'true' : 'false'}>
          {block.avatarUrl && (
            <div className={s.avatar}>
              <img src={block.avatarUrl} alt="" />
            </div>
          )}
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
            {/* 一句话简介（block.summary）只在展示页显示，不上纸面 / PDF */}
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
  const isRichModule = block.moduleType === 'experience' || block.moduleType === 'projects';
  return (
    <section className={cls}>
      <h3 className={s.sectionTitle}>{block.title}</h3>
      {block.entries.map((e) => {
        const hasDetail = isRichModule && Boolean(e.detail && e.detail.trim());
        const richSubline = [e.secondary, e.department, e.location].filter(Boolean).join(' · ');
        const showRichSubs = isRichModule && e.submoduleMode && Boolean(e.subprojects?.length);
        return (
          <div key={e.id} className={s.entry}>
            <div className={s.line1}>
              <span className={s.entryTitle}>
                <span className={s.entryPrimary}>
                  {block.moduleType === 'education' && e.logoUrl && <img className={s.entryLogo} src={e.logoUrl} alt="" />}
                  {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer" style={{ color: 'inherit' }}>{e.primary}</a> : e.primary}
                </span>
                {!isRichModule && e.secondary && <span className={s.entrySecondary}> · {e.secondary}</span>}
              </span>
              {e.period && <time>{e.period}</time>}
            </div>
            {isRichModule ? (
              <>
                {richSubline && <div className={s.line2}><span>{richSubline}</span></div>}
                {hasDetail ? (
                  <RichTextView html={e.detail} className={s.richText} />
                ) : (
                  <>
                    {e.summary && <div className={s.line2}><span>{e.summary}</span></div>}
                    {e.tags.length > 0 && <div className={s.tags}>{e.tags.map((t, i) => <i key={i}>{t}</i>)}</div>}
                    {e.bullets.length > 0 && <ul className={s.bullets}>{e.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
                    {e.links && e.links.length > 0 && (
                      <div className={s.line2} style={{ marginTop: 2 }}>
                        {e.links.map((l, i) => <a key={i} href={l.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--accent)' }}>{l.label || l.url} ↗</a>)}
                      </div>
                    )}
                  </>
                )}
                {showRichSubs && (
                  <div className={s.subprojects}>
                    {e.subprojects!.map((sp) => (
                      <div key={sp.id} className={s.subproject}>
                        <div className={s.subHead}>
                          <span className={s.subName}>{sp.name}</span>
                          {sp.role && <span className={s.subRole}>· {sp.role}</span>}
                        </div>
                        {sp.detail ? (
                          <RichTextView html={sp.detail} className={s.richText} />
                        ) : (
                          <>
                            {sp.tags.length > 0 && <div className={s.tags}>{sp.tags.map((t, i) => <i key={i}>{t}</i>)}</div>}
                            {sp.bullets.length > 0 && <ul className={s.bullets}>{sp.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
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
                {e.tags.length > 0 && <div className={s.tags}>{e.tags.map((t, i) => <i key={i}>{t}</i>)}</div>}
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
                        {sp.tags.length > 0 && <div className={s.tags}>{sp.tags.map((t, i) => <i key={i}>{t}</i>)}</div>}
                        {sp.bullets.length > 0 && <ul className={s.bullets}>{sp.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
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
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
