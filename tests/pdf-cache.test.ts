import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  PDF_RENDERER_VERSION,
  canonicalJson,
  isPdfCacheHit,
  isPdfCacheValid,
  parsePdfMeta,
  pdfFingerprint,
  pdfMetaPath,
  pdfPath,
  removePdfCache,
  type PdfMeta,
} from '../lib/resume/pdf-cache';

const CONTENT = {
  version: 1,
  modules: [
    { id: 'm1', type: 'basics', visible: true, items: { name: '陈可欣', headline: '前端工程师' } },
    { id: 'm2', type: 'about', visible: true, items: { text: '三年前端经验' } },
  ],
};

test('canonicalJson：键序不同得到同一串，undefined 字段被忽略、数组顺序保留', () => {
  assert.equal(canonicalJson({ b: 1, a: { y: 2, x: [3, 4] } }), canonicalJson({ a: { x: [3, 4], y: 2 }, b: 1 }));
  assert.equal(canonicalJson({ a: 1, b: undefined }), '{"a":1}');
  assert.notEqual(canonicalJson({ list: [1, 2] }), canonicalJson({ list: [2, 1] }));
});

test('pdfFingerprint：只随 layout / typography / content 变化，键序不影响结果', () => {
  const base = { layout: 'classic', typography: { fontSizePt: 11.5, lineHeight: 1.5, moduleGap: 4, pageMargin: 8 }, content: CONTENT };
  const fp = pdfFingerprint(base);
  assert.equal(fp.length, 32);
  // 同一内容不同键序（含嵌套）→ 同一指纹
  const reordered = {
    content: { modules: CONTENT.modules, version: 1 },
    typography: { pageMargin: 8, moduleGap: 4, lineHeight: 1.5, fontSizePt: 11.5 },
    layout: 'classic',
  };
  assert.equal(pdfFingerprint(reordered), fp);
  // 正文 / 版式 / 排版变化 → 指纹变化
  assert.notEqual(pdfFingerprint({ ...base, layout: 'twoColumn' }), fp);
  assert.notEqual(pdfFingerprint({ ...base, typography: { fontSizePt: 13, lineHeight: 1.5, moduleGap: 4, pageMargin: 8 } }), fp);
  assert.notEqual(pdfFingerprint({ ...base, typography: { fontSizePt: 11.5, lineHeight: 1.5, moduleGap: 4, pageMargin: 12 } }), fp);
  const changed = { ...CONTENT, modules: [{ ...CONTENT.modules[0], items: { ...CONTENT.modules[0].items, name: '陈可欣2' } }, CONTENT.modules[1]] };
  assert.notEqual(pdfFingerprint({ ...base, content: changed }), fp);
  // layout 缺省等价 'classic'；typography 缺省等价 null
  assert.equal(pdfFingerprint({ content: CONTENT }), pdfFingerprint({ layout: 'classic', typography: null, content: CONTENT }));
});

test('parsePdfMeta / isPdfCacheValid：校验结构、版本与指纹', () => {
  const meta: PdfMeta = {
    rendererVersion: PDF_RENDERER_VERSION,
    fingerprint: 'abc123',
    renderedAt: '2026-12-24T00:00:00.000Z',
    bytes: 693714,
    slug: 'resume-dp5tq',
  };
  assert.deepEqual(parsePdfMeta(JSON.stringify(meta)), meta);
  assert.equal(parsePdfMeta(null), null);
  assert.equal(parsePdfMeta('not json'), null);
  assert.equal(parsePdfMeta('[]'), null);
  assert.equal(parsePdfMeta(JSON.stringify({ ...meta, bytes: '693' })), null);
  assert.equal(parsePdfMeta(JSON.stringify({ ...meta, fingerprint: undefined })), null);

  assert.equal(isPdfCacheValid(meta, { fingerprint: 'abc123' }), true);
  assert.equal(isPdfCacheValid(meta, { fingerprint: 'other' }), false);
  assert.equal(isPdfCacheValid(meta, { fingerprint: 'abc123', rendererVersion: PDF_RENDERER_VERSION + 1 }), false);
  assert.equal(isPdfCacheValid(null, { fingerprint: 'abc123' }), false);
  assert.equal(isPdfCacheValid({ ...meta, bytes: 0 }, { fingerprint: 'abc123' }), false);
});

test('isPdfCacheHit / removePdfCache：校验 meta、slug、文件大小与 %PDF- 头', () => {
  const dir = mkdtempSync(join(tmpdir(), 'resumate-pdf-cache-'));
  try {
    const slug = 'resume-test';
    const body = '%PDF-1.4\n' + 'x'.repeat(2000);
    const meta: PdfMeta = {
      rendererVersion: PDF_RENDERER_VERSION,
      fingerprint: 'fp-1',
      renderedAt: '2026-12-24T00:00:00.000Z',
      bytes: Buffer.byteLength(body),
      slug,
    };
    writeFileSync(pdfPath(slug, dir), body);
    writeFileSync(pdfMetaPath(slug, dir), JSON.stringify(meta));

    assert.equal(isPdfCacheHit(slug, 'fp-1', dir), true);
    assert.equal(isPdfCacheHit(slug, 'fp-other', dir), false);
    // slug 与 meta 不一致 → 不命中
    assert.equal(isPdfCacheHit('resume-other', 'fp-1', dir), false);
    // 版本变化 → 不命中
    writeFileSync(pdfMetaPath(slug, dir), JSON.stringify({ ...meta, rendererVersion: PDF_RENDERER_VERSION + 1 }));
    assert.equal(isPdfCacheHit(slug, 'fp-1', dir), false);
    // 大小与 meta 不一致（半截文件）→ 不命中
    writeFileSync(pdfMetaPath(slug, dir), JSON.stringify(meta));
    writeFileSync(pdfPath(slug, dir), body.slice(0, 100));
    assert.equal(isPdfCacheHit(slug, 'fp-1', dir), false);
    // 大小一致但不是 PDF 头 → 不命中
    const sameSizeBad = 'NOTPDF' + 'x'.repeat(Buffer.byteLength(body) - 6);
    writeFileSync(pdfPath(slug, dir), sameSizeBad);
    assert.equal(isPdfCacheHit(slug, 'fp-1', dir), false);
    // 文件缺失 → 不命中
    rmSync(pdfPath(slug, dir));
    assert.equal(isPdfCacheHit(slug, 'fp-1', dir), false);

    // removePdfCache 清掉两个文件且可重复调用
    writeFileSync(pdfPath(slug, dir), body);
    removePdfCache(slug, dir);
    assert.equal(isPdfCacheHit(slug, 'fp-1', dir), false);
    removePdfCache(slug, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('isPdfCacheHit：目录不存在或 meta 损坏时安全返回 false', () => {
  const dir = join(tmpdir(), `resumate-missing-${Date.now()}`);
  mkdirSync(dir, { recursive: true });
  try {
    writeFileSync(pdfMetaPath('x', dir), '{broken');
    assert.equal(isPdfCacheHit('x', 'fp', dir), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
