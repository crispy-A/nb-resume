import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportFile, parseImported } from '../lib/resume/portable';
import { buildDefaultContent } from '../lib/resume/default-content';
import type { Resume } from '../lib/resume/schema';

/** JSON 规整：去掉值为 undefined 的键，和真实的下载 / 上传路径一样 */
const normalized = (v: unknown) => JSON.parse(JSON.stringify(v)) as Resume;
const resume: Resume = { id: 'r_1', title: '我的简历', slug: 'mine', theme: 'mint', layout: 'classic', content: buildDefaultContent() };
const roundTrip = (v: unknown) => JSON.parse(JSON.stringify(v));

test('导出 → 导入 往返无损', () => {
  const file = exportFile(resume);
  assert.equal(file.format, 'resumate');
  assert.equal(file.version, 1);
  assert.deepEqual(parseImported(roundTrip(file)).resume, normalized(resume));
});

test('已发布快照跟着导出走：导入后能原样恢复发布状态', () => {
  const published = { publishedAt: '2026-12-10T08:00:00.000Z', content: resume.content };
  const file = exportFile(resume, published);
  const imported = parseImported(roundTrip(file));
  assert.deepEqual(imported.resume, normalized(resume));
  assert.deepEqual(imported.published, { publishedAt: published.publishedAt, content: normalized(resume).content });
});

test('导入：接受裸的 Resume 对象（没有发布快照 → 导入后保持未发布）', () => {
  const imported = parseImported(roundTrip(resume));
  assert.deepEqual(imported.resume, normalized(resume));
  assert.equal(imported.published, undefined);
});

test('导入：加发布快照之前导出的旧文件仍然可用，导入后未发布', () => {
  const oldFile: Record<string, unknown> = { ...exportFile(resume, { publishedAt: null, content: resume.content }) };
  delete oldFile.published;
  const imported = parseImported(roundTrip(oldFile));
  assert.deepEqual(imported.resume, normalized(resume));
  assert.equal(imported.published, undefined);
});

test('导入：旧格式 bullets 自动升级为子项目', () => {
  const legacy = JSON.parse(JSON.stringify(resume)) as { content: { modules: { id: string; type: string; items: unknown[] }[] } };
  const exp = legacy.content.modules.find((m) => m.type === 'experience')!;
  exp.items[0] = { id: 'exp_old', org: '老公司', role: '', location: '', period: { start: '2020-01', end: '2020-06' }, url: '', tags: [], bullets: ['旧的平铺要点'], featured: false };
  const parsed = parseImported(legacy).resume;
  const item = (parsed.content.modules.find((m) => m.id === exp.id)!.items as unknown[])[0] as { subprojects: { bullets: string[] }[] };
  assert.deepEqual(item.subprojects.flatMap((s) => s.bullets), ['旧的平铺要点']);
});

test('导入：不是简历的 JSON、来自更新版本的文件、字段不合法都给出可读错误', () => {
  assert.throws(() => parseImported({ hello: 'world' }), /文件格式不符/);
  assert.throws(() => parseImported('not an object'), /文件格式不符/);
  assert.throws(() => parseImported({ ...exportFile(resume), version: 99 }), /更新版本/);
  // 形状是导出文件、但里面 resume.slug 不合法：要报出 resume.slug，而不是"缺少 id"
  assert.throws(() => parseImported({ format: 'resumate', version: 1, exportedAt: 'x', resume: { ...resume, slug: 'BAD SLUG' } }), /resume\.slug/);
  // 裸 Resume 缺主题
  const noTheme: Partial<Resume> = { ...resume };
  delete noTheme.theme;
  assert.throws(() => parseImported(noTheme), /theme/);
});
