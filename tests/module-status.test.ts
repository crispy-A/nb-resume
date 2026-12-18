import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moduleNavStatus } from '../lib/resume/module-status';
import { buildBlankContent, buildDefaultContent } from '../lib/resume/default-content';
import { createModule, type Module, type ResumeContent } from '../lib/resume/schema';

const mod = (content: ResumeContent, type: string): Module => content.modules.find((m) => m.type === type)!;

test('默认模板：个人信息完整、经历显示条数、技能显示分组统计、隐藏模块显示已隐藏', () => {
  const content = buildDefaultContent();
  assert.deepEqual(moduleNavStatus(mod(content, 'basics')), { text: '✓ 完整', tone: 'ok' });
  assert.deepEqual(moduleNavStatus(mod(content, 'education')), { text: '1 条', tone: 'muted' });
  assert.deepEqual(moduleNavStatus(mod(content, 'experience')), { text: '2 条', tone: 'muted' });
  assert.deepEqual(moduleNavStatus(mod(content, 'projects')), { text: '3 条', tone: 'muted' });
  assert.deepEqual(moduleNavStatus(mod(content, 'skills')), { text: '3 组 · 11 项', tone: 'muted' });
  assert.deepEqual(moduleNavStatus(mod(content, 'credentials')), { text: '2 条', tone: 'muted' });
  assert.deepEqual(moduleNavStatus(mod(content, 'languages')), { text: '2 条', tone: 'muted' });
  assert.deepEqual(moduleNavStatus(mod(content, 'custom')), { text: '已隐藏', tone: 'muted' });
});

test('空白模板：个人信息未完善，空的列表与技能都显示空', () => {
  const content = buildBlankContent();
  assert.deepEqual(moduleNavStatus(mod(content, 'basics')), { text: '! 未完善', tone: 'warn' });
  for (const t of ['education', 'experience', 'projects']) {
    assert.deepEqual(moduleNavStatus(mod(content, t)), { text: '空', tone: 'muted' });
  }
  assert.deepEqual(moduleNavStatus(mod(content, 'skills')), { text: '空', tone: 'muted' });
});

test('个人信息：有姓名但没联系方式 / 占位名都算未完善', () => {
  const content = buildDefaultContent();
  const noContact: ResumeContent = {
    modules: content.modules.map((m) => (m.type === 'basics' ? ({ ...m, items: { ...m.items, email: '', phone: '', links: [] } } as typeof m) : m)),
  };
  assert.deepEqual(moduleNavStatus(mod(noContact, 'basics')), { text: '! 未完善', tone: 'warn' });
  const placeholder: ResumeContent = {
    modules: content.modules.map((m) => (m.type === 'basics' ? ({ ...m, items: { ...m.items, name: '你的名字' } } as typeof m) : m)),
  };
  assert.deepEqual(moduleNavStatus(mod(placeholder, 'basics')), { text: '! 未完善', tone: 'warn' });
});

test('列表模块：有必填为空的条目时显示「! N 条未完善」，并计入 warn 态', () => {
  const content = buildDefaultContent();
  const withBlank: ResumeContent = {
    modules: content.modules.map((m) =>
      m.type === 'experience' && Array.isArray(m.items)
        ? ({ ...m, items: [...m.items, { ...m.items[0], id: 'exp_blank', org: '' }] } as typeof m)
        : m,
    ),
  };
  assert.deepEqual(moduleNavStatus(mod(withBlank, 'experience')), { text: '! 1 条未完善', tone: 'warn' });
  // 原数组没被动过
  const expItems = mod(content, 'experience').items;
  assert.equal(Array.isArray(expItems) ? expItems.length : -1, 2);
});

test('隐藏模块一律「已隐藏」，不显示条数或告警', () => {
  const content = buildDefaultContent();
  const hidden: ResumeContent = {
    modules: content.modules.map((m) => (m.type === 'experience' ? ({ ...m, visible: false } as typeof m) : m)),
  };
  assert.deepEqual(moduleNavStatus(mod(hidden, 'experience')), { text: '已隐藏', tone: 'muted' });
});

test('自我评价：正文字数 / 只有标签时显示标签数 / 都空显示空', () => {
  const about = createModule('about');
  assert.deepEqual(moduleNavStatus(about), { text: '空', tone: 'muted' });
  assert.deepEqual(moduleNavStatus({ ...about, items: { body: '', traits: ['细心', '直接'] } }), { text: '2 个标签', tone: 'muted' });
  const body = '三年前端经验，专注 React。';
  assert.deepEqual(moduleNavStatus({ ...about, items: { body, traits: [] } }), { text: `${body.length} 字`, tone: 'muted' });
});

test('专业技能：有分组但没有任何技能时也算空', () => {
  const skills = createModule('skills');
  assert.deepEqual(moduleNavStatus({ ...skills, items: { showLevels: false, groups: [{ id: 'g1', name: '前端', skills: [] }] } }), { text: '空', tone: 'muted' });
  assert.deepEqual(
    moduleNavStatus({ ...skills, items: { showLevels: false, groups: [{ id: 'g1', name: '前端', skills: [{ name: 'React', note: '' }, { name: 'TS', note: '' }] }] } }),
    { text: '1 组 · 2 项', tone: 'muted' },
  );
});
