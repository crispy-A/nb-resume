import type { CSSProperties } from 'react';
import {
  BASE_BODY_PT,
  DEFAULT_TYPOGRAPHY,
  clampFontSizePt,
  clampLineHeight,
  clampModuleGap,
  clampPageMargin,
  legacyFontScaleToPt,
  type ResumeTypography,
} from './schema';

/**
 * 文档级文字排版的纯函数工具：
 * - normalizeTypography：给老数据 / 缺省值兜底，并把数值对齐到合法档位（旧 fontScale 也在这里换算）
 * - typographyCssVars：把设置映射为 CSS 变量，纸面预览、PDF、展示页共用同一组变量
 * - fontSizeScale / moduleGapDesignPx：pt、mm 换算成纸面设计坐标（--s: 1 时的 px）
 * - previewPageBox：编辑器 A4 预览的版心几何（页边距 mm → 预览 px，420×594 页面上 2px = 1mm）
 */

export {
  clampFontSizePt,
  clampLineHeight,
  clampModuleGap,
  clampPageMargin,
  legacyFontScaleToPt,
} from './schema';

/** PDF 打印时纸面的缩放：与 app/internal/pdf/[slug]/pdf-render.module.css 的 `--s: 1.7` 对应，改一处要同步另一处 */
export const PDF_PAPER_SCALE = 1.7;
/** 1mm = 96/25.4 CSS px */
const PX_PER_MM = 96 / 25.4;
/** 预览页面 420×594px 代表 A4 210×297mm：2px = 1mm */
export const PREVIEW_PX_PER_MM = 2;
export const PREVIEW_PAGE_WIDTH = 420;
export const PREVIEW_PAGE_HEIGHT = 594;
/** 分页预览多栏排版的栏间距（设计 px） */
export const PREVIEW_COLUMN_GAP = 40;

/** 正文字号 pt → 纸面 --font-scale 倍率（11.5pt = 1，与旧默认 100% 等价） */
export function fontSizeScale(fontSizePt: number): number {
  return Number((clampFontSizePt(fontSizePt) / BASE_BODY_PT).toFixed(4));
}

/**
 * 模块间距 mm → 纸面设计 px（--s: 1 时的 px）。
 * PDF 打印时 --s = 1.7，所以 N mm 间距 = N × 96/25.4 ÷ 1.7 设计 px，× --s 后正好是 N mm。
 * 预览里 --s = 1，间距会按与文字相同的比例（2.223px/mm，页面比例 2px/mm）呈现。
 */
export function moduleGapDesignPx(mm: number): number {
  return Number(((clampModuleGap(mm) * PX_PER_MM) / PDF_PAPER_SCALE).toFixed(2));
}

export function normalizeTypography(
  value?: (Partial<ResumeTypography> & { fontScale?: number | null }) | null,
): ResumeTypography {
  const v = value ?? {};
  const fontSizePt =
    typeof v.fontSizePt === 'number'
      ? clampFontSizePt(v.fontSizePt)
      : typeof v.fontScale === 'number'
        ? legacyFontScaleToPt(v.fontScale)
        : DEFAULT_TYPOGRAPHY.fontSizePt;
  return {
    fontSizePt,
    lineHeight: clampLineHeight(v.lineHeight ?? DEFAULT_TYPOGRAPHY.lineHeight),
    bodyBold: v.bodyBold ?? DEFAULT_TYPOGRAPHY.bodyBold,
    moduleGap: clampModuleGap(v.moduleGap ?? DEFAULT_TYPOGRAPHY.moduleGap),
    pageMargin: clampPageMargin(v.pageMargin ?? DEFAULT_TYPOGRAPHY.pageMargin),
  };
}

export function isDefaultTypography(value: ResumeTypography): boolean {
  const t = normalizeTypography(value);
  return (
    t.fontSizePt === DEFAULT_TYPOGRAPHY.fontSizePt &&
    t.lineHeight === DEFAULT_TYPOGRAPHY.lineHeight &&
    t.bodyBold === DEFAULT_TYPOGRAPHY.bodyBold &&
    t.moduleGap === DEFAULT_TYPOGRAPHY.moduleGap &&
    t.pageMargin === DEFAULT_TYPOGRAPHY.pageMargin
  );
}

/** 给根节点挂 style 用：字号倍率、行高倍数、正文默认字重、模块间距（设计 px，CSS 里再乘 --s）。 */
export function typographyCssVars(value?: Partial<ResumeTypography> | null): CSSProperties {
  const t = normalizeTypography(value);
  return {
    '--font-scale': String(fontSizeScale(t.fontSizePt)),
    '--line-height': String(t.lineHeight),
    '--body-weight': t.bodyBold ? '600' : '400',
    '--module-gap': `${moduleGapDesignPx(t.moduleGap)}px`,
  } as CSSProperties;
}

export interface PreviewPageBox {
  /** 页面四边留白（预览 px，= 页边距 mm × 2） */
  pad: number;
  /** 版心宽 / 高（预览 px） */
  flowWidth: number;
  flowHeight: number;
  /** 多栏排版时相邻两页版心的水平步距（版心宽 + 栏间距） */
  stride: number;
}

/** 编辑器 A4 分页预览的版心几何：默认 8mm → 留白 16px、版心 388×562（原固定留白 30/32px、版心 360×530）。 */
export function previewPageBox(value?: Partial<ResumeTypography> | null): PreviewPageBox {
  const pad = normalizeTypography(value).pageMargin * PREVIEW_PX_PER_MM;
  const flowWidth = PREVIEW_PAGE_WIDTH - pad * 2;
  const flowHeight = PREVIEW_PAGE_HEIGHT - pad * 2;
  return { pad, flowWidth, flowHeight, stride: flowWidth + PREVIEW_COLUMN_GAP };
}
