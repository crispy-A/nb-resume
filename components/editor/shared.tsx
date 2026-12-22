'use client';

import { useState } from 'react';
import s from '@/components/ui/ui.module.css';
import f from './fields.module.css';
import { Icon } from '@/components/ui/icon';
import { RichTextEditor } from './rich-text-editor';

/* ---------- LinksEditor：label + url 列表 ---------- */
export interface LinkValue {
  label: string;
  url: string;
}

export function LinksEditor({ value, onChange, max = 5, compact }: { value: LinkValue[]; onChange: (v: LinkValue[]) => void; max?: number; compact?: boolean }) {
  const update = (i: number, patch: Partial<LinkValue>) => onChange(value.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  return (
    <div className={f.stack6}>
      {value.map((l, i) => (
        <div key={i} className={`${f.linkRow} ${compact && f.linkRowCompact}`}>
          <input className={s.input} value={l.label} maxLength={40} placeholder="标签" onChange={(e) => update(i, { label: e.target.value })} aria-label="链接标签" />
          <input className={s.input} type="url" value={l.url} maxLength={500} placeholder="https://" onChange={(e) => update(i, { url: e.target.value })} aria-label="链接地址" />
          <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => remove(i)} aria-label="删除链接">
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      {value.length < max && (
        <button type="button" className={`${s.btn} ${f.addBtn}`} onClick={() => onChange([...value, { label: '', url: '' }])}>
          <Icon name="plus" size={14} />
          添加链接
        </button>
      )}
    </div>
  );
}

/* ---------- SubProjectsEditor：可选的二级子模块（只保留名称 / 角色 / 通用编辑框） ---------- */
export interface SubProjectValue {
  id: string;
  name: string;
  role: string;
  detail?: string;
  /** 旧字段保持可选：切换模式 / 旧数据仍可原样保留 */
  summary?: string;
  tags?: string[];
  bullets?: string[];
  links?: LinkValue[];
}

export function SubProjectsEditor({ value, onChange, newId, noun = '子模块' }: { value: SubProjectValue[]; onChange: (v: SubProjectValue[]) => void; newId: (p: string) => string; noun?: string }) {
  const [openId, setOpenId] = useState<string | null>(value[0]?.id ?? null);
  const update = (id: string, patch: Partial<SubProjectValue>) => onChange(value.map((sp) => (sp.id === id ? { ...sp, ...patch } : sp)));
  const remove = (id: string) => onChange(value.filter((sp) => sp.id !== id));
  const move = (id: string, dir: -1 | 1) => {
    const idx = value.findIndex((sp) => sp.id === id);
    const to = idx + dir;
    if (idx < 0 || to < 0 || to >= value.length) return;
    const next = [...value];
    [next[idx], next[to]] = [next[to], next[idx]];
    onChange(next);
  };
  const add = () => {
    const id = newId('sub');
    onChange([...value, { id, name: '', role: '', detail: '', summary: '', tags: [], bullets: [], links: [] }]);
    setOpenId(id);
  };

  return (
    <div className={f.stack8}>
      {value.map((sp, i) => {
        const isOpen = openId === sp.id;
        return (
          <div key={sp.id} className={`${f.card} ${f.cardSm} ${isOpen && f.cardSmOpen}`} data-subproject-id={sp.id}>
            {/* 标题区是真按钮（键盘可达），点击统一冒泡到外层处理，避免双触发 */}
            <div className={`${f.cardHead} ${f.cardHeadSm}`} onClick={() => setOpenId(isOpen ? null : sp.id)}>
              <button type="button" className={f.cardToggle} aria-expanded={isOpen}>
                <span className={f.cardIndex}>{String(i + 1).padStart(2, '0')}</span>
                <span className={f.cardIcon}><Icon name="code" size={13} /></span>
                <span className={`${f.cardTitle} ${sp.name && f.cardTitleFilled}`}>
                  {sp.name || `（未命名${noun}）`}
                  {sp.role && <span className={f.cardRole}> · {sp.role}</span>}
                </span>
              </button>
              <div className={f.cardActions} onClick={(e) => e.stopPropagation()}>
                <button type="button" className={s.iconBtn} onClick={() => move(sp.id, -1)} disabled={i === 0} aria-label="上移"><Icon name="up" size={13} /></button>
                <button type="button" className={s.iconBtn} onClick={() => move(sp.id, 1)} disabled={i === value.length - 1} aria-label="下移"><Icon name="down" size={13} /></button>
                <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => remove(sp.id)} aria-label="删除"><Icon name="trash" size={13} /></button>
                <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} size={13} className={f.cardChevron} />
              </div>
            </div>
            {isOpen && (
              <div className={f.cardBody} onClick={(e) => e.stopPropagation()}>
                <div className={s.field}>
                  <label className={s.fieldLabel}>名称</label>
                  <input className={s.input} value={sp.name} maxLength={80} placeholder={`${noun}名称`} onChange={(e) => update(sp.id, { name: e.target.value })} />
                </div>
                <div className={s.field}>
                  <label className={s.fieldLabel}>角色</label>
                  <input className={s.input} value={sp.role} maxLength={60} placeholder="可选" onChange={(e) => update(sp.id, { role: e.target.value })} />
                </div>
                <div className={`${s.field} ${f.cardBodyFull}`}>
                  <div className={s.fieldLabel}>内容</div>
                  <RichTextEditor
                    value={sp.detail ?? ''}
                    onChange={(detail) => update(sp.id, { detail })}
                    placeholder="填写这个子模块的内容…"
                    ariaLabel={`${sp.name || `子模块 ${i + 1}`}内容`}
                  />
                </div>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className={`${s.btn} ${f.addBtn}`} onClick={add}>
        <Icon name="plus" size={14} />
        添加{noun}
      </button>
    </div>
  );
}
