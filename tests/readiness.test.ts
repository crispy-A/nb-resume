import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstPublishChecklist, getBasics, hasHistory, publishBlockers } from '../lib/resume/readiness';
import { buildBlankContent, buildDefaultContent } from '../lib/resume/default-content';
import type { ResumeContent } from '../lib/resume/schema';

function withBasics(content: ResumeContent, patch: Record<string, unknown>): ResumeContent {
  return {
    modules: content.modules.map((m) =>
      m.type === 'basics' ? ({ ...m, items: { ...m.items, ...patch } } as typeof m) : m,
    ),
  };
}

test('空白模板：5 步全部未完成，且会被发布前检查拦下确认', () => {
  const content = buildBlankContent();
  const list = firstPublishChecklist(content, { previewed: false, published: false, incomplete: 1 });
  assert.deepEqual(list.steps.map((s) => s.done), [false, false, false, false, false]);
  assert.equal(list.done, 0);
  assert.equal(list.total, 5);
  assert.equal(list.incomplete, 1);
  const blockers = publishBlockers(content);
  assert.equal(blockers.length, 2);
  assert.ok(blockers[0].includes('姓名'));
  assert.ok(blockers[1].includes('可展示'));
});

test('默认模板：姓名 / 联系方式 / 经历都已完成，预览与发布未完成；没有硬问题', () => {
  const content = buildDefaultContent();
  const list = firstPublishChecklist(content, { previewed: false, published: false, incomplete: 0 });
  assert.deepEqual(list.steps.map((s) => s.done), [true, true, true, false, false]);
  assert.equal(list.done, 3);
  assert.deepEqual(publishBlockers(content), []);
});

test('预览与发布完成后为 5/5', () => {
  const content = buildDefaultContent();
  const list = firstPublishChecklist(content, { previewed: true, published: true, incomplete: 0 });
  assert.equal(list.done, 5);
});

test('模板占位名「你的名字」不算填写了姓名', () => {
  const content = withBasics(buildDefaultContent(), { name: '你的名字' });
  const list = firstPublishChecklist(content, { previewed: false, published: false, incomplete: 1 });
  assert.equal(list.steps[0].done, false);
  assert.ok(publishBlockers(content).some((b) => b.includes('姓名')));
});

test('联系方式：邮箱 / 电话 / 任一链接有地址即算完成', () => {
  const noEmailPhone = withBasics(buildDefaultContent(), { email: '', phone: '', links: [{ label: 'GitHub', url: '' }] });
  assert.equal(firstPublishChecklist(noEmailPhone, { previewed: false, published: false, incomplete: 0 }).steps[1].done, false);
  const withLink = withBasics(buildDefaultContent(), { email: '', phone: '', links: [{ label: 'GitHub', url: 'github.com/me' }] });
  assert.equal(firstPublishChecklist(withLink, { previewed: false, published: false, incomplete: 0 }).steps[1].done, true);
});

test('经历步骤只认填完必填项的教育 / 经历 / 项目；隐藏模块不算', () => {
  const content = buildDefaultContent();
  // 清掉教育 / 经历 / 项目的必填字段：只剩技能等能力类模块
  const stripped: ResumeContent = {
    modules: content.modules.map((m) => {
      if (m.type === 'education' || m.type === 'experience' || m.type === 'projects') return { ...m, items: [] } as typeof m;
      return m;
    }),
  };
  assert.equal(hasHistory(stripped), false);
  // 不是硬问题：技能模块仍有可展示内容，允许直接发布
  assert.deepEqual(publishBlockers(stripped), []);

  const hidden: ResumeContent = {
    modules: stripped.modules.map((m) => (m.type === 'basics' ? m : { ...m, visible: false })),
  };
  assert.equal(hasHistory(hidden), false);
  assert.ok(publishBlockers(hidden).some((b) => b.includes('可展示')));
});

test('只有姓名时，发布前会提示页面几乎为空', () => {
  const content: ResumeContent = withBasics(
    { modules: buildBlankContent().modules.filter((m) => m.type === 'basics') },
    { name: '张三' },
  );
  assert.equal(getBasics(content)?.name, '张三');
  const blockers = publishBlockers(content);
  assert.equal(blockers.length, 1);
  assert.ok(blockers[0].includes('可展示'));
});
