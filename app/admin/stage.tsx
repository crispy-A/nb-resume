'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MegastructureBackdrop } from '@/components/megastructure/backdrop';
import { useStagePointer } from '@/components/megastructure/use-stage-pointer';
import m from '@/components/megastructure/megastructure.module.css';
import s from './admin.module.css';

/**
 * 管理页的「巨构舞台」：挂共享配色 token（m.theme）+ 背景层（MegastructureBackdrop）。
 * 背景插画、视差与卡片倾斜的实现在 components/megastructure（与展示页共用）；
 * 这一层只多一个走时时钟的 HUD。
 */
export function AdminStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [clock, setClock] = useState('--:--:--');
  useStagePointer(ref);

  // 仪器面板走时：挂载之后才写入，避免服务端渲染与水合结果对不上
  useEffect(() => {
    const tick = () => setClock(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, []);

  return (
    <div ref={ref} className={`${m.theme} ${s.stage}`}>
      <MegastructureBackdrop />
      <main className={s.foreground}>{children}</main>
      <div className={s.hud} aria-hidden="true">
        <span className={s.hudItem}><i className={s.hudDot} />ARCHIVE ONLINE</span>
        <span className={s.hudItem}>SYS <b>{clock}</b></span>
        <span className={s.hudItem}>SEC.07</span>
      </div>
    </div>
  );
}
