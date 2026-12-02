'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import s from './ui.module.css';

/* ---------- Field ---------- */
interface FieldProps {
  label?: string;
  required?: boolean;
  help?: ReactNode;
  /** 校验提示；有则显示在 help 的位置（warn 色） */
  error?: string;
  children: ReactNode;
  className?: string;
}

export function Field({ label, required, help, error, children, className }: FieldProps) {
  return (
    <div className={`${s.field} ${className ?? ''}`}>
      {label && (
        <label className={s.fieldLabel}>
          {label}
          {required && <span className={s.req}>*</span>}
        </label>
      )}
      {children}
      {error ? (
        <span className={s.fieldError}>{error}</span>
      ) : (
        help && <span className={s.fieldHelp}>{help}</span>
      )}
    </div>
  );
}

/* ---------- TagsInput */
export function TagsInput({
  value,
  onChange,
  placeholder = '输入后回车添加',
  max = 30,
  /** 单个标签长度上限，与 schema.ts 的 TagSchema 一致 */
  maxLength = 30,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  max?: number;
  maxLength?: number;
}) {
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const commit = () => {
    const v = draft.trim().replace(/,+$/, '');
    if (!v) return;
    if (value.length >= max) return;
    if (value.includes(v)) {
      setDraft('');
      return;
    }
    onChange([...value, v]);
    setDraft('');
  };

  return (
    <div className={s.tags} onClick={() => inputRef.current?.focus()}>
      {value.map((t, i) => (
        <span key={`${t}-${i}`} className={s.tag}>
          {t}
          <button
            type="button"
            className={s.tagX}
            aria-label={`删除 ${t}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(value.filter((_, j) => j !== i));
            }}
          >
            ×
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        className={s.tagsInput}
        value={draft}
        maxLength={maxLength}
        placeholder={value.length === 0 ? placeholder : ''}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            commit();
          }
          if (e.key === 'Backspace' && draft === '' && value.length > 0) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={commit}
      />
    </div>
  );
}

/* ---------- Switch ---------- */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className={s.switch}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} aria-label={label} />
      <span className={s.switchTrack} />
    </label>
  );
}

/* ---------- SwitchRow ---------- */
export function SwitchRow({ title, desc, checked, onChange }: { title: string; desc?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className={s.switchRow}>
      <div className={s.switchRowText}>
        <b>{title}</b>
        {desc && <span>{desc}</span>}
      </div>
      <Switch checked={checked} onChange={onChange} label={title} />
    </div>
  );
}

/* ---------- Toast（全局单例） ---------- */
let toastSetter: ((msg: string) => void) | null = null;
export function toast(msg: string) {
  toastSetter?.(msg);
}

export function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    toastSetter = (m: string) => {
      setMsg(m);
      setShow(true);
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setShow(false), 2000);
    };
    return () => {
      toastSetter = null;
    };
  }, []);

  return (
    <div className={`${s.toast} ${show ? s.toastShow : ''}`} role="status" aria-live="polite">
      {msg}
    </div>
  );
}
