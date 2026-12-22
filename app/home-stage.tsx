'use client';

import { useRef, type ReactNode } from 'react';
import { GlassBackdrop } from '@/components/glass/backdrop';
import { useGlassPointer } from '@/components/glass/use-glass-pointer';
import g from '@/components/glass/glass.module.css';
import s from './home.module.css';

/**
 * 首页（品牌 + 功能简介 + START 入口）的「流光玻璃」舞台：与 /admin 共用主题 token 与背景层。
 * 公开页不显示实时时钟（避免服务端/客户端水合差异）。
 */
export function HomeStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGlassPointer(ref);

  return (
    <div ref={ref} className={`${g.theme} ${s.page}`}>
      <GlassBackdrop />
      <main className={s.foreground}>{children}</main>
    </div>
  );
}
