import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BASE_BODY_PT,
  DEFAULT_TYPOGRAPHY,
  ResumeSchema,
  TYPOGRAPHY_LIMITS,
  TYPOGRAPHY_PRESETS,
  TypographySchema,
  UpdateResumeInputSchema,
  clampFontSizePt,
  clampLineHeight,
  clampModuleGap,
  clampPageMargin,
  legacyFontScaleToPt,
} from '../lib/resume/schema';
import {
  fontSizeScale,
  isDefaultTypography,
  moduleGapDesignPx,
  normalizeTypography,
  previewPageBox,
  typographyCssVars,
} from '../lib/resume/typography';

test('文字排版：缺省字段回落默认值，非法档位被 Zod 拦截，非格点值对齐到预设', () => {
  assert.deepEqual(TypographySchema.parse({}), DEFAULT_TYPOGRAPHY);
  assert.deepEqual(TypographySchema.parse({ fontSizePt: 14 }), { ...DEFAULT_TYPOGRAPHY, fontSizePt: 14 });
  for (const k of ['fontSizePt', 'lineHeight', 'moduleGap', 'pageMargin'] as const) {
    assert.equal(TypographySchema.safeParse({ [k]: TYPOGRAPHY_LIMITS[k].min }).success, true, `${k} min`);
    assert.equal(TypographySchema.safeParse({ [k]: TYPOGRAPHY_LIMITS[k].max }).success, true, `${k} max`);
  }
  assert.equal(TypographySchema.safeParse({ fontSizePt: 9.5 }).success, false);
  assert.equal(TypographySchema.safeParse({ fontSizePt: 18.5 }).success, false);
  assert.equal(TypographySchema.safeParse({ lineHeight: 1.0 }).success, false);
  assert.equal(TypographySchema.safeParse({ lineHeight: 2.7 }).success, false);
  assert.equal(TypographySchema.safeParse({ moduleGap: 1 }).success, false);
  assert.equal(TypographySchema.safeParse({ moduleGap: 9 }).success, false);
  assert.equal(TypographySchema.safeParse({ pageMargin: 3 }).success, false);
  assert.equal(TypographySchema.safeParse({ pageMargin: 21 }).success, false);
  assert.equal(TypographySchema.safeParse({ bodyBold: 'yes' }).success, false);
  assert.equal(UpdateResumeInputSchema.safeParse({ typography: { fontSizePt: 15 } }).success, true);
  assert.deepEqual(TypographySchema.parse({ fontSizePt: 13.7, lineHeight: 1.55, moduleGap: 5, pageMargin: 8.4 }), {
    ...DEFAULT_TYPOGRAPHY,
    fontSizePt: 13.5,
    lineHeight: 1.6,
    moduleGap: 4,
    pageMargin: 8,
  });
});

test('预设列表：正文 10–18pt（0.5）/ 行距 1.10–2.60（0.1）/ 模块间距 2·4·6·8mm / 页边距 4–20mm（1）', () => {
  const font = TYPOGRAPHY_PRESETS.fontSizePt;
  assert.deepEqual([font[0], font[font.length - 1], font.length], [10, 18, 17]);
  assert.deepEqual(font.slice(0, 4), [10, 10.5, 11, 11.5]);
  const line = TYPOGRAPHY_PRESETS.lineHeight;
  assert.deepEqual([line[0], line[line.length - 1], line.length], [1.1, 2.6, 16]);
  assert.deepEqual([...TYPOGRAPHY_PRESETS.moduleGap], [2, 4, 6, 8]);
  const margin = TYPOGRAPHY_PRESETS.pageMargin;
  assert.deepEqual([margin[0], margin[margin.length - 1], margin.length], [4, 20, 17]);
});

test('旧数据兼容：只有 fontScale 的排版换算成正文字号（默认倍率 1 → 11.5pt，视觉不变）', () => {
  assert.equal(legacyFontScaleToPt(1), 11.5);
  assert.equal(legacyFontScaleToPt(0.85), 10);
  assert.equal(legacyFontScaleToPt(1.05), 12);
  assert.equal(legacyFontScaleToPt(1.15), 13);
  assert.equal(legacyFontScaleToPt(1.2), 14);
  assert.deepEqual(TypographySchema.parse({ fontScale: 1.15, lineHeight: 1.55, bodyBold: true }), {
    fontSizePt: 13,
    lineHeight: 1.6,
    bodyBold: true,
    moduleGap: 4,
    pageMargin: 8,
  });
  const base = { id: 'r1', title: '简历', slug: 'r', theme: 'editorial', layout: 'classic', content: { modules: [] } };
  assert.deepEqual(ResumeSchema.parse(base).typography, DEFAULT_TYPOGRAPHY);
  assert.deepEqual(ResumeSchema.parse({ ...base, typography: { fontScale: 1.2, lineHeight: 1.8 } }).typography, {
    fontSizePt: 14,
    lineHeight: 1.8,
    bodyBold: false,
    moduleGap: 4,
    pageMargin: 8,
  });
  const t = { fontSizePt: 16, lineHeight: 1.8, bodyBold: true, moduleGap: 6, pageMargin: 12 };
  assert.deepEqual(ResumeSchema.parse({ ...base, typography: t }).typography, t);
});

test('文字排版 CSS 变量：字号 pt→倍率、行距、加粗、模块间距 mm→设计 px；默认与旧 100% 等价', () => {
  const vars = typographyCssVars({ fontSizePt: 16, lineHeight: 1.8, bodyBold: true, moduleGap: 6, pageMargin: 8 }) as Record<string, string>;
  assert.equal(vars['--font-scale'], '1.3913');
  assert.equal(vars['--line-height'], '1.8');
  assert.equal(vars['--body-weight'], '600');
  assert.equal(vars['--module-gap'], '13.34px');
  const off = typographyCssVars(null) as Record<string, string>;
  assert.deepEqual(off, { '--font-scale': '1', '--line-height': '1.5', '--body-weight': '400', '--module-gap': '8.89px' });
  assert.equal(fontSizeScale(11.5), 1);
  assert.equal(fontSizeScale(BASE_BODY_PT), 1);
});

test('档位夹取：字号 0.5pt / 行距 0.1 / 模块间距四档 / 页边距 1mm，非法数值回落默认', () => {
  assert.equal(clampFontSizePt(13.7), 13.5);
  assert.equal(clampFontSizePt(9), 10);
  assert.equal(clampFontSizePt(19), 18);
  assert.equal(clampFontSizePt(Number.NaN), DEFAULT_TYPOGRAPHY.fontSizePt);
  assert.equal(clampLineHeight(1.55), 1.6);
  assert.equal(clampLineHeight(0.1), TYPOGRAPHY_LIMITS.lineHeight.min);
  assert.equal(clampLineHeight(Number.NaN), DEFAULT_TYPOGRAPHY.lineHeight);
  assert.equal(clampModuleGap(0), 2);
  assert.equal(clampModuleGap(4.9), 4);
  assert.equal(clampModuleGap(5.1), 6);
  assert.equal(clampModuleGap(99), 8);
  assert.equal(clampModuleGap(Number.NaN), DEFAULT_TYPOGRAPHY.moduleGap);
  assert.equal(clampPageMargin(8.4), 8);
  assert.equal(clampPageMargin(99), 20);
  assert.equal(clampPageMargin(Number.NaN), DEFAULT_TYPOGRAPHY.pageMargin);
  assert.equal(isDefaultTypography(DEFAULT_TYPOGRAPHY), true);
  assert.equal(isDefaultTypography({ ...DEFAULT_TYPOGRAPHY, moduleGap: 6 }), false);
  assert.equal(isDefaultTypography({ ...DEFAULT_TYPOGRAPHY, pageMargin: 12 }), false);
  assert.deepEqual(normalizeTypography({ fontScale: 1.15, lineHeight: -1, pageMargin: 100 }), {
    fontSizePt: 13,
    lineHeight: TYPOGRAPHY_LIMITS.lineHeight.min,
    bodyBold: false,
    moduleGap: DEFAULT_TYPOGRAPHY.moduleGap,
    pageMargin: TYPOGRAPHY_LIMITS.pageMargin.max,
  });
});

test('预览版心几何：页边距 mm × 2px，默认 8mm → 留白 16 / 版心 388×562 / 步距 428', () => {
  assert.deepEqual(previewPageBox(null), { pad: 16, flowWidth: 388, flowHeight: 562, stride: 428 });
  assert.deepEqual(previewPageBox({ ...DEFAULT_TYPOGRAPHY, pageMargin: 4 }), { pad: 8, flowWidth: 404, flowHeight: 578, stride: 444 });
  assert.deepEqual(previewPageBox({ ...DEFAULT_TYPOGRAPHY, pageMargin: 20 }), { pad: 40, flowWidth: 340, flowHeight: 514, stride: 380 });
  assert.equal(moduleGapDesignPx(4), 8.89);
});
