'use client';

import { useEffect, useRef, useState } from 'react';
import type { LayoutId, ResumeContent, ResumeTypography } from '@/lib/resume/schema';
import { SheetFlow } from './sheet';
import p from './paginated-sheet.module.css';

/**
 * 编辑器里的 A4 分页预览
 * ----------------------
 * 原理：SheetFlow 把同一份简历放进 CSS 多栏容器（每栏宽 360、高 530，栏间距 40）。
 * 内容超过一页时会流到下一个 overflow column（左侧偏移 400px），一个 column 就是一页的版心。
 * 这里先在一个隐藏副本上量出总栏数，再为每一页渲染一份被 360×530 窗口裁切、平移好的副本。
 * 这样分页完全由浏览器的文字排版决定，不需要手工估算字高；条目 / 子项目在 sheet.module.css 里
 * 用 break-inside: avoid 尽量保持完整，标题用 break-after: avoid 避免孤悬页尾。
 *
 * 尺寸与 sheet.module.css 的 [data-paged] 规则保持一致：版心 360×530，页面 420×594（A4 比例）。
 *
 * 双栏经典是例外：它的 .columns 是 grid，放进多栏会被拆成上下堆叠的 main / side（丢掉了并排关系）。
 * 因此双栏在分页预览里按连续纸面的方式纵向切片：整张两栏纸渲染一次，每页显示高度 530px 的一段；
 * 侧栏跟随内容自然结束，后续页只剩主栏。其它三套版式都用真正的多栏分页。
 */

const PAGE_WIDTH = 420;
const PAGE_HEIGHT = 594;
const FLOW_WIDTH = 360;
const FLOW_HEIGHT = 530;
const COLUMN_GAP = 40;
const STRIDE = FLOW_WIDTH + COLUMN_GAP;

interface PaginatedSheetProps {
  content: ResumeContent;
  layout?: LayoutId;
  typography?: ResumeTypography;
  focusModuleId?: string | null;
  onPageCountChange?: (count: number) => void;
}

export function PaginatedSheet({ content, layout = 'classic', typography, focusModuleId = null, onPageCountChange }: PaginatedSheetProps) {
  const [pages, setPages] = useState(1);
  const measureRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const flow = measureRef.current?.querySelector<HTMLElement>('[data-sheet-flow]');
    if (!flow) return;
    let cancelled = false;
    let raf = 0;
    const measure = () => {
      if (cancelled) return;
      // 多栏：scrollWidth 包含所有溢出的栏（最后一栏右缘 = (栏数 - 1) * 400 + 360）；
      // 双栏：grid 不参与多栏，按连续纸面的真实高度纵向切片。
      const count = layout === 'twoColumn'
        ? Math.max(1, Math.ceil(flow.scrollHeight / FLOW_HEIGHT))
        : Math.max(1, Math.ceil(flow.scrollWidth / STRIDE));
      setPages((prev) => (prev === count ? prev : count));
    };
    measure();
    raf = requestAnimationFrame(measure);
    const ro = new ResizeObserver(measure);
    ro.observe(flow);
    const images = Array.from(flow.querySelectorAll('img'));
    for (const img of images) if (!img.complete) img.addEventListener('load', measure);
    void document.fonts?.ready.then(measure).catch(() => undefined);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      for (const img of images) img.removeEventListener('load', measure);
    };
  }, [content, layout, typography, focusModuleId]);

  useEffect(() => {
    onPageCountChange?.(pages);
  }, [pages, onPageCountChange]);

  return (
    <div
      className={p.pager}
      data-paginated-preview
      data-page-count={pages}
      role="group"
      aria-label={`A4 分页预览，共 ${pages} 页`}
      style={{ width: PAGE_WIDTH, maxWidth: '100%' }}
    >
      <div ref={measureRef} className={p.measure} aria-hidden="true" inert>
        <SheetFlow content={content} layout={layout} typography={typography} focusModuleId={focusModuleId} continuous={layout === 'twoColumn'} />
      </div>

      {Array.from({ length: pages }, (_, i) => (
        <div className={p.pageWrap} key={i}>
          <div
            className={p.page}
            data-a4-page
            data-page-number={i + 1}
            style={{ width: PAGE_WIDTH, height: PAGE_HEIGHT, padding: `${(PAGE_HEIGHT - FLOW_HEIGHT) / 2}px ${(PAGE_WIDTH - FLOW_WIDTH) / 2}px` }}
          >
            <div className={p.window} aria-hidden="true" inert style={{ width: FLOW_WIDTH, height: FLOW_HEIGHT }}>
              <div
                className={p.shift}
                style={{ transform: layout === 'twoColumn' ? `translate3d(0, -${i * FLOW_HEIGHT}px, 0)` : `translate3d(-${i * STRIDE}px, 0, 0)` }}
              >
                <SheetFlow content={content} layout={layout} typography={typography} focusModuleId={focusModuleId} continuous={layout === 'twoColumn'} />
              </div>
            </div>
          </div>
          <span className={p.pageLabel} data-page-label>
            第 {i + 1} / {pages} 页
          </span>
        </div>
      ))}
    </div>
  );
}
