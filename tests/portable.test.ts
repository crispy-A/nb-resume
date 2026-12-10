import { test } from 'node:test';
import assert from 'node:assert/strict';
import { exportFile, parseImported } from '../lib/resume/portable';
import { buildDefaultContent } from '../lib/resume/default-content';
import type { Resume } from '../lib/resume/schema';

/** JSON 规整：去掉值为 undefined 的键，和真实的下载 / 上传路径一致 */
const normalized = (v: unknown) => JSON.parse(JSON.stringify(v)) as Resume;
const resume: Resume = { id: 'r_1', title: '我的简历', slug: 'mine', theme: 'mint', content: buildDefaultContent() };

test('导出 → 导入 往返无损', () => {
  const file = exportFile(resume);
  assert.equal(file.format, 'resumate');
  assert.equal(file.version, 1);
  assert.deepEqual(parseImported(JSON.parse(JSON.stringify(file))), normalized(resume));
});

test('导入：接受裸的 Resume 对象', () => {
  assert.deepEqual(parseImported(JSON.parse(JSON.stringify(resume))), normalized(resume));
});

test('导入：旧格式 bullets 自动升级为子项目', () => {
  const legacy = JSON.parse(JSON.stringify(resume)) as { content: { modules: { id: string; type: string; items: unknown[] }[] } };
  const exp = legacy.content.modules.find((m) => m.type === 'experience')!;
  exp.items[0] = { id: 'exp_old', org: '老公司', role: '', location: '', period: { start: '2020-01', end: '2020-06' }, url: '', tags: [], bullets: ['旧的平铺要点'], featured: false };
  const parsed = parseImported(legacy);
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
