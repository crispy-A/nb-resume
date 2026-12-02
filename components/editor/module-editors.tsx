'use client';

import { useState } from 'react';
import s from '@/components/ui/ui.module.css';
import { Field, TagsInput, SwitchRow } from '@/components/ui/form';
import { DatePicker } from '@/components/ui/date-picker';
import { Icon } from '@/components/ui/icon';
import { LinksEditor, SubProjectsEditor } from './shared';
import { MODULE_ORDER, MODULE_META, type Module } from '@/lib/resume/schema';
import type { Editor } from '@/lib/resume/editor';

/** 日期精度由值推断：'YYYY-MM' → 月，其余（含空）→ 天 */
function precisionOf(v: string | null | undefined): 'day' | 'month' {
  return v && /^\d{4}-\d{2}$/.test(v) ? 'month' : 'day';
}

/** 必填为空的字段提示：编辑态允许为空，但该条不会出现在预览 / 展示页 */
function requiredHint<T extends object>(item: T, field: keyof T): string | undefined {
  const v = item[field];
  return typeof v === 'string' && v.trim() ? undefined : '未填写，不会出现在预览 / 展示页';
}

/* ============================================================
   模块编辑器分发
   ============================================================ */

interface EditorProps {
  module: Module;
  editor: Editor;
}

export function ModuleEditor({ module, editor }: EditorProps) {
  switch (module.type) {
    case 'basics': return <BasicsEditor module={module} editor={editor} />;
    case 'about': return <AboutEditor module={module} editor={editor} />;
    case 'education': return <ListEditor module={module} editor={editor} variant="education" />;
    case 'experience': return <ListEditor module={module} editor={editor} variant="experience" />;
    case 'projects': return <ListEditor module={module} editor={editor} variant="projects" />;
    case 'skills': return <SkillsEditor module={module} editor={editor} />;
    case 'credentials': return <ListEditor module={module} editor={editor} variant="credentials" />;
    case 'languages': return <ListEditor module={module} editor={editor} variant="languages" />;
    case 'portfolio': return <ListEditor module={module} editor={editor} variant="portfolio" />;
    case 'custom': return <ListEditor module={module} editor={editor} variant="custom" />;
    default: return null;
  }
}

/* ============================================================
   个人信息
   ============================================================ */

function BasicsEditor({ module, editor }: EditorProps & { module: Extract<Module, { type: 'basics' }> }) {
  const b = module.items;
  const set = (patch: Partial<typeof b>) => editor.updateModuleItems(module.id, () => ({ ...b, ...patch }));
  return (
    <div className={s.formGrid}>
      <Field label="姓名" required error={requiredHint(b, 'name')}>
        <input className={s.input} value={b.name} maxLength={30} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="求职头衔" required help="展示页 Hero 主标题下方的一行字">
        <input className={s.input} value={b.headline} maxLength={60} onChange={(e) => set({ headline: e.target.value })} />
      </Field>
      <Field label="一句话简介" className={s.spanFull} help={`${b.summary.length} / 300 字，建议 80 字以内`}>
        <textarea className={s.textarea} rows={3} maxLength={300} value={b.summary} onChange={(e) => set({ summary: e.target.value })} />
      </Field>
      <Field label="所在城市">
        <input className={s.input} value={b.location} maxLength={40} onChange={(e) => set({ location: e.target.value })} />
      </Field>
      <Field label="头像 URL" help="留空则显示姓名首字">
        <input className={s.input} type="url" placeholder="https://" maxLength={500} value={b.avatarUrl} onChange={(e) => set({ avatarUrl: e.target.value })} />
      </Field>
      <Field label="邮箱">
        <input className={s.input} type="email" value={b.email} maxLength={80} onChange={(e) => set({ email: e.target.value })} />
      </Field>
      <Field label="电话">
        <input className={s.input} value={b.phone} maxLength={30} onChange={(e) => set({ phone: e.target.value })} />
      </Field>
      <Field label="社交链接" className={s.spanFull} help="输入格式：标签,URL，例如 GitHub,https://github.com/me；没写协议头会自动补 https://">
        <LinksEditor value={b.links} onChange={(links) => set({ links })} max={10} />
      </Field>
      <Field label="Hero 轮播头衔" className={s.spanFull} help="每行一个，最多 6 个，展示页打字轮播">
        <TagsInput value={b.headlines} onChange={(headlines) => set({ headlines })} max={6} maxLength={40} placeholder="输入后回车添加" />
      </Field>
      <div className={s.spanFull}>
        <SwitchRow title="对外开放机会" desc="开启后展示页显示绿色脉冲徽章" checked={b.openToWork} onChange={(openToWork) => set({ openToWork })} />
      </div>
    </div>
  );
}

/* ============================================================
   自我评价
   ============================================================ */

function AboutEditor({ module, editor }: EditorProps & { module: Extract<Module, { type: 'about' }> }) {
  const a = module.items;
  const set = (patch: Partial<typeof a>) => editor.updateModuleItems(module.id, () => ({ ...a, ...patch }));
  return (
    <div className={s.formGrid}>
      <Field label="正文" className={s.spanFull} help={`${a.body.length} / 1000 字`}>
        <textarea className={s.textarea} rows={6} maxLength={1000} value={a.body} placeholder="用 3 到 5 句话说明你的工作方式、擅长领域和职业目标。避免空泛形容词。" onChange={(e) => set({ body: e.target.value })} />
      </Field>
      <Field label="性格标签" className={s.spanFull} help="3 到 6 个，展示页以标签云呈现">
        <TagsInput value={a.traits} onChange={(traits) => set({ traits })} max={8} />
      </Field>
    </div>
  );
}

/* ============================================================
   列表类模块：教育 / 经历 / 项目 / 证书 / 语言 / 作品集 / 自定义
   ============================================================ */

type ListVariant = 'education' | 'experience' | 'projects' | 'credentials' | 'languages' | 'portfolio' | 'custom';

interface ListEditorProps extends EditorProps {
  variant: ListVariant;
}

function ListEditor({ module, editor, variant }: ListEditorProps) {
  const items = module.items as { id: string }[];
  const [expandedId, setExpandedId] = useState<string | null>(items[0]?.id ?? null);

  const addItem = () => {
    const id = editor.newId(variant.slice(0, 3));
    const item = buildEmptyItem(variant, id);
    editor.dispatch({ type: 'ADD_ITEM', id: module.id, item });
    setExpandedId(id);
  };

  const removeItem = (itemId: string) => {
    editor.dispatch({ type: 'REMOVE_ITEM', id: module.id, itemId });
  };

  const moveItem = (itemId: string, dir: -1 | 1) => editor.dispatch({ type: 'MOVE_ITEM', id: module.id, itemId, dir });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {items.map((item, index) => {
        const isExpanded = expandedId === item.id;
        return (
          <article key={item.id} style={{ background: 'var(--bg-elev)', border: '1px solid var(--line)', borderRadius: 'var(--radius-md)', padding: '14px 18px 18px', transition: 'border-color var(--dur-fast) var(--ease-out), box-shadow var(--dur-fast) var(--ease-out)', borderColor: isExpanded ? 'var(--accent)' : undefined, boxShadow: isExpanded ? '0 0 0 3px var(--accent-soft)' : undefined }}>
            <header style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: isExpanded ? 14 : 0, cursor: 'pointer' }} onClick={() => setExpandedId(isExpanded ? null : item.id)}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)' }}>{String(index + 1).padStart(2, '0')}</span>
              <span style={{ fontSize: 13, fontWeight: 500, color: 'var(--fg-2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{summarizeItem(variant, item)}</span>
              <div style={{ display: 'flex', gap: 2, opacity: 1 }} onClick={(e) => e.stopPropagation()}>
                <button type="button" className={s.iconBtn} onClick={() => moveItem(item.id, -1)} disabled={index === 0} aria-label="上移"><Icon name="up" size={14} /></button>
                <button type="button" className={s.iconBtn} onClick={() => moveItem(item.id, 1)} disabled={index === items.length - 1} aria-label="下移"><Icon name="down" size={14} /></button>
                <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => removeItem(item.id)} aria-label="删除"><Icon name="trash" size={14} /></button>
                <Icon name={isExpanded ? 'chevronUp' : 'chevronDown'} size={14} style={{ color: 'var(--fg-3)', marginLeft: 4 }} />
              </div>
            </header>
            {isExpanded && (
              <div onClick={(e) => e.stopPropagation()}>
                <ItemFields variant={variant} item={item} editor={editor} onChange={(next) => editor.updateModuleItems(module.id, (prev) => (prev as { id: string }[]).map((i) => (i.id === item.id ? next : i)))} />
              </div>
            )}
          </article>
        );
      })}
      <button type="button" className={s.btn} style={{ alignSelf: 'flex-start', borderStyle: 'dashed', borderColor: 'var(--fg-3)', background: 'transparent', color: 'var(--fg-2)' }} onClick={addItem}>
        <Icon name="plus" size={14} />
        添加一条
      </button>
    </div>
  );
}

/* ---------- 各变体的空 item ---------- */
function buildEmptyItem(variant: ListVariant, id: string): unknown {
  const now = new Date();
  const ymd = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  switch (variant) {
    case 'education': return { id, school: '', degree: '本科', major: '', period: { start: ymd, end: ymd }, gpa: '', courses: [], honors: '' };
    case 'experience': return { id, org: '', role: '', location: '', period: { start: ymd, end: ymd }, url: '', tags: [], subprojects: [{ id: id + '_s1', name: '', role: '', summary: '', tags: [], bullets: [''], links: [] }], featured: false };
    case 'projects': return { id, name: '', role: '', period: { start: ymd, end: ymd }, summary: '', tags: [], subprojects: [{ id: id + '_s1', name: '', role: '', summary: '', tags: [], bullets: [''], links: [] }], links: [], coverUrl: '', featured: true };
    case 'credentials': return { id, title: '', issuer: '', date: undefined, url: '', description: '' };
    case 'languages': return { id, name: '', proficiency: '', level: 3 };
    case 'portfolio': return { id, title: '', imageUrl: '', link: '', description: '' };
    case 'custom': return { id, title: '', subtitle: '', period: undefined, body: '' };
  }
}

/* ---------- 列表头摘要 ---------- */
function summarizeItem(variant: ListVariant, item: unknown): string {
  const i = item as Record<string, unknown>;
  switch (variant) {
    case 'education': return [i.school, i.major, i.degree].filter(Boolean).join(' · ') || '（未填写）';
    case 'experience': return [i.org, i.role].filter(Boolean).join(' · ') || '（未填写）';
    case 'projects': return (i.name as string) || '（未填写）';
    case 'credentials': return [i.title, i.issuer].filter(Boolean).join(' · ') || '（未填写）';
    case 'languages': return (i.name as string) || '（未填写）';
    case 'portfolio': return (i.title as string) || '（未填写）';
    case 'custom': return (i.title as string) || '（未填写）';
  }
}

/* ---------- 各变体表单 ---------- */
function ItemFields({ variant, item, onChange, editor }: { variant: ListVariant; item: { id: string }; onChange: (next: unknown) => void; editor: Editor }) {
  const set = (patch: Record<string, unknown>) => onChange({ ...item, ...patch });
  switch (variant) {
    case 'education': {
      const e = item as Extract<Module, { type: 'education' }>['items'][number];
      return (
        <div className={`${s.formGrid} ${s.formGrid3}`}>
          <Field label="学校" required className={s.span2} error={requiredHint(e, 'school')}><input className={s.input} value={e.school} maxLength={80} onChange={(ev) => set({ school: ev.target.value })} /></Field>
          <Field label="学位">
            <select className={s.select} value={e.degree} onChange={(ev) => set({ degree: ev.target.value })}>
              {['本科', '硕士', '博士', '大专', '高中'].map((d) => <option key={d}>{d}</option>)}
            </select>
          </Field>
          <Field label="专业"><input className={s.input} value={e.major} maxLength={60} onChange={(ev) => set({ major: ev.target.value })} /></Field>
          <Field label="开始"><DatePicker value={e.period.start} onChange={(v) => set({ period: { ...e.period, start: v ?? '' } })} precision={precisionOf(e.period.start)} /></Field>
          <Field label="结束"><DatePicker value={e.period.end} onChange={(v) => set({ period: { ...e.period, end: v } })} allowNow precision={precisionOf(e.period.end)} /></Field>
          <Field label="GPA"><input className={s.input} value={e.gpa} maxLength={20} placeholder="可选" onChange={(ev) => set({ gpa: ev.target.value })} /></Field>
          <Field label="主修课程" className={s.span2}><TagsInput value={e.courses} onChange={(courses) => set({ courses })} /></Field>
          <Field label="荣誉" className={s.spanFull}><input className={s.input} value={e.honors} maxLength={200} onChange={(ev) => set({ honors: ev.target.value })} /></Field>
        </div>
      );
    }
    case 'experience': {
      const e = item as Extract<Module, { type: 'experience' }>['items'][number];
      return (
        <div className={`${s.formGrid} ${s.formGrid3}`}>
          <Field label="公司 / 组织" required error={requiredHint(e, 'org')}><input className={s.input} value={e.org} maxLength={60} onChange={(ev) => set({ org: ev.target.value })} /></Field>
          <Field label="职位" required><input className={s.input} value={e.role} maxLength={60} onChange={(ev) => set({ role: ev.target.value })} /></Field>
          <Field label="地点"><input className={s.input} value={e.location} maxLength={40} onChange={(ev) => set({ location: ev.target.value })} /></Field>
          <Field label="开始"><DatePicker value={e.period.start} onChange={(v) => set({ period: { ...e.period, start: v ?? '' } })} precision={precisionOf(e.period.start)} /></Field>
          <Field label="结束"><DatePicker value={e.period.end} onChange={(v) => set({ period: { ...e.period, end: v } })} allowNow precision={precisionOf(e.period.end)} /></Field>
          <Field label="公司链接"><input className={s.input} type="url" placeholder="https://" maxLength={300} value={e.url} onChange={(ev) => set({ url: ev.target.value })} /></Field>
          <Field label="技术栈 / 标签" className={s.spanFull}><TagsInput value={e.tags} onChange={(tags) => set({ tags })} /></Field>
          <Field label="参与的项目" className={s.spanFull} help="每段实习可拆成多个项目，每个项目各自的要点会实时检测">
            <SubProjectsEditor value={e.subprojects} onChange={(subprojects) => set({ subprojects })} newId={editor.newId} noun="项目" />
          </Field>
          <div className={s.spanFull}><SwitchRow title="展示页精选" desc="开启后在展示页「精选经历」中优先显示" checked={e.featured} onChange={(featured) => set({ featured })} /></div>
        </div>
      );
    }
    case 'projects': {
      const p = item as Extract<Module, { type: 'projects' }>['items'][number];
      return (
        <div className={`${s.formGrid} ${s.formGrid3}`}>
          <Field label="项目名称" required className={s.span2} error={requiredHint(p, 'name')}><input className={s.input} value={p.name} maxLength={80} onChange={(ev) => set({ name: ev.target.value })} /></Field>
          <Field label="角色"><input className={s.input} value={p.role} maxLength={60} onChange={(ev) => set({ role: ev.target.value })} /></Field>
          <Field label="开始"><DatePicker value={p.period.start} onChange={(v) => set({ period: { ...p.period, start: v ?? '' } })} precision={precisionOf(p.period.start)} /></Field>
          <Field label="结束"><DatePicker value={p.period.end} onChange={(v) => set({ period: { ...p.period, end: v } })} allowNow precision={precisionOf(p.period.end)} /></Field>
          <Field label="封面图 URL"><input className={s.input} type="url" placeholder="https://" maxLength={500} value={p.coverUrl} onChange={(ev) => set({ coverUrl: ev.target.value })} /></Field>
          <Field label="一句话介绍" className={s.spanFull}><input className={s.input} value={p.summary} maxLength={300} onChange={(ev) => set({ summary: ev.target.value })} /></Field>
          <Field label="技术栈" className={s.spanFull}><TagsInput value={p.tags} onChange={(tags) => set({ tags })} /></Field>
          <Field label="子模块 / 分工" className={s.spanFull} help="大项目可拆成多个子模块，每个模块各自的要点">
            <SubProjectsEditor value={p.subprojects} onChange={(subprojects) => set({ subprojects })} newId={editor.newId} noun="模块" />
          </Field>
          <Field label="链接" className={s.spanFull}><LinksEditor value={p.links} onChange={(links) => set({ links })} /></Field>
          <div className={s.spanFull}><SwitchRow title="展示页精选" desc="开启后在展示页首屏「精选项目」中显示" checked={p.featured} onChange={(featured) => set({ featured })} /></div>
        </div>
      );
    }
    case 'credentials': {
      const c = item as Extract<Module, { type: 'credentials' }>['items'][number];
      return (
        <div className={`${s.formGrid} ${s.formGrid3}`}>
          <Field label="名称" required className={s.span2} error={requiredHint(c, 'title')}><input className={s.input} value={c.title} maxLength={80} onChange={(ev) => set({ title: ev.target.value })} /></Field>
          <Field label="颁发机构"><input className={s.input} value={c.issuer} maxLength={60} onChange={(ev) => set({ issuer: ev.target.value })} /></Field>
          <Field label="获得时间"><DatePicker value={c.date ?? null} onChange={(v) => set({ date: v ?? undefined })} placeholder="选择日期" precision={precisionOf(c.date)} /></Field>
          <Field label="链接"><input className={s.input} type="url" placeholder="https://" maxLength={300} value={c.url} onChange={(ev) => set({ url: ev.target.value })} /></Field>
          <Field label="说明" className={s.spanFull}><input className={s.input} value={c.description} maxLength={200} onChange={(ev) => set({ description: ev.target.value })} /></Field>
        </div>
      );
    }
    case 'languages': {
      const l = item as Extract<Module, { type: 'languages' }>['items'][number];
      return (
        <div className={`${s.formGrid} ${s.formGrid3}`}>
          <Field label="语言" required error={requiredHint(l, 'name')}><input className={s.input} value={l.name} maxLength={30} onChange={(ev) => set({ name: ev.target.value })} /></Field>
          <Field label="水平说明" className={s.span2}><input className={s.input} value={l.proficiency} maxLength={30} placeholder="如 CET-6 · 可流畅阅读" onChange={(ev) => set({ proficiency: ev.target.value })} /></Field>
          <Field label="等级">
            <select className={s.select} value={l.level ?? ''} onChange={(ev) => set({ level: ev.target.value ? Number(ev.target.value) : undefined })}>
              <option value="">不显示</option>
              {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
            </select>
          </Field>
        </div>
      );
    }
    case 'portfolio': {
      const p = item as Extract<Module, { type: 'portfolio' }>['items'][number];
      return (
        <div className={`${s.formGrid} ${s.formGrid3}`}>
          <Field label="作品标题" required className={s.span2} error={requiredHint(p, 'title')}><input className={s.input} value={p.title} maxLength={80} onChange={(ev) => set({ title: ev.target.value })} /></Field>
          <Field label="图片 URL" required error={requiredHint(p, 'imageUrl')}><input className={s.input} type="url" placeholder="https://" maxLength={500} value={p.imageUrl} onChange={(ev) => set({ imageUrl: ev.target.value })} /></Field>
          <Field label="外链" className={s.span2}><input className={s.input} type="url" placeholder="https://" maxLength={300} value={p.link} onChange={(ev) => set({ link: ev.target.value })} /></Field>
          <Field label="说明" className={s.spanFull}><input className={s.input} value={p.description} maxLength={200} onChange={(ev) => set({ description: ev.target.value })} /></Field>
        </div>
      );
    }
    case 'custom': {
      const c = item as Extract<Module, { type: 'custom' }>['items'][number];
      return (
        <div className={s.formGrid}>
          <Field label="标题" required><input className={s.input} value={c.title} maxLength={80} onChange={(ev) => set({ title: ev.target.value })} /></Field>
          <Field label="副标题"><input className={s.input} value={c.subtitle} maxLength={80} onChange={(ev) => set({ subtitle: ev.target.value })} /></Field>
          <Field label="开始"><DatePicker value={c.period?.start ?? null} onChange={(v) => set({ period: v ? { ...(c.period ?? { end: null }), start: v } : c.period })} placeholder="可选" precision={precisionOf(c.period?.start)} /></Field>
          <Field label="结束"><DatePicker value={c.period?.end ?? null} onChange={(v) => set({ period: c.period ? { ...c.period, end: v } : c.period })} allowNow placeholder="可选" precision={precisionOf(c.period?.end)} /></Field>
          <Field label="正文" className={s.spanFull}><textarea className={s.textarea} rows={3} maxLength={1000} value={c.body} onChange={(ev) => set({ body: ev.target.value })} /></Field>
        </div>
      );
    }
  }
}

/* ============================================================
   专业技能
   ============================================================ */

function SkillsEditor({ module, editor }: EditorProps & { module: Extract<Module, { type: 'skills' }> }) {
  const data = module.items;
  const set = (patch: Partial<typeof data>) => editor.updateModuleItems(module.id, () => ({ ...data, ...patch }));
  const [editingGroup, setEditingGroup] = useState<string | null>(data.groups[0]?.id ?? null);

  const addGroup = () => {
    const id = editor.newId('sg');
    set({ groups: [...data.groups, { id, name: '新分组', skills: [] }] });
    setEditingGroup(id);
  };

  const updateGroup = (gid: string, patch: Partial<(typeof data.groups)[number]>) =>
    set({ groups: data.groups.map((g) => (g.id === gid ? { ...g, ...patch } : g)) });

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <SwitchRow title="显示熟练度等级" desc="开启后每项技能可设置 1 到 5 星；展示页默认不显示，用项目证明熟练度更可信" checked={data.showLevels} onChange={(showLevels) => set({ showLevels })} />
      {data.groups.map((g) => {
        const isEditing = editingGroup === g.id;
        return (
          <div key={g.id} style={{ border: '1px solid var(--line)', borderRadius: 'var(--radius-md)', padding: '14px 16px', background: 'var(--bg-elev)', borderColor: isEditing ? 'var(--accent)' : undefined }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: isEditing ? 12 : 0, cursor: 'pointer' }} onClick={() => setEditingGroup(isEditing ? null : g.id)}>
              <input
                value={g.name}
                maxLength={30}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => updateGroup(g.id, { name: e.target.value })}
                aria-label="分组名称"
                style={{ border: '1px solid transparent', borderRadius: 4, padding: '2px 6px', marginLeft: -6, outline: 'none', font: 'inherit', fontWeight: 500, fontSize: 13, background: 'transparent', color: 'var(--fg)' }}
                onFocus={(e) => (e.currentTarget.style.borderColor = 'var(--accent)')}
                onBlur={(e) => (e.currentTarget.style.borderColor = 'transparent')}
              />
              <span style={{ fontSize: 11, color: 'var(--fg-3)' }}>{g.skills.length} 项</span>
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 2 }} onClick={(e) => e.stopPropagation()}>
                <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => set({ groups: data.groups.filter((x) => x.id !== g.id) })} aria-label="删除分组"><Icon name="trash" size={14} /></button>
                <Icon name={isEditing ? 'chevronUp' : 'chevronDown'} size={14} style={{ color: 'var(--fg-3)', marginLeft: 4 }} />
              </div>
            </div>
            {isEditing && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }} onClick={(e) => e.stopPropagation()}>
                {g.skills.map((sk, i) => (
                  <div key={i} style={{ display: 'grid', gridTemplateColumns: data.showLevels ? '140px minmax(0, 1fr) 110px auto' : '140px minmax(0, 1fr) auto', gap: 8, alignItems: 'center' }}>
                    <input className={s.input} value={sk.name} maxLength={30} placeholder="技能名" onChange={(e) => updateGroup(g.id, { skills: g.skills.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} aria-label="技能名" />
                    <input className={s.input} value={sk.note} maxLength={60} placeholder="补充说明，如：Hooks / 并发特性" onChange={(e) => updateGroup(g.id, { skills: g.skills.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)) })} aria-label="技能说明" />
                    {data.showLevels && (
                      <select className={s.select} value={sk.level ?? ''} onChange={(e) => updateGroup(g.id, { skills: g.skills.map((x, j) => (j === i ? { ...x, level: e.target.value ? Number(e.target.value) : undefined } : x)) })} aria-label="等级">
                        <option value="">不评级</option>
                        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{'★'.repeat(n)}</option>)}
                      </select>
                    )}
                    <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => updateGroup(g.id, { skills: g.skills.filter((_, j) => j !== i) })} aria-label="删除技能"><Icon name="x" size={14} /></button>
                  </div>
                ))}
                <button type="button" className={s.btn} style={{ alignSelf: 'flex-start', borderStyle: 'dashed', borderColor: 'var(--fg-3)', background: 'transparent', color: 'var(--fg-2)' }} onClick={() => updateGroup(g.id, { skills: [...g.skills, { name: '', note: '', level: undefined }] })}>
                  <Icon name="plus" size={14} />
                  添加技能
                </button>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className={s.btn} style={{ alignSelf: 'flex-start', borderStyle: 'dashed', borderColor: 'var(--fg-3)', background: 'transparent', color: 'var(--fg-2)' }} onClick={addGroup}>
        <Icon name="plus" size={14} />
        添加分组
      </button>
    </div>
  );
}

/* ---------- 导出给"添加模块"菜单 ---------- */
export const ADDABLE_TYPES = MODULE_ORDER.filter((t) => MODULE_META[t].deletable);
