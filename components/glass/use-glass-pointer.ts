'use client';

import { useEffect, type RefObject } from 'react';

/**
 * 把指针位置写到玻璃舞台的 CSS 变量 --gx / --gy（相对视口的 px）：
 * 背景的柔光 `.sheen` 跟着指针移动，像光掠过磨砂玻璃的表面。
 * 只写 CSS 变量、不触发 React 渲染；减少动态效果或纯触屏设备上跳过。
 */
export function useGlassPointer(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (window.matchMedia('(hover: none)').matches) return;

    let raf = 0;
    let gx = 0;
    let gy = 0;
    const flush = () => {
      raf = 0;
      el.style.setProperty('--gx', `${gx}px`);
      el.style.setProperty('--gy', `${gy}px`);
    };
    const onMove = (e: PointerEvent) => {
      gx = e.clientX;
      gy = e.clientY;
      if (!raf) raf = requestAnimationFrame(flush);
    };
    el.addEventListener('pointermove', onMove);
    return () => {
      el.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [ref]);
}
