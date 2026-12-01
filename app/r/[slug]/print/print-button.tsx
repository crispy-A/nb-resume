'use client';

import s from './print.module.css';

export function PrintButton() {
  return (
    <button type="button" className={s.btn} onClick={() => window.print()}>
      打印 / 另存为 PDF
    </button>
  );
}
