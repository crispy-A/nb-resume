'use client';

import { useEffect, type RefObject } from 'react';

/**
 * 指针 → CSS 变量（不触发 React 重渲染）：
 * - 在宿主根元素上写 -1..1 的归一化坐标 --px / --py，背景各层按不同系数做视差
 * - 指针悬停在 [data-tilt] 卡片上时，写该卡片的 --rx / --ry 做 3D 倾斜；离开即清零
 * 系统开启"减少动态效果"时整套跳过。管理页与展示页共用。
 */
export function useStagePointer(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let raf = 0;
    let px = 0;
    let py = 0;
    const flush = () => {
      raf = 0;
      el.style.setProperty('--px', px.toFixed(3));
      el.style.setProperty('--py', py.toFixed(3));
    };
    const cardOf = (target: EventTarget | null) =>
      ((target as Element | null)?.closest?.('[data-tilt]') as HTMLElement | null) ?? null;
    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      px = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      py = ((e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5) * 2;
      if (!raf) raf = requestAnimationFrame(flush);
      const card = cardOf(e.target);
      if (card) {
        const c = card.getBoundingClientRect();
        card.style.setProperty('--ry', `${(((e.clientX - c.left) / c.width - 0.5) * 6).toFixed(2)}deg`);
        card.style.setProperty('--rx', `${(((e.clientY - c.top) / c.height - 0.5) * -5).toFixed(2)}deg`);
      }
    };
    const onOut = (e: PointerEvent) => {
      const card = cardOf(e.target);
      if (card && !card.contains(e.relatedTarget as Node | null)) {
        card.style.removeProperty('--rx');
        card.style.removeProperty('--ry');
      }
    };
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerout', onOut);
    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerout', onOut);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref]);
}
