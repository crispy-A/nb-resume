import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPeriod, isComplete, normalizeUrl, LAYOUT_IDS, ResumeContentSchema } from '../lib/resume/schema';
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

test('必填规则：custom 以标题为必填，空白标题不算完整', () => {
  assert.equal(isComplete('custom', { title: '开源贡献' }), true);
  assert.equal(isComplete('custom', { title: '   ' }), false);
  assert.equal(isComplete('experience', { org: '某公司', role: '' }), true, '职位不是必填');
});

test('默认模板通过 schema', () => {
  assert.equal(ResumeContentSchema.safeParse(buildDefaultContent()).success, true);
});

test('版面模板：极简单栏已删除，仅保留三套', () => {
  assert.deepEqual([...LAYOUT_IDS], ['classic', 'twoColumn', 'academic']);
});

test('老简历没有校徽字段时自动补预设东北大学校徽；清空保持为空', () => {
  const raw = JSON.parse(JSON.stringify(buildDefaultContent()));
  const education = raw.modules.find((m: { type: string }) => m.type === 'education');
  delete education.items[0].logoUrl;
  const parsed = ResumeContentSchema.parse(raw);
  const parsedEdu = parsed.modules.find((m) => m.type === 'education');
  assert.ok(parsedEdu && parsedEdu.type === 'education');
  assert.equal(parsedEdu.items[0].logoUrl, 'https://www.neu.edu.cn/images/libpic/logo.png');

  education.items[0].logoUrl = '';
  const cleared = ResumeContentSchema.parse(raw).modules.find((m) => m.type === 'education');
  assert.ok(cleared && cleared.type === 'education');
  assert.equal(cleared.items[0].logoUrl, '');
});
