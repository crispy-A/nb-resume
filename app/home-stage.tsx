'use client';

import { useRef, type ReactNode } from 'react';
import { MegastructureBackdrop } from '@/components/megastructure/backdrop';
import { useStagePointer } from '@/components/megastructure/use-stage-pointer';
import m from '@/components/megastructure/megastructure.module.css';
import s from './home.module.css';

/**
 * 公开首页（简历索引）的「巨构舞台」：与 /admin 同一套主题（m.theme + 共享背景层）。
 * 公开页不显示实时时钟（避免服务端/客户端水合差异），HUD 只放静态铭牌。
 */
export function HomeStage({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useStagePointer(ref);

  return (
    <div ref={ref} className={`${m.theme} ${s.page}`}>
      <MegastructureBackdrop className={s.backdrop} />
      <main className={s.foreground}>
        {children}
        <div className={s.hud} aria-hidden="true">
          <span className={s.hudItem}><i className={s.hudDot} />ARCHIVE ONLINE</span>
          <span className={s.hudItem}>PUBLIC INDEX</span>
          <span className={s.hudItem}>SEC.07</span>
        </div>
      </main>
    </div>
  );
}
