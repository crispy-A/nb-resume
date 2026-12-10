import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBullet, countIncomplete, formatPeriod, isComplete, normalizeUrl, ResumeContentSchema } from '../lib/resume/schema';
import { buildDefaultContent } from '../lib/resume/default-content';

test('normalizeUrl：补协议头、放行安全协议、丢弃其余', () => {
  assert.equal(normalizeUrl('github.com/me'), 'https://github.com/me');
  assert.equal(normalizeUrl('  https://a.b  '), 'https://a.b');
  assert.equal(normalizeUrl('mailto:a@b.c'), 'mailto:a@b.c');
  assert.equal(normalizeUrl('tel:13800000000'), 'tel:13800000000');
  // 大小写不敏感地识别协议，其余协议（可执行脚本 / data:）一律变成空串
  assert.equal(normalizeUrl('JaVaScRiPt:alert(1)'), '');
  assert.equal(normalizeUrl('data:image/png;base64,AAAA'), '');
  assert.equal(normalizeUrl('vbscript:x'), '');
  assert.equal(normalizeUrl('   '), '');
});

test('formatPeriod：月精度 / 天精度 / 混合精度 / 至今', () => {
  const f = (start: string, end: string | null) => formatPeriod({ start, end });
  assert.equal(f('2026-12', '2026-12'), '2026.12', '起止同月只写一次');
  assert.equal(f('2026-03', '2026-12'), '2026.03 – 2026.12', '月精度两端都用点号');
  assert.equal(f('2025-03', '2026-12'), '2025.03 – 2026.12');
  assert.equal(f('2026-03', null), '2026.03 – 至今');
  assert.equal(f('2026-12-10', '2026-12-10'), '2026.12.10 – 10');
  assert.equal(f('2026-12-10', '2026-12'), '2026.12', '天级遇月级降为月级');
  assert.equal(f('2025-12-10', '2026-01-05'), '2025.12.10 – 2026.01.05');
  assert.equal(f('', '2026-12'), '2026.12', '只填了结束');
  assert.equal(f('', null), '');
});

test('必填规则：custom 以标题为必填，未填的条目计入未完善', () => {
  assert.equal(isComplete('custom', { title: '开源贡献' }), true);
  assert.equal(isComplete('custom', { title: '   ' }), false);
  assert.equal(isComplete('experience', { org: '某公司', role: '' }), true, '职位不是必填');
  const content = buildDefaultContent();
  const custom = content.modules.find((m) => m.type === 'custom')!;
  custom.items.push({ id: 'c2', title: '', subtitle: '', body: '' });
  assert.equal(countIncomplete(content), 1);
});

test('默认模板通过 schema', () => {
  assert.equal(ResumeContentSchema.safeParse(buildDefaultContent()).success, true);
});

test('analyzeBullet：弱开头 / 缺数字 / 量化且动词开头', () => {
  assert.equal(analyzeBullet('参与设计系统建设').level, 'danger');
  assert.equal(analyzeBullet('主导审批流重构，包体积减少 38%').level, 'ok');
  assert.equal(analyzeBullet('主导审批流重构').level, 'warn');
});
