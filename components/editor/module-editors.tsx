'use client';

import { useEffect, useRef, useState } from 'react';
import s from '@/components/ui/ui.module.css';
import f from './fields.module.css';
import { Field, TagsInput, SwitchRow } from '@/components/ui/form';
import { DatePicker } from '@/components/ui/date-picker';
import { Icon } from '@/components/ui/icon';
import { LinksEditor, SubProjectsEditor } from './shared';
import { RichTextEditor } from './rich-text-editor';
import { ImageUrlField } from './image-field';
import { MODULE_ORDER, MODULE_META, type Module } from '@/lib/resume/schema';
import type { Editor } from '@/lib/resume/editor';
import type { LocateRequest } from '@/lib/resume/checkup';

/** 日期精度由值推断：'YYYY-MM' → 月，其余（含空）→ 天 */
function precisionOf(v: string | null | undefined): 'day' | 'month' {
  return v && /^\d{4}-\d{2}$/.test(v) ? 'month' : 'day';
}

/** 经历 / 项目的工作时间统一按月份粒度编辑（旧的天级值先截到月） */
function monthOf(v: string | null | undefined): string | null {
  return v ? v.slice(0, 7) : null;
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
  /** 体检面板「定位」请求：目标模块据此展开到对应条目 / 子项目 / 要点 */
  locate?: LocateRequest | null;
}

export function ModuleEditor({ module, editor, locate }: EditorProps) {
  const here = locate && 'moduleId' in locate.target && locate.target.moduleId === module.id ? locate : null;
  const target = here?.target;
  const listTarget = target && (target.kind === 'item' || target.kind === 'bullet') ? target : null;
  // 定位请求带新 nonce 时重挂载列表编辑器：展开状态在 useState 初始化里直接取到目标条目，不用 effect 里 setState
  const listKey = listTarget && here ? `locate-${here.nonce}` : 'list';
  switch (module.type) {
    case 'basics': return <BasicsEditor module={module} editor={editor} />;
    case 'about': return <AboutEditor module={module} editor={editor} />;
    case 'education': return <ListEditor key={listKey} module={module} editor={editor} variant="education" locate={here} />;
    case 'experience': return <ListEditor key={listKey} module={module} editor={editor} variant="experience" locate={here} />;
    case 'projects': return <ListEditor key={listKey} module={module} editor={editor} variant="projects" locate={here} />;
    case 'skills': return <SkillsEditor module={module} editor={editor} />;
    case 'credentials': return <ListEditor key={listKey} module={module} editor={editor} variant="credentials" locate={here} />;
    case 'languages': return <ListEditor key={listKey} module={module} editor={editor} variant="languages" locate={here} />;
    case 'portfolio': return <ListEditor key={listKey} module={module} editor={editor} variant="portfolio" locate={here} />;
    case 'custom': return <ListEditor key={listKey} module={module} editor={editor} variant="custom" locate={here} />;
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
        <input className={s.input} data-basics-field="name" value={b.name} maxLength={30} onChange={(e) => set({ name: e.target.value })} />
      </Field>
      <Field label="求职头衔" help="展示页 Hero 主标题下方的一行字">
        <input className={s.input} value={b.headline} maxLength={60} onChange={(e) => set({ headline: e.target.value })} />
      </Field>
      <Field label="一句话简介" className={s.spanFull} help={`${b.summary.length} / 300 字，建议 80 字以内`}>
        <textarea className={s.textarea} rows={3} maxLength={300} value={b.summary} onChange={(e) => set({ summary: e.target.value })} />
      </Field>
      <Field label="所在城市">
        <input className={s.input} value={b.location} maxLength={40} onChange={(e) => set({ location: e.target.value })} />
      </Field>
      <Field label="头像 URL" help="留空则显示姓名首字；也可以直接上传">
        <div data-basics-field="avatar">
          <ImageUrlField value={b.avatarUrl} onChange={(v) => set({ avatarUrl: v })} placeholder="https:// 或点上传" />
        </div>
      </Field>
      <Field label="邮箱">
        <input className={s.input} type="email" data-basics-field="email" value={b.email} maxLength={80} onChange={(e) => set({ email: e.target.value })} />
      </Field>
      <Field label="电话">
        <input className={s.input} data-basics-field="phone" value={b.phone} maxLength={30} onChange={(e) => set({ phone: e.target.value })} />
      </Field>
      <Field label="社交链接" className={s.spanFull} help="输入格式：标签,URL，例如 GitHub,https://github.com/me；没写协议头会自动补 https://">
        <div data-basics-field="links">
          <LinksEditor value={b.links} onChange={(links) => set({ links })} max={10} />
        </div>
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

function ListEditor({ module, editor, variant, locate }: ListEditorProps) {
  const items = module.items as { id: string }[];
  const target = locate?.target;
  const locateItem = target && (target.kind === 'item' || target.kind === 'bullet') ? target : null;
  const [expandedId, setExpandedId] = useState<string | null>(locateItem?.itemId ?? items[0]?.id ?? null);
  const listRef = useRef<HTMLDivElement>(null);

  // 定位到某条（item）或旧数据遗留的要点目标：滚到卡片并聚焦对应编辑框
  useEffect(() => {
    if (!locate || (locate.target.kind !== 'item' && locate.target.kind !== 'bullet')) return;
    const target = locate.target;
    const itemId = target.itemId;
    const raf = requestAnimationFrame(() => {
      const card = listRef.current?.querySelector<HTMLElement>(`[data-item-id="${itemId}"]`);
      if (!card) return;
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (target.kind === 'bullet') {
        const sub = card.querySelector<HTMLElement>(`[data-subproject-id="${target.subId}"]`);
        const editable = (sub ?? card).querySelector<HTMLElement>('[data-rich-text-input]')
          ?? card.querySelector<HTMLElement>('[data-rich-text-input], input, textarea, select');
        editable?.focus({ preventScroll: true });
        return;
      }
      card.querySelector<HTMLElement>('input, textarea, [data-rich-text-input], select')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [locate]);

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
    <div className={f.stack12} ref={listRef}>
      {items.map((item, index) => {
        const isExpanded = expandedId === item.id;
        return (
          <article key={item.id} data-item-id={item.id} className={`${f.card} ${isExpanded && f.cardOpen}`}>
            {/* 标题区是真按钮（键盘可达），点击统一冒泡到 header 处理，避免双触发 */}
            <header className={`${f.cardHead} ${isExpanded && f.cardHeadOpen}`} onClick={() => setExpandedId(isExpanded ? null : item.id)}>
              <button type="button" className={f.cardToggle} aria-expanded={isExpanded}>
                <span className={f.cardIndex}>{String(index + 1).padStart(2, '0')}</span>
                <span className={`${f.cardTitle} ${summarizeItem(variant, item) !== '（未填写）' && f.cardTitleFilled}`}>{summarizeItem(variant, item)}</span>
              </button>
              <div className={f.cardActions} onClick={(e) => e.stopPropagation()}>
                <button type="button" className={s.iconBtn} onClick={() => moveItem(item.id, -1)} disabled={index === 0} aria-label="上移"><Icon name="up" size={14} /></button>
                <button type="button" className={s.iconBtn} onClick={() => moveItem(item.id, 1)} disabled={index === items.length - 1} aria-label="下移"><Icon name="down" size={14} /></button>
                <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => removeItem(item.id)} aria-label="删除"><Icon name="trash" size={14} /></button>
                <Icon name={isExpanded ? 'chevronUp' : 'chevronDown'} size={14} className={f.cardChevron} />
              </div>
            </header>
            {isExpanded && (
              <div onClick={(e) => e.stopPropagation()}>
                <ItemFields variant={variant} item={item} editor={editor} locate={locate} onChange={(next) => editor.updateModuleItems(module.id, (prev) => (prev as { id: string }[]).map((i) => (i.id === item.id ? next : i)))} />
              </div>
            )}
          </article>
        );
      })}
      <button type="button" className={`${s.btn} ${f.addBtn}`} onClick={addItem}>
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
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  switch (variant) {
    case 'education': return { id, school: '', degree: '本科', major: '', period: { start: ymd, end: ymd }, gpa: '', courses: [], honors: '' };
    case 'experience': return { id, org: '', role: '', department: '', location: '', period: { start: ym, end: ym }, detail: '', submoduleMode: false, url: '', tags: [], subprojects: [], featured: false };
    case 'projects': return { id, name: '', role: '', department: '', location: '', period: { start: ym, end: ym }, detail: '', submoduleMode: false, summary: '', tags: [], subprojects: [], links: [], coverUrl: '', featured: true };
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
function ItemFields({ variant, item, onChange, editor, locate }: { variant: ListVariant; item: { id: string }; onChange: (next: unknown) => void; editor: Editor; locate?: LocateRequest | null }) {
  const set = (patch: Record<string, unknown>) => onChange({ ...item, ...patch });
  // 只有「定位到这条要点」才需要把目标传给子项目编辑器（重新挂载时直接展开对应子项目和要点）
  const locateBullet = locate && locate.target.kind === 'bullet' && locate.target.itemId === item.id ? locate.target : null;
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
          <Field label="公司名称" required className={s.spanFull} error={requiredHint(e, 'org')}><input className={s.input} value={e.org} maxLength={60} placeholder="请填写" onChange={(ev) => set({ org: ev.target.value })} /></Field>
          <Field label="职位名称" className={s.spanFull}><input className={s.input} value={e.role} maxLength={60} placeholder="请输入" onChange={(ev) => set({ role: ev.target.value })} /></Field>
          <Field label="所在部门"><input className={s.input} value={e.department ?? ''} maxLength={60} placeholder="选填" onChange={(ev) => set({ department: ev.target.value })} /></Field>
          <Field label="所在城市"><input className={s.input} value={e.location} maxLength={40} placeholder="请输入" onChange={(ev) => set({ location: ev.target.value })} /></Field>
          <Field label="工作时间" className={s.spanFull}>
            <div className={f.periodRow}>
              <DatePicker value={monthOf(e.period.start)} onChange={(v) => set({ period: { ...e.period, start: v ?? '' } })} precision="month" placeholder="请选择开始日期" />
              <span className={f.periodDash} aria-hidden="true">—</span>
              <DatePicker value={monthOf(e.period.end)} onChange={(v) => set({ period: { ...e.period, end: v } })} allowNow precision="month" placeholder="请选择结束日期" />
            </div>
          </Field>
          <Field label="内容" className={s.spanFull}>
            <RichTextEditor value={e.detail ?? ''} onChange={(detail) => set({ detail })} placeholder="填写工作内容、负责的项目与结果…" ariaLabel="实习或工作经历内容" />
          </Field>
          <div className={`${s.spanFull} ${f.modeRow}`}>
            <SwitchRow
              title="子模块模式"
              desc="开启后可把这段经历拆成多个子模块，每个子模块填写名称、角色和内容；关闭会保留数据但不在预览中显示"
              checked={e.submoduleMode}
              onChange={(submoduleMode) => set({
                submoduleMode,
                ...(submoduleMode && e.subprojects.length === 0 ? { subprojects: [{ id: editor.newId('sub'), name: '', role: '', detail: '', summary: '', tags: [], bullets: [], links: [] }] } : {}),
              })}
            />
          </div>
          {e.submoduleMode && (
            <Field label="子模块" className={s.spanFull}>
              <SubProjectsEditor value={e.subprojects} onChange={(subprojects) => set({ subprojects })} newId={editor.newId} noun="子模块" openId={locateBullet?.subId ?? null} />
            </Field>
          )}
        </div>
      );
    }
    case 'projects': {
      const p = item as Extract<Module, { type: 'projects' }>['items'][number];
      return (
        <div className={`${s.formGrid} ${s.formGrid3}`}>
          <Field label="经历名称" required className={s.spanFull} error={requiredHint(p, 'name')}><input className={s.input} value={p.name} maxLength={80} placeholder="请填写" onChange={(ev) => set({ name: ev.target.value })} /></Field>
          <Field label="你的角色" className={s.spanFull}><input className={s.input} value={p.role} maxLength={60} placeholder="请输入" onChange={(ev) => set({ role: ev.target.value })} /></Field>
          <Field label="所在部门"><input className={s.input} value={p.department ?? ''} maxLength={60} placeholder="选填" onChange={(ev) => set({ department: ev.target.value })} /></Field>
          <Field label="所在城市"><input className={s.input} value={p.location ?? ''} maxLength={40} placeholder="请输入" onChange={(ev) => set({ location: ev.target.value })} /></Field>
          <Field label="工作时间" className={s.spanFull}>
            <div className={f.periodRow}>
              <DatePicker value={monthOf(p.period.start)} onChange={(v) => set({ period: { ...p.period, start: v ?? '' } })} precision="month" placeholder="请选择开始日期" />
              <span className={f.periodDash} aria-hidden="true">—</span>
              <DatePicker value={monthOf(p.period.end)} onChange={(v) => set({ period: { ...p.period, end: v } })} allowNow precision="month" placeholder="请选择结束日期" />
            </div>
          </Field>
          <Field label="内容" className={s.spanFull}>
            <RichTextEditor value={p.detail ?? ''} onChange={(detail) => set({ detail })} placeholder="填写项目内容、你的职责与结果…" ariaLabel="项目经历内容" />
          </Field>
          <div className={`${s.spanFull} ${f.modeRow}`}>
            <SwitchRow
              title="子模块模式"
              desc="开启后可把这段经历拆成多个子模块，每个子模块填写名称、角色和内容；关闭会保留数据但不在预览中显示"
              checked={p.submoduleMode}
              onChange={(submoduleMode) => set({
                submoduleMode,
                ...(submoduleMode && p.subprojects.length === 0 ? { subprojects: [{ id: editor.newId('sub'), name: '', role: '', detail: '', summary: '', tags: [], bullets: [], links: [] }] } : {}),
              })}
            />
          </div>
          {p.submoduleMode && (
            <Field label="子模块" className={s.spanFull}>
              <SubProjectsEditor value={p.subprojects} onChange={(subprojects) => set({ subprojects })} newId={editor.newId} noun="子模块" openId={locateBullet?.subId ?? null} />
            </Field>
          )}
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
          <Field label="图片 URL" required error={requiredHint(p, 'imageUrl')}><ImageUrlField value={p.imageUrl} onChange={(v) => set({ imageUrl: v })} /></Field>
          <Field label="外链" className={s.span2}><input className={s.input} type="url" placeholder="https://" maxLength={300} value={p.link} onChange={(ev) => set({ link: ev.target.value })} /></Field>
          <Field label="说明" className={s.spanFull}><input className={s.input} value={p.description} maxLength={200} onChange={(ev) => set({ description: ev.target.value })} /></Field>
        </div>
      );
    }
    case 'custom': {
      const c = item as Extract<Module, { type: 'custom' }>['items'][number];
      return (
        <div className={s.formGrid}>
          <Field label="标题" required error={requiredHint(c, 'title')}><input className={s.input} value={c.title} maxLength={80} onChange={(ev) => set({ title: ev.target.value })} /></Field>
          <Field label="副标题"><input className={s.input} value={c.subtitle} maxLength={80} onChange={(ev) => set({ subtitle: ev.target.value })} /></Field>
          <Field label="开始"><DatePicker value={c.period?.start ?? null} onChange={(v) => set({ period: v ? { ...(c.period ?? { end: null }), start: v } : c.period })} placeholder="可选" precision={precisionOf(c.period?.start)} /></Field>
          {/* period 整体可选：没有开始时间时不把空的结束当成"至今"；先选结束也能生效（开始留空） */}
          <Field label="结束"><DatePicker value={c.period?.end ?? null} onChange={(v) => set({ period: c.period ? { ...c.period, end: v } : v ? { start: '', end: v } : undefined })} allowNow={!!c.period?.start} placeholder="可选" precision={precisionOf(c.period?.end)} /></Field>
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
    <div className={f.stack14}>
      <SwitchRow title="显示熟练度等级" desc="开启后每项技能可设置 1 到 5 星；展示页默认不显示，用项目证明熟练度更可信" checked={data.showLevels} onChange={(showLevels) => set({ showLevels })} />
      {data.groups.map((g) => {
        const isEditing = editingGroup === g.id;
        return (
          <div key={g.id} className={`${f.card} ${isEditing && f.cardOpen}`}>
            <div className={`${f.cardHead} ${isEditing && f.cardHeadOpen}`} onClick={() => setEditingGroup(isEditing ? null : g.id)}>
              <input
                className={f.groupName}
                value={g.name}
                maxLength={30}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => updateGroup(g.id, { name: e.target.value })}
                aria-label="分组名称"
              />
              <span className={f.groupCount}>{g.skills.length} 项</span>
              <div className={f.cardActions} onClick={(e) => e.stopPropagation()}>
                <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => set({ groups: data.groups.filter((x) => x.id !== g.id) })} aria-label="删除分组"><Icon name="trash" size={14} /></button>
                <button type="button" className={f.cardChevronBtn} onClick={() => setEditingGroup(isEditing ? null : g.id)} aria-expanded={isEditing} aria-label={isEditing ? '收起分组' : '展开分组'}>
                  <Icon name={isEditing ? 'chevronUp' : 'chevronDown'} size={14} />
                </button>
              </div>
            </div>
            {isEditing && (
              <div className={f.stack8} onClick={(e) => e.stopPropagation()}>
                {g.skills.map((sk, i) => (
                  <div key={i} className={`${f.skillRow} ${data.showLevels && f.skillRowLevels}`}>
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
                <button type="button" className={`${s.btn} ${f.addBtn}`} onClick={() => updateGroup(g.id, { skills: [...g.skills, { name: '', note: '', level: undefined }] })}>
                  <Icon name="plus" size={14} />
                  添加技能
                </button>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className={`${s.btn} ${f.addBtn}`} onClick={addGroup}>
        <Icon name="plus" size={14} />
        添加分组
      </button>
    </div>
  );
}

/* ---------- 导出给"添加模块"菜单 ---------- */
export const ADDABLE_TYPES = MODULE_ORDER.filter((t) => MODULE_META[t].deletable);
