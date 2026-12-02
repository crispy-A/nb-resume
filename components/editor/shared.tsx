'use client';

import { useEffect, useRef, useState } from 'react';
import s from '@/components/ui/ui.module.css';
import { Icon } from '@/components/ui/icon';
import { TagsInput } from '@/components/ui/form';
import { BULLET_MAX, analyzeBullet } from '@/lib/resume/schema';

/* ---------- BulletsEditor：要点编辑 + 实时检测 ---------- */
export function BulletsEditor({ value, onChange, max = 12, placeholder }: { value: string[]; onChange: (v: string[]) => void; max?: number; placeholder?: string }) {
  const update = (i: number, text: string) => onChange(value.map((b, j) => (j === i ? text : b)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = () => {
    if (value.length >= max) return;
    onChange([...value, '']);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {value.map((text, i) => (
        <BulletRow key={i} index={i} text={text} onChange={(t) => update(i, t)} onRemove={() => remove(i)} onEnter={add} canRemove={value.length > 1} placeholder={placeholder} />
      ))}
      {value.length < max && (
        <button type="button" className={s.btn} style={{ alignSelf: 'flex-start', borderStyle: 'dashed', borderColor: 'var(--fg-3)', background: 'transparent', color: 'var(--fg-2)' }} onClick={add}>
          <Icon name="plus" size={14} />
          添加要点
        </button>
      )}
    </div>
  );
}

function BulletRow({ index, text, onChange, onRemove, onEnter, canRemove, placeholder }: { index: number; text: string; onChange: (t: string) => void; onRemove: () => void; onEnter: () => void; canRemove: boolean; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const result = analyzeBullet(text);

  useEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${ta.scrollHeight}px`;
  }, [text]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '26px minmax(0, 1fr) auto',
          gap: 6,
          alignItems: 'start',
          border: '1px solid var(--line)',
          borderRadius: 'var(--radius-sm)',
          background: 'var(--bg-elev)',
          transition: 'border-color var(--dur-fast) var(--ease-out)',
        }}
        onFocus={() => {}}
      >
        <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--fg-3)', paddingTop: 10, textAlign: 'center' }}>{String(index + 1).padStart(2, '0')}</span>
        <textarea
          ref={ref}
          className="bullet-input"
          rows={1}
          value={text}
          maxLength={BULLET_MAX}
          placeholder={placeholder ?? '以动词开头，带一个数字，例如：主导 xx 重构，包体积减少 38%'}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              onEnter();
            }
            if (e.key === 'Backspace' && text === '' && canRemove) {
              e.preventDefault();
              onRemove();
            }
          }}
          style={{
            border: 0,
            background: 'transparent',
            font: 'inherit',
            color: 'var(--fg)',
            padding: '9px 0',
            resize: 'none',
            outline: 'none',
            width: '100%',
            lineHeight: 1.55,
            minHeight: 38,
            overflow: 'hidden',
          }}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, paddingRight: 6, alignSelf: 'center' }}>
          <span className={`${s.badge} ${result.level === 'ok' ? s.badgeOk : result.level === 'warn' ? s.badgeWarn : s.badgeDanger}`}>{result.label}</span>
          <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={onRemove} aria-label="删除要点" disabled={!canRemove} style={{ opacity: canRemove ? undefined : 0 }}>
            <Icon name="x" size={14} />
          </button>
        </div>
      </div>
      {result.issues.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, paddingLeft: 32 }}>
          {result.issues.map((issue, k) => (
            <span key={k} className={`${s.badge} ${issue.level === 'danger' ? s.badgeDanger : s.badgeWarn}`} style={{ fontWeight: 400 }}>
              <Icon name="alert" size={11} />
              {issue.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- LinksEditor：label + url 列表 ---------- */
export interface LinkValue {
  label: string;
  url: string;
}

export function LinksEditor({ value, onChange, max = 5, compact }: { value: LinkValue[]; onChange: (v: LinkValue[]) => void; max?: number; compact?: boolean }) {
  const update = (i: number, patch: Partial<LinkValue>) => onChange(value.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {value.map((l, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: compact ? '90px minmax(0, 1fr) auto' : '100px minmax(0, 1fr) auto', gap: 6, alignItems: 'center' }}>
          <input className={s.input} value={l.label} maxLength={40} placeholder="标签" onChange={(e) => update(i, { label: e.target.value })} aria-label="链接标签" />
          <input className={s.input} type="url" value={l.url} maxLength={500} placeholder="https://" onChange={(e) => update(i, { url: e.target.value })} aria-label="链接地址" />
          <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => remove(i)} aria-label="删除链接">
            <Icon name="x" size={14} />
          </button>
        </div>
      ))}
      {value.length < max && (
        <button type="button" className={s.btn} style={{ alignSelf: 'flex-start', borderStyle: 'dashed', borderColor: 'var(--fg-3)', background: 'transparent', color: 'var(--fg-2)' }} onClick={() => onChange([...value, { label: '', url: '' }])}>
          <Icon name="plus" size={14} />
          添加链接
        </button>
      )}
    </div>
  );
}

/* ---------- SubProjectsEditor：实习 / 项目下的二级子项目 ---------- */
export interface SubProjectValue {
  id: string;
  name: string;
  role: string;
  summary: string;
  tags: string[];
  bullets: string[];
  links: LinkValue[];
}

export function SubProjectsEditor({ value, onChange, newId, noun = '项目' }: { value: SubProjectValue[]; onChange: (v: SubProjectValue[]) => void; newId: (p: string) => string; noun?: string }) {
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
    onChange([...value, { id, name: '', role: '', summary: '', tags: [], bullets: [''], links: [] }]);
    setOpenId(id);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {value.map((sp, i) => {
        const isOpen = openId === sp.id;
        const summaryText = sp.name || `（未命名${noun}）`;
        return (
          <div
            key={sp.id}
            style={{
              border: '1px solid var(--line)',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--bg-elev)',
              transition: 'border-color var(--dur-fast) var(--ease-out)',
              borderColor: isOpen ? 'var(--accent)' : undefined,
            }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '20px 20px minmax(0, 1fr) auto', alignItems: 'center', gap: 6, padding: '6px 8px 6px 4px', cursor: 'pointer' }} onClick={() => setOpenId(isOpen ? null : sp.id)}>
              <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--fg-3)', textAlign: 'center' }}>{String(i + 1).padStart(2, '0')}</span>
              <Icon name="code" size={13} style={{ color: 'var(--accent)' }} />
              <span style={{ fontSize: 13, fontWeight: 500, color: sp.name ? 'var(--fg)' : 'var(--fg-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {summaryText}
                {sp.role && <span style={{ fontWeight: 400, color: 'var(--fg-3)' }}> · {sp.role}</span>}
                <span style={{ fontWeight: 400, color: 'var(--fg-3)', fontSize: 11, marginLeft: 8 }}>{sp.bullets.filter(Boolean).length} 条要点</span>
              </span>
              <div style={{ display: 'flex', gap: 0 }} onClick={(e) => e.stopPropagation()}>
                <button type="button" className={s.iconBtn} onClick={() => move(sp.id, -1)} disabled={i === 0} aria-label="上移"><Icon name="up" size={13} /></button>
                <button type="button" className={s.iconBtn} onClick={() => move(sp.id, 1)} disabled={i === value.length - 1} aria-label="下移"><Icon name="down" size={13} /></button>
                <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={() => remove(sp.id)} aria-label="删除"><Icon name="trash" size={13} /></button>
                <Icon name={isOpen ? 'chevronUp' : 'chevronDown'} size={13} style={{ color: 'var(--fg-3)', marginLeft: 4 }} />
              </div>
            </div>
            {isOpen && (
              <div style={{ padding: '12px 14px 14px', borderTop: '1px dashed var(--line)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '12px 16px' }} onClick={(e) => e.stopPropagation()}>
                <div className={s.field} style={{ gridColumn: '1 / -1' }}>
                  <label className={s.fieldLabel}>{noun}名称</label>
                  <input className={s.input} value={sp.name} maxLength={80} placeholder={noun === '项目' ? '如：审批流前端重构' : ''} onChange={(e) => update(sp.id, { name: e.target.value })} />
                </div>
                <div className={s.field}>
                  <label className={s.fieldLabel}>担任角色</label>
                  <input className={s.input} value={sp.role} maxLength={60} placeholder="可选" onChange={(e) => update(sp.id, { role: e.target.value })} />
                </div>
                <div className={s.field}>
                  <label className={s.fieldLabel}>技术栈 / 标签</label>
                  <TagsInput value={sp.tags} onChange={(tags) => update(sp.id, { tags })} placeholder="回车添加" />
                </div>
                <div className={s.field} style={{ gridColumn: '1 / -1' }}>
                  <div className={s.fieldLabel}>要点<span style={{ fontWeight: 400, color: 'var(--fg-3)', marginLeft: 8 }}>实时检测：动词开头 · 量化 · 长度</span></div>
                  <BulletsEditor value={sp.bullets} onChange={(bullets) => update(sp.id, { bullets })} />
                </div>
                <div className={s.field} style={{ gridColumn: '1 / -1' }}>
                  <label className={s.fieldLabel}>链接</label>
                  <LinksEditor value={sp.links} onChange={(links) => update(sp.id, { links })} max={3} compact />
                </div>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" className={s.btn} style={{ alignSelf: 'flex-start', borderStyle: 'dashed', borderColor: 'var(--fg-3)', background: 'transparent', color: 'var(--fg-2)' }} onClick={add}>
        <Icon name="plus" size={14} />
        添加{noun}
      </button>
    </div>
  );
}
