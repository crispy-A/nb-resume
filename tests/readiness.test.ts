import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getBasics, hasContact, hasName } from '../lib/resume/readiness';
import { buildBlankContent, buildDefaultContent } from '../lib/resume/default-content';
import type { ResumeContent } from '../lib/resume/schema';

function withBasics(content: ResumeContent, patch: Record<string, unknown>): ResumeContent {
  return {
    modules: content.modules.map((m) =>
      m.type === 'basics' ? ({ ...m, items: { ...m.items, ...patch } } as typeof m) : m,
    ),
  };
}

test('getBasics 取出个人信息；没有个人信息时为 null', () => {
  assert.equal(getBasics(buildDefaultContent())?.name, '陈可欣');
  assert.equal(getBasics({ modules: [] }), null);
});

test('hasName：空白与模板占位名「你的名字」不算填写', () => {
  assert.equal(hasName(getBasics(buildBlankContent())), false);
  assert.equal(hasName(getBasics(withBasics(buildDefaultContent(), { name: '你的名字' }))), false);
  assert.equal(hasName(getBasics(withBasics(buildDefaultContent(), { name: '  ' }))), false);
  assert.equal(hasName(getBasics(withBasics(buildDefaultContent(), { name: '张三' }))), true);
});

test('hasContact：邮箱 / 电话 / 任一链接有地址即算完成', () => {
  const noEmailPhone = withBasics(buildDefaultContent(), { email: '', phone: '', links: [{ label: 'GitHub', url: '' }] });
  assert.equal(hasContact(getBasics(noEmailPhone)), false);
  const withLink = withBasics(buildDefaultContent(), { email: '', phone: '', links: [{ label: 'GitHub', url: 'github.com/me' }] });
  assert.equal(hasContact(getBasics(withLink)), true);
  const withEmail = withBasics(buildDefaultContent(), { email: 'me@example.com', phone: '', links: [] });
  assert.equal(hasContact(getBasics(withEmail)), true);
});
