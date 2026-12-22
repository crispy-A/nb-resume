import type { CSSProperties } from 'react';
import { DEFAULT_TYPOGRAPHY, TYPOGRAPHY_LIMITS, type ResumeTypography } from './schema';

/**
 * 文档级文字排版的纯函数工具：
 * - normalizeTypography：给老数据 / 缺省值兜底，并把数值夹在合法范围内
 * - typographyCssVars：把设置映射为 CSS 变量，纸面预览、PDF、展示页共用同一组变量
 * - stepFontScale / stepLineHeight：编辑器「− / +」按钮的步进
 *
 * 说明：这里只在「渲染 / UI 步进」时做容错；写入 API 的合法性仍由 schema 的 TypographySchema 严格校验。
 */

const FONT = TYPOGRAPHY_LIMITS.fontScale;
const LINE = TYPOGRAPHY_LIMITS.lineHeight;

export function clampFontScale(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TYPOGRAPHY.fontScale;
  const stepped = Math.round(value / FONT.step) * FONT.step;
  return Math.min(FONT.max, Math.max(FONT.min, Number(stepped.toFixed(2))));
}

export function clampLineHeight(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_TYPOGRAPHY.lineHeight;
  const stepped = Math.round(value / LINE.step) * LINE.step;
  return Math.min(LINE.max, Math.max(LINE.min, Number(stepped.toFixed(2))));
}

export function stepFontScale(value: number, direction: -1 | 1): number {
  return clampFontScale(clampFontScale(value) + direction * FONT.step);
}

export function stepLineHeight(value: number, direction: -1 | 1): number {
  return clampLineHeight(clampLineHeight(value) + direction * LINE.step);
}

export function normalizeTypography(value?: Partial<ResumeTypography> | null): ResumeTypography {
  return {
    fontScale: clampFontScale(value?.fontScale ?? DEFAULT_TYPOGRAPHY.fontScale),
    lineHeight: clampLineHeight(value?.lineHeight ?? DEFAULT_TYPOGRAPHY.lineHeight),
    bodyBold: value?.bodyBold ?? DEFAULT_TYPOGRAPHY.bodyBold,
  };
}

export function isDefaultTypography(value: ResumeTypography): boolean {
  const t = normalizeTypography(value);
  return (
    t.fontScale === DEFAULT_TYPOGRAPHY.fontScale &&
    t.lineHeight === DEFAULT_TYPOGRAPHY.lineHeight &&
    t.bodyBold === DEFAULT_TYPOGRAPHY.bodyBold
  );
}

/** 给根节点挂 style 用：字号倍率、行高倍数、正文默认字重。 */
export function typographyCssVars(value?: Partial<ResumeTypography> | null): CSSProperties {
  const t = normalizeTypography(value);
  return {
    '--font-scale': String(t.fontScale),
    '--line-height': String(t.lineHeight),
    '--body-weight': t.bodyBold ? '600' : '400',
  } as CSSProperties;
}
