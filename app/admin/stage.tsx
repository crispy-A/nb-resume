'use client';

import { useRef, type ReactNode } from 'react';
import { GlassBackdrop } from '@/components/glass/backdrop';
import { useGlassPointer } from '@/components/glass/use-glass-pointer';
import g from '@/components/glass/glass.module.css';
import s from './admin.module.css';

/**
 * 管理页的「流光玻璃」舞台：与首页共用主题 token、极光背景与玻璃字标。
 * 背景层在 components/glass；这一层只负责挂主题与指针柔光。
 */
export function AdminStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGlassPointer(ref);

  return (
    <div ref={ref} className={`${g.theme} ${s.stage}`}>
      <GlassBackdrop />
      <main className={s.foreground}>{children}</main>
    </div>
  );
}
