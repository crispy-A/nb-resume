'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { LayoutId, ResumeContent, ResumeTypography } from '@/lib/resume/schema';
import { computeVerticalBands, type PageBand, type VerticalInterval } from '@/lib/resume/pagination';
import {
  PREVIEW_COLUMN_GAP,
  PREVIEW_PAGE_HEIGHT,
  PREVIEW_PAGE_WIDTH,
  previewPageBox,
} from '@/lib/resume/typography';
import { SheetFlow } from './sheet';
import p from './paginated-sheet.module.css';

/**
 * 编辑器里的 A4 分页预览
 * ----------------------
 * 原理：SheetFlow 把同一份简历放进 CSS 多栏容器（版心宽 × 版心高，栏间距 40）。
 * 内容超过一页时会流到下一个 overflow column（左侧偏移「版心宽 + 栏间距」），一个 column 就是一页的版心。
 * 这里先在一个隐藏副本上量出总栏数，再为每一页渲染一份被「版心宽 × 版心高」窗口裁切、平移好的副本。
 * 这样分页完全由浏览器的文字排版决定，不需要手工估算字高；条目 / 子项目在 sheet.module.css 里
 * 用 break-inside: avoid 尽量保持完整，标题用 break-after: avoid 避免孤悬页尾。
 *
 * 页面 420×594px 代表 A4 210×297mm（2px = 1mm）：四边留白 = 简历的「页边距」mm × 2，
 * 版心 = 420 − 2×留白 × 594 − 2×留白（默认 8mm → 留白 16px、版心 388×562），与 PDF 的 @page 边距同源。
 * 几何由 lib/resume/typography.ts 的 previewPageBox 统一计算，通过 --flow-w / --flow-h / --col-gap
 * 传给 sheet.module.css 的 [data-paged] 规则。
 *
 * 双栏经典是例外：它的 .columns 是 grid，放进多栏会被拆成上下堆叠的 main / side（丢掉了并排关系）。
 * 因此双栏在分页预览里按连续纸面的方式纵向切片：整张两栏纸渲染一次，按高度分成若干段（每段最多一个版心高）。
 * 切片边界会按文本行 / 图片的纵向区间做吸附（lib/resume/pagination.ts）：切线若落在某一行中间，
 * 就把这一行整体推到下一页，避免上一页最后一行被裁掉一半。
 */

interface PaginatedSheetProps {
  content: ResumeContent;
  layout?: LayoutId;
  typography?: ResumeTypography;
  focusModuleId?: string | null;
  onPageCountChange?: (count: number) => void;
}

function sameBands(a: PageBand[], b: PageBand[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (Math.abs(a[i].start - b[i].start) > 0.01 || Math.abs(a[i].height - b[i].height) > 0.01) return false;
  }
  return true;
}

/** 收集连续纸面里所有文本行 / 图片 / SVG 的纵向区间（坐标相对 flow 顶部，换算回未缩放布局 px），作为不可切分的障碍物 */
function collectObstacles(flow: HTMLElement, flowWidth: number): VerticalInterval[] {
  const flowRect = flow.getBoundingClientRect();
  // 预览区支持 CSS zoom（缩放 70%~140%）：getBoundingClientRect 返回的是缩放后的屏幕像素，
  // 而 scrollHeight / 样式里的 px 是未缩放布局像素，统一除以 zoom 比例避免缩放后量错分页位置
  const zoom = flowRect.width > 0 ? flowRect.width / flowWidth : 1;
  const flowTop = flowRect.top;
  const obstacles: VerticalInterval[] = [];
  const range = document.createRange();
  const walker = document.createTreeWalker(flow, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (!node.textContent || !node.textContent.trim()) continue;
    range.selectNodeContents(node);
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width < 1 || rect.height < 1) continue;
      // 顶部多留 0.5px 安全余量，抵消浏览器亚像素 / zoom 换算的取整误差
      obstacles.push([(rect.top - flowTop) / zoom - 0.5, (rect.bottom - flowTop) / zoom]);
    }
  }
  for (const el of Array.from(flow.querySelectorAll('img, svg'))) {
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    obstacles.push([(rect.top - flowTop) / zoom, (rect.bottom - flowTop) / zoom]);
  }
  return obstacles;
}

export function PaginatedSheet({ content, layout = 'classic', typography, focusModuleId = null, onPageCountChange }: PaginatedSheetProps) {
  const { pad, flowWidth, flowHeight, stride } = previewPageBox(typography);
  const [bands, setBands] = useState<PageBand[]>(() => [{ start: 0, height: flowHeight }]);
  const measureRef = useRef<HTMLDivElement>(null);
  const pages = bands.length;

  useEffect(() => {
    const flow = measureRef.current?.querySelector<HTMLElement>('[data-sheet-flow]');
    if (!flow) return;
    let cancelled = false;
    let raf = 0;
    const measure = () => {
      if (cancelled) return;
      let next: PageBand[];
      if (layout === 'twoColumn') {
        // 双栏：连续纸面纵向切段，切线吸附到文本行边界，避免把一行切成两半
        const flowRect = flow.getBoundingClientRect();
        const zoom = flowRect.width > 0 ? flowRect.width / flowWidth : 1;
        const total = Math.max(flow.scrollHeight, Math.round(flowRect.height / zoom));
        next = computeVerticalBands(total, collectObstacles(flow, flowWidth), flowHeight);
      } else {
        // 多栏：scrollWidth 包含所有溢出的栏（最后一栏右缘 = (栏数 - 1) * stride + flowWidth）
        const count = Math.max(1, Math.ceil(flow.scrollWidth / stride));
        next = Array.from({ length: count }, () => ({ start: 0, height: flowHeight }));
      }
      setBands((prev) => (sameBands(prev, next) ? prev : next));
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
  }, [content, layout, typography, focusModuleId, flowWidth, flowHeight, stride]);

  useEffect(() => {
    onPageCountChange?.(pages);
  }, [pages, onPageCountChange]);

  return (
    <div
      className={p.pager}
      data-paginated-preview
      data-page-count={pages}
      data-page-margin={pad}
      role="group"
      aria-label={`A4 分页预览，共 ${pages} 页`}
      style={
        {
          width: PREVIEW_PAGE_WIDTH,
          maxWidth: '100%',
          '--flow-w': `${flowWidth}px`,
          '--flow-h': `${flowHeight}px`,
          '--col-gap': `${PREVIEW_COLUMN_GAP}px`,
        } as CSSProperties
      }
    >
      <div ref={measureRef} className={p.measure} aria-hidden="true" inert>
        <SheetFlow content={content} layout={layout} typography={typography} focusModuleId={focusModuleId} continuous={layout === 'twoColumn'} />
      </div>

      {bands.map((band, i) => (
        <div className={p.pageWrap} key={i}>
          <div
            className={p.page}
            data-a4-page
            data-page-number={i + 1}
            style={{ width: PREVIEW_PAGE_WIDTH, height: PREVIEW_PAGE_HEIGHT, padding: pad }}
          >
            <div
              className={p.window}
              aria-hidden="true"
              inert
              style={{ width: flowWidth, height: layout === 'twoColumn' ? band.height : flowHeight }}
            >
              <div
                className={p.shift}
                style={{ transform: layout === 'twoColumn' ? `translate3d(0, -${band.start}px, 0)` : `translate3d(-${i * stride}px, 0, 0)` }}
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
