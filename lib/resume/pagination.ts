/**
 * 连续纸面（双栏版式）分页切片计算
 * ----------------------------------
 * 编辑器的双栏 A4 预览不能像 CSS 多栏那样让浏览器自然断栏，只能把整张连续纸面按高度切成若干段。
 * 如果直接按固定高度（如 530px）硬切，切线落在某一行文字中间时，这一行会被切成两半（上半在上一页、
 * 下半在下一页，视觉上像被遮挡）。这里根据文本行 / 图片的纵向区间 [top, bottom] 做“吸附”：
 * 切线若穿过某一行，就把这一页的截止位置上移到该行顶部，把整行留到下一页；找不到安全切线时才退回硬切。
 */

export interface PageBand {
  start: number;
  height: number;
}

export type VerticalInterval = readonly [top: number, bottom: number];

export function computeVerticalBands(
  totalHeight: number,
  obstacles: readonly VerticalInterval[],
  pageHeight: number,
): PageBand[] {
  const total = Math.max(1, totalHeight);
  if (total <= pageHeight + 0.5) {
    return [{ start: 0, height: Math.min(pageHeight, total) }];
  }
  const sorted = obstacles.filter(([top, bottom]) => bottom > top).sort((a, b) => a[0] - b[0]);
  const bands: PageBand[] = [];
  let start = 0;
  for (let guard = 0; guard < 500 && start < total - 0.5; guard++) {
    if (total - start <= pageHeight + 0.5) {
      bands.push({ start, height: total - start });
      break;
    }
    let cut = start + pageHeight;
    for (let inner = 0; inner < 50; inner++) {
      const crossing = sorted.filter(([top, bottom]) => cut > top + 0.5 && cut < bottom - 0.5);
      if (crossing.length === 0) break;
      // 穿过当前切线的行里取最靠下的行顶部：把这一行（或这几行）整体推到下一页
      const top = Math.max(...crossing.map(([t]) => t));
      // 吸附后这一页连可用高度的 35% 都不到时（极端异常布局）放弃吸附，避免出现极短页面
      if (top - start < pageHeight * 0.35 || Math.abs(top - cut) < 0.01) break;
      cut = top;
    }
    const height = Math.max(1, Math.min(pageHeight, cut - start));
    bands.push({ start, height });
    start += height;
  }
  if (bands.length === 0) bands.push({ start: 0, height: Math.min(total, pageHeight) });
  return bands;
}
