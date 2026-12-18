'use client';

import { useEffect, useRef, useState } from 'react';
import s from '@/components/ui/ui.module.css';
import f from './fields.module.css';
import { Icon } from '@/components/ui/icon';
import { TagsInput } from '@/components/ui/form';
import { BULLET_MAX } from '@/lib/resume/schema';
import { analyzeBullet } from '@/lib/resume/bullet-quality';

/* ---------- BulletsEditor：要点编辑 + 实时检测 ---------- */
export function BulletsEditor({
  value, onChange, max = 12, placeholder, focusIndex = null,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  max?: number;
  placeholder?: string;
  /** 从体检面板「定位到这条要点」进来时：挂载后滚动并聚焦这一条 */
  focusIndex?: number | null;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const update = (i: number, text: string) => onChange(value.map((b, j) => (j === i ? text : b)));
  const remove = (i: number) => onChange(value.filter((_, j) => j !== i));
  const add = () => {
    if (value.length >= max) return;
    onChange([...value, '']);
  };

  useEffect(() => {
    if (focusIndex == null) return;
    const raf = requestAnimationFrame(() => {
      const ta = rootRef.current?.querySelector<HTMLTextAreaElement>(`textarea[data-bullet-index="${focusIndex}"]`);
      if (!ta) return;
      ta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ta.focus({ preventScroll: true });
      const end = ta.value.length;
      try {
        ta.setSelectionRange(end, end);
      } catch {
        /* 类型不支持选区时忽略 */
      }
    });
    return () => cancelAnimationFrame(raf);
  }, [focusIndex]);

  return (
    <div className={f.stack8} ref={rootRef}>
      {value.map((text, i) => (
        <BulletRow key={i} index={i} text={text} onChange={(t) => update(i, t)} onRemove={() => remove(i)} onEnter={add} canRemove={value.length > 1} placeholder={placeholder} />
      ))}
      {value.length < max && (
        <button type="button" className={`${s.btn} ${f.addBtn}`} onClick={add}>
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
    <div className={f.bulletItem}>
      <div className={f.bulletRow}>
        <span className={f.bulletIndex}>{String(index + 1).padStart(2, '0')}</span>
        {/* bullet-input 是 e2e 脚本用的全局钩子，别删 */}
        <textarea
          ref={ref}
          data-bullet-index={index}
          className={`bullet-input ${f.bulletInput}`}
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
        />
        <div className={f.bulletActions}>
          <span className={`${s.badge} ${result.level === 'ok' ? s.badgeOk : result.level === 'warn' ? s.badgeWarn : s.badgeDanger}`}>{result.label}</span>
          <button type="button" className={`${s.iconBtn} ${s.iconBtnDanger}`} onClick={onRemove} aria-label="删除要点" disabled={!canRemove} style={{ opacity: canRemove ? undefined : 0 }}>
            <Icon name="x" size={14} />
          </button>
        </div>
      </div>
      {result.issues.length > 0 && (
        <div className={f.bulletIssues}>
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

export function SubProjectsEditor({ value, onChange, newId, noun = '项目', locateBullet = null }: { value: SubProjectValue[]; onChange: (v: SubProjectValue[]) => void; newId: (p: string) => string; noun?: string; locateBullet?: { subId: string; bulletIndex: number } | null }) {
  const [openId, setOpenId] = useState<string | null>(locateBullet?.subId ?? value[0]?.id ?? null);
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
    <div className={f.stack8}>
      {value.map((sp, i) => {
        const isOpen = openId === sp.id;
        return (
          <div key={sp.id} className={`${f.card} ${f.cardSm} ${isOpen && f.cardSmOpen}`}>
            {/* 标题区是真按钮（键盘可达），点击统一冒泡到外层处理，避免双触发 */}
            <div className={`${f.cardHead} ${f.cardHeadSm}`} onClick={() => setOpenId(isOpen ? null : sp.id)}>
              <button type="button" className={f.cardToggle} aria-expanded={isOpen}>
                <span className={f.cardIndex}>{String(i + 1).padStart(2, '0')}</span>
                <span className={f.cardIcon}><Icon name="code" size={13} /></span>
                <span className={`${f.cardTitle} ${sp.name && f.cardTitleFilled}`}>
                  {sp.name || `（未命名${noun}）`}
                  {sp.role && <span className={f.cardRole}> · {sp.role}</span>}
                  <span className={f.cardMeta}>{sp.bullets.filter(Boolean).length} 条要点</span>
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
                <div className={`${s.field} ${f.cardBodyFull}`}>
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
                <div className={`${s.field} ${f.cardBodyFull}`}>
                  <div className={s.fieldLabel}>要点<span className={f.bulletHint}>实时检测：动词开头 · 量化 · 长度</span></div>
                  <BulletsEditor value={sp.bullets} onChange={(bullets) => update(sp.id, { bullets })} focusIndex={locateBullet && locateBullet.subId === sp.id ? locateBullet.bulletIndex : null} />
                </div>
                <div className={`${s.field} ${f.cardBodyFull}`}>
                  <label className={s.fieldLabel}>链接</label>
                  <LinksEditor value={sp.links} onChange={(links) => update(sp.id, { links })} max={3} compact />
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
