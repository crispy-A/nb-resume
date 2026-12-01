'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import s from './ui.module.css';
import d from './date-picker.module.css';
import { Icon } from '@/components/ui/icon';

/* ============================================================
   DatePicker · 轻量日历
   - precision='day'：年月切换 + 日期网格，值 'YYYY-MM-DD'
   - precision='month'：年份切换 + 12 月份，值 'YYYY-MM'
   - value 为 null 且 allowNow 时表示"至今"
   - 面板 Portal 到 body，fixed 定位，不受滚动容器裁切
   ============================================================ */

interface DatePickerProps {
  value: string | null;
  onChange: (v: string | null) => void;
  /** 结束日期专用：显示"至今"快捷按钮，选中后 value 为 null */
  allowNow?: boolean;
  placeholder?: string;
  nowLabel?: string;
  disabled?: boolean;
  /** 精度，默认天 */
  precision?: 'day' | 'month';
  /** 用户点"只选月 / 选到日"时回调，父组件负责持久化 */
  onPrecisionChange?: (p: 'day' | 'month') => void;
}

const WEEKDAYS = ['一', '二', '三', '四', '五', '六', '日'];
const MONTHS_CN = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月'];
const PANEL_W = 272;

function pad(n: number) {
  return String(n).padStart(2, '0');
}

function toYmd(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseYmd(v: string | null | undefined): Date | null {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(v);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3] ?? 1));
  return isNaN(d.getTime()) ? null : d;
}

/** 展示用：YYYY.MM.DD 或 YYYY.MM（原值只有月份精度时） */
export function formatDateLabel(v: string | null | undefined): string {
  if (!v) return '';
  return v.split('-').join('.');
}

export function DatePicker({
  value,
  onChange,
  allowNow = false,
  placeholder = '选择日期',
  nowLabel = '至今',
  disabled,
  precision = 'day',
  onPrecisionChange,
}: DatePickerProps) {
  const selected = parseYmd(value);
  const isNow = allowNow && value === null;
  const [open, setOpen] = useState(false);
  const [panelPos, setPanelPos] = useState<{ top: number; left: number } | null>(null);
  const today = new Date();
  const [view, setView] = useState(() => {
    const base = selected ?? today;
    return { year: base.getFullYear(), month: base.getMonth() };
  });
  const [cursor, setCursor] = useState<number | null>(() => (selected ? selected.getDate() : null));
  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const toggleOpen = () => {
    if (!open) {
      const base = selected ?? today;
      setView({ year: base.getFullYear(), month: base.getMonth() });
      setCursor(selected ? selected.getDate() : null);
      const rect = rootRef.current?.getBoundingClientRect();
      if (rect) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const panelH = precision === 'day' ? 340 : 260;
        let left = rect.left;
        if (left + PANEL_W > vw - 12) left = rect.right - PANEL_W;
        left = Math.max(12, Math.min(left, vw - PANEL_W - 12));
        let top = rect.bottom + 6;
        if (top + panelH > vh - 12) top = Math.max(12, rect.top - panelH - 6);
        setPanelPos({ top, left });
      }
    }
    setOpen(!open);
  };

  // 外部点击 / Esc / 滚动 / resize 时关闭
  useEffect(() => {
    if (!open) return;
    function onDoc(e: MouseEvent) {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || panelRef.current?.contains(t)) return;
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    function onScroll(e: Event) {
      if (panelRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    }
    function onResize() {
      setOpen(false);
    }
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [open]);

  useEffect(() => {
    if (open) gridRef.current?.focus();
  }, [open]);

  const cells = useMemo(() => (precision === 'day' ? buildGrid(view.year, view.month) : []), [view, precision]);
  const todayYmd = toYmd(today);
  const selectedYmd = selected ? toYmd(selected) : null;
  const selectedYm = selected ? `${selected.getFullYear()}-${pad(selected.getMonth() + 1)}` : null;

  const shift = (delta: number) => {
    setView((v) => {
      const d = precision === 'day' ? new Date(v.year, v.month + delta, 1) : new Date(v.year + delta, 0, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  };

  const pickDay = (y: number, m: number, day: number) => {
    onChange(`${y}-${pad(m + 1)}-${pad(day)}`);
    setOpen(false);
  };

  const pickMonth = (m: number) => {
    onChange(`${view.year}-${pad(m + 1)}`);
    setOpen(false);
  };

  const onGridKey = (e: React.KeyboardEvent) => {
    if (precision === 'month') {
      let m = cursor ?? (selected?.getMonth() ?? view.month);
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') m -= 1;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') m += 1;
      else if (e.key === 'Enter') {
        e.preventDefault();
        pickMonth(Math.max(0, Math.min(11, m)));
        return;
      } else return;
      e.preventDefault();
      if (m < 0) {
        setView((v) => ({ year: v.year - 1, month: 0 }));
        m = 11;
      } else if (m > 11) {
        setView((v) => ({ year: v.year + 1, month: 0 }));
        m = 0;
      }
      setCursor(m);
      return;
    }
    const base = cursor ? new Date(view.year, view.month, cursor) : new Date(view.year, view.month, 1);
    let next: Date | null = null;
    switch (e.key) {
      case 'ArrowLeft': next = new Date(base.getFullYear(), base.getMonth(), base.getDate() - 1); break;
      case 'ArrowRight': next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 1); break;
      case 'ArrowUp': next = new Date(base.getFullYear(), base.getMonth(), base.getDate() - 7); break;
      case 'ArrowDown': next = new Date(base.getFullYear(), base.getMonth(), base.getDate() + 7); break;
      case 'Enter':
        if (cursor) { e.preventDefault(); pickDay(view.year, view.month, cursor); }
        return;
      default: return;
    }
    e.preventDefault();
    if (!next) return;
    if (next.getMonth() !== view.month || next.getFullYear() !== view.year) {
      setView({ year: next.getFullYear(), month: next.getMonth() });
    }
    setCursor(next.getDate());
  };

  const label = value ? formatDateLabel(value) : isNow ? nowLabel : '';

  return (
    <div className={d.root} ref={rootRef}>
      <button
        type="button"
        className={`${d.trigger} ${label ? '' : d.triggerEmpty}`}
        onClick={toggleOpen}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={placeholder}
      >
        <Icon name="calendar" size={14} />
        <span className={d.triggerText}>{label || placeholder}</span>
        {value && (
          <span
            role="button"
            tabIndex={-1}
            className={d.clear}
            aria-label="清除"
            onClick={(e) => {
              e.stopPropagation();
              onChange(null);
            }}
          >
            <Icon name="x" size={12} />
          </span>
        )}
      </button>

      {open && panelPos && createPortal(
        <div
          ref={panelRef}
          className={`${d.panel} ${precision === 'month' ? d.panelMonth : ''}`}
          role="dialog"
          aria-label="选择日期"
          style={{ position: 'fixed', top: panelPos.top, left: panelPos.left }}
        >
          <div className={d.panelHead}>
            <button type="button" className={s.iconBtn} onClick={() => shift(-1)} aria-label={precision === 'day' ? '上个月' : '上一年'}>
              <Icon name="chevronUp" size={14} style={{ transform: 'rotate(-90deg)' }} />
            </button>
            <div className={d.panelTitle}>
              <span className={d.panelYear}>{view.year}</span>
              <span>年</span>
              {precision === 'day' && (
                <>
                  <span className={d.panelMonth}>{view.month + 1}</span>
                  <span>月</span>
                </>
              )}
            </div>
            <button type="button" className={s.iconBtn} onClick={() => shift(1)} aria-label={precision === 'day' ? '下个月' : '下一年'}>
              <Icon name="chevronDown" size={14} style={{ transform: 'rotate(-90deg)' }} />
            </button>
          </div>

          {precision === 'day' ? (
            <>
              <div className={d.weekRow}>
                {WEEKDAYS.map((w) => <span key={w}>{w}</span>)}
              </div>
              <div className={d.grid} ref={gridRef} tabIndex={0} onKeyDown={onGridKey} role="grid" aria-label={`${view.year}年${view.month + 1}月`}>
                {cells.map((c, i) => {
                  const ymd = `${c.year}-${pad(c.month + 1)}-${pad(c.day)}`;
                  const isSel = ymd === selectedYmd;
                  const isCursor = c.current && cursor === c.day;
                  const cls = [d.cell, !c.current && d.cellOut, isSel && d.cellSelected, isCursor && !isSel && d.cellCursor, ymd === todayYmd && d.cellToday].filter(Boolean).join(' ');
                  return (
                    <button
                      key={i}
                      type="button"
                      role="gridcell"
                      className={cls}
                      aria-selected={isSel}
                      aria-label={ymd}
                      tabIndex={-1}
                      onMouseEnter={() => c.current && setCursor(c.day)}
                      onClick={() => pickDay(c.year, c.month, c.day)}
                    >
                      {c.day}
                    </button>
                  );
                })}
              </div>
            </>
          ) : (
            <div className={d.monthGrid} ref={gridRef} tabIndex={0} onKeyDown={onGridKey} role="grid" aria-label={`${view.year}年`}>
              {MONTHS_CN.map((label, i) => {
                const ym = `${view.year}-${pad(i + 1)}`;
                const isSel = ym === selectedYm || (selectedYmd !== null && selectedYmd.startsWith(ym));
                const cls = [d.monthCell, isSel && d.cellSelected, cursor === i && !isSel && d.cellCursor].filter(Boolean).join(' ');
                return (
                  <button key={i} type="button" role="gridcell" className={cls} aria-selected={isSel} aria-label={ym} tabIndex={-1} onMouseEnter={() => setCursor(i)} onClick={() => pickMonth(i)}>
                    {label}
                  </button>
                );
              })}
            </div>
          )}

          <div className={d.panelFoot}>
            {precision === 'day' ? (
              <button type="button" className={d.footBtn} onClick={() => { onChange(toYmd(today)); setOpen(false); }}>今天</button>
            ) : (
              <button type="button" className={d.footBtn} onClick={() => { onChange(`${today.getFullYear()}-${pad(today.getMonth() + 1)}`); setOpen(false); }}>本月</button>
            )}
            {allowNow && (
              <button type="button" className={`${d.footBtn} ${d.footBtnNow}`} onClick={() => { onChange(null); setOpen(false); }}>
                {nowLabel}
              </button>
            )}
            {value && (
              <button type="button" className={d.footBtn} onClick={() => { onChange(null); setOpen(false); }}>清空</button>
            )}
            <button
              type="button"
              className={d.footBtn}
              aria-label="切换精度"
              title={precision === 'day' ? '切换到只选月' : '切换到选具体日'}
              onClick={() => {
                // 切换时值的精度随 onChange 改变；父组件由值推断精度即可自动跟随
                if (selected) {
                  onChange(precision === 'day' ? `${selected.getFullYear()}-${pad(selected.getMonth() + 1)}` : `${selected.getFullYear()}-${pad(selected.getMonth() + 1)}-01`);
                }
                setOpen(false);
                onPrecisionChange?.(precision === 'day' ? 'month' : 'day');
              }}
            >
              {precision === 'day' ? '只选月' : '选到日'}
            </button>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

/** 构建 6 行 × 7 列网格，周一开头 */
function buildGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const offset = (first.getDay() + 6) % 7;
  const start = new Date(year, month, 1 - offset);
  const cells: { year: number; month: number; day: number; current: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    cells.push({ year: d.getFullYear(), month: d.getMonth(), day: d.getDate(), current: d.getMonth() === month });
  }
  return cells;
}
