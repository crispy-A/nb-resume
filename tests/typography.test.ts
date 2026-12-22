import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_TYPOGRAPHY,
  ResumeSchema,
  TYPOGRAPHY_LIMITS,
  TypographySchema,
  UpdateResumeInputSchema,
} from '../lib/resume/schema';
import {
  clampFontScale,
  clampLineHeight,
  isDefaultTypography,
  normalizeTypography,
  stepFontScale,
  stepLineHeight,
  typographyCssVars,
} from '../lib/resume/typography';

test('文字排版：缺省字段回落默认值，非法倍率 / 行高被 Zod 拦截', () => {
  assert.deepEqual(TypographySchema.parse({}), DEFAULT_TYPOGRAPHY);
  assert.deepEqual(TypographySchema.parse({ fontScale: 1.15 }), { ...DEFAULT_TYPOGRAPHY, fontScale: 1.15 });
  assert.equal(TypographySchema.safeParse({ fontScale: TYPOGRAPHY_LIMITS.fontScale.min }).success, true);
  assert.equal(TypographySchema.safeParse({ fontScale: TYPOGRAPHY_LIMITS.fontScale.max }).success, true);
  assert.equal(TypographySchema.safeParse({ fontScale: 1.5 }).success, false);
  assert.equal(TypographySchema.safeParse({ lineHeight: 0.8 }).success, false);
  assert.equal(TypographySchema.safeParse({ bodyBold: 'yes' }).success, false);
  assert.equal(UpdateResumeInputSchema.safeParse({ typography: { fontScale: 1.2 } }).success, true);
});

test('文字排版：旧 Resume 数据没有 typography 时读取默认值，有值时原样保留', () => {
  const base = { id: 'r1', title: '简历', slug: 'r', theme: 'editorial', layout: 'classic', content: { modules: [] } };
  assert.deepEqual(ResumeSchema.parse(base).typography, DEFAULT_TYPOGRAPHY);
  const t = { fontScale: 0.9, lineHeight: 1.8, bodyBold: true };
  assert.deepEqual(ResumeSchema.parse({ ...base, typography: t }).typography, t);
});

test('文字排版 CSS 变量：字号、行间距、正文加粗映射为预览 / 展示页共用变量', () => {
  const vars = typographyCssVars({ fontScale: 1.15, lineHeight: 1.8, bodyBold: true }) as Record<string, string>;
  assert.equal(vars['--font-scale'], '1.15');
  assert.equal(vars['--line-height'], '1.8');
  assert.equal(vars['--body-weight'], '600');
  const off = typographyCssVars(null) as Record<string, string>;
  assert.deepEqual(off, { '--font-scale': '1', '--line-height': '1.5', '--body-weight': '400' });
});

test('文字排版：步进夹在合法范围内，非法数值回落到默认值', () => {
  assert.equal(stepFontScale(1, 1), 1.05);
  assert.equal(stepFontScale(1.2, 1), 1.2);
  assert.equal(stepFontScale(0.85, -1), 0.85);
  assert.equal(stepLineHeight(1.5, 1), 1.55);
  assert.equal(stepLineHeight(2, 1), 2);
  assert.equal(clampFontScale(Number.NaN), 1);
  assert.equal(clampLineHeight(0.1), TYPOGRAPHY_LIMITS.lineHeight.min);
  assert.equal(isDefaultTypography(DEFAULT_TYPOGRAPHY), true);
  assert.deepEqual(normalizeTypography({ fontScale: 9, lineHeight: -1 }), {
    fontScale: TYPOGRAPHY_LIMITS.fontScale.max,
    lineHeight: TYPOGRAPHY_LIMITS.lineHeight.min,
    bodyBold: false,
  });
});
