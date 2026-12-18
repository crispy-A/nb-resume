import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCheckup } from '../lib/resume/checkup';
import { EN_BULLET_STRATEGY } from '../lib/resume/bullet-quality';
import { buildBlankContent, buildDefaultContent } from '../lib/resume/default-content';
import { createModule, type ResumeContent } from '../lib/resume/schema';

function withBasics(content: ResumeContent, patch: Record<string, unknown>): ResumeContent {
  return {
    modules: content.modules.map((m) => (m.type === 'basics' ? ({ ...m, items: { ...m.items, ...patch } } as typeof m) : m)),
  };
}

test('默认模板（未发布）：要点质量报「1 / 9 条缺少数字」，实习经历 3 项待优化，其余通过', () => {
  const content = buildDefaultContent();
  const report = buildCheckup(content, { published: false, hasUnpublishedChanges: false });

  assert.deepEqual(
    report.sections.map((s) => s.key),
    ['identity', 'contact', 'module-experience', 'module-projects', 'module-education', 'bullets', 'blank', 'links', 'publish'],
  );
  const byKey = Object.fromEntries(report.sections.map((s) => [s.key, s]));

  assert.deepEqual([byKey.identity.level, byKey.identity.statusText], ['pass', '通过']);
  assert.deepEqual([byKey.contact.level, byKey.contact.statusText], ['pass', '通过']);
  assert.deepEqual([byKey['module-experience'].level, byKey['module-experience'].statusText], ['warn', '3 项待优化']);
  assert.deepEqual([byKey['module-projects'].level, byKey['module-projects'].statusText], ['pass', '通过']);
  assert.deepEqual([byKey['module-education'].level, byKey['module-education'].statusText], ['pass', '通过']);
  assert.deepEqual([byKey.bullets.level, byKey.bullets.statusText], ['warn', '1 / 9 条缺少数字']);
  assert.deepEqual([byKey.blank.level, byKey.blank.statusText], ['pass', '通过']);
  assert.deepEqual([byKey.links.level, byKey.links.statusText], ['pass', '通过']);
  assert.deepEqual([byKey.publish.level, byKey.publish.statusText], ['info', '尚未发布']);

  assert.deepEqual(report.bulletStats, { total: 9, withoutMetric: 1 });
  assert.equal(report.issues.length, 3);
  assert.equal(report.summary.level, 'warn');
  assert.equal(report.summary.text, '3 项建议完善');

  // 每个问题只出现一次（矩阵行只做汇总）
  assert.equal(new Set(report.issues.map((i) => i.id)).size, report.issues.length);
  assert.ok(report.sections.filter((s) => s.key.startsWith('module-')).every((s) => s.issues.length === 0));

  const first = report.issues[0];
  assert.equal(first.code, 'bullet-weak-start');
  assert.equal(first.actionLabel, '定位到这条要点');
  assert.ok(first.title.includes('「字节跳动 › 审批流前端模块重构」第 1 条要点：以"负责"开头'));
  assert.ok(first.detail.includes('主导 / 推动 / 设计 / 实现'));
  const expModule = content.modules.find((m) => m.type === 'experience')!;
  assert.deepEqual(first.target, { kind: 'bullet', moduleId: expModule.id, itemId: 'exp_1', subId: 'sub_1', bulletIndex: 0 });
});

test('空白模板：身份信息 ×、联系方式 !，其余为 ○/未填写；摘要为「1 处无法展示 · 1 项建议完善」', () => {
  const report = buildCheckup(buildBlankContent(), { published: false, hasUnpublishedChanges: false });
  const byKey = Object.fromEntries(report.sections.map((s) => [s.key, s]));
  assert.deepEqual([byKey.identity.level, byKey.identity.statusText], ['fail', '未填写']);
  assert.deepEqual([byKey.contact.level, byKey.contact.statusText], ['warn', '建议完善']);
  assert.deepEqual([byKey['module-experience'].level, byKey['module-experience'].statusText], ['info', '未填写']);
  assert.deepEqual([byKey.bullets.level, byKey.bullets.statusText], ['info', '暂无要点']);
  assert.deepEqual([byKey.blank.level, byKey.blank.statusText], ['pass', '通过']);
  assert.deepEqual([byKey.links.level, byKey.links.statusText], ['info', '暂无链接']);
  assert.equal(report.summary.level, 'fail');
  assert.equal(report.summary.text, '1 处无法展示 · 1 项建议完善');
  assert.deepEqual(report.issues.map((i) => i.code), ['missing-name', 'missing-contact']);
  // fail 排在 warn 前面
  assert.equal(report.issues[0].level, 'fail');
  assert.equal(report.issues[0].target.kind, 'field');
  assert.equal(report.issues[1].target.kind, 'field');
});

test('模板占位名「你的名字」按未填写处理', () => {
  const report = buildCheckup(withBasics(buildDefaultContent(), { name: '你的名字' }), { published: false, hasUnpublishedChanges: false });
  const identity = report.sections.find((s) => s.key === 'identity')!;
  assert.equal(identity.level, 'fail');
  const issue = identity.issues[0];
  assert.equal(issue.code, 'missing-name');
  assert.equal(issue.actionLabel, '去填写');
  assert.equal(issue.target.kind === 'field' && issue.target.field, 'name');
});

test('空白条目：可见列表模块里缺必填字段的条目各有定位，隐藏模块与未完成条目的要点不参与', () => {
  const content = buildDefaultContent();
  const blankProject = {
    id: 'prj_blank',
    name: '',
    role: '',
    period: { start: '2025-01', end: null },
    summary: '',
    tags: [],
    subprojects: [{ id: 'sub_blank', name: '子模块', role: '', summary: '', tags: [], bullets: ['负责某功能，服务 10 万用户'], links: [] }],
    links: [],
    coverUrl: '',
    featured: false,
  };
  const withBlank: ResumeContent = {
    modules: content.modules.map((m) => (m.type === 'projects' ? ({ ...m, items: [...m.items, blankProject] } as typeof m) : m)),
  };
  const report = buildCheckup(withBlank, { published: false, hasUnpublishedChanges: false });
  const blank = report.sections.find((s) => s.key === 'blank')!;
  assert.deepEqual([blank.level, blank.statusText], ['fail', '1 项']);
  const issue = blank.issues[0];
  assert.equal(issue.code, 'incomplete-item');
  assert.equal(issue.title, '项目经历 · 第 4 条未完成');
  assert.ok(issue.detail.includes('未填写项目名称'));
  assert.equal(issue.actionLabel, '定位并填写');
  const projects = content.modules.find((m) => m.type === 'projects')!;
  assert.deepEqual(issue.target, { kind: 'item', moduleId: projects.id, itemId: 'prj_blank' });

  // 未完成条目里的要点不进入要点检查（总数仍为 9）
  assert.equal(report.bulletStats.total, 9);
  const projectsSection = report.sections.find((s) => s.key === 'module-projects')!;
  assert.deepEqual([projectsSection.level, projectsSection.statusText], ['fail', '1 项未完成']);

  // 隐藏模块：行显示「已隐藏」，其条目与要点都不再报问题
  const hidden: ResumeContent = {
    modules: withBlank.modules.map((m) => (m.type === 'projects' ? ({ ...m, visible: false } as typeof m) : m)),
  };
  const hiddenReport = buildCheckup(hidden, { published: false, hasUnpublishedChanges: false });
  const hp = hiddenReport.sections.find((s) => s.key === 'module-projects')!;
  assert.deepEqual([hp.level, hp.statusText], ['info', '已隐藏']);
  assert.equal(hiddenReport.sections.find((s) => s.key === 'blank')!.issues.length, 0);
  assert.equal(hiddenReport.bulletStats.total, 5);
});

test('链接检查：会展示页被丢弃的地址标为 ×，站内地址与 http(s) 放行', () => {
  const content = withBasics(buildDefaultContent(), {
    links: [
      { label: '坏链接', url: 'javascript:alert(1)' },
      { label: '站内', url: '/api/uploads/abc.png' },
    ],
  });
  const report = buildCheckup(content, { published: false, hasUnpublishedChanges: false });
  const links = report.sections.find((s) => s.key === 'links')!;
  assert.deepEqual([links.level, links.statusText], ['fail', '1 条链接不安全']);
  const issue = links.issues[0];
  assert.equal(issue.code, 'unsafe-link');
  assert.equal(issue.level, 'fail');
  assert.ok(issue.title.includes('javascript:alert(1)'));
  assert.ok(issue.detail.includes('个人信息 · 社交链接 1'));
  assert.equal(issue.target.kind === 'field' && issue.target.field, 'link');
  // × 排在 ! 前面
  assert.equal(report.issues[0].code, 'unsafe-link');
});

test('公开可见性：有未发布修改给可执行的「去发布」；已发布且一致为 ✓', () => {
  const content = buildDefaultContent();
  const changed = buildCheckup(content, { published: true, hasUnpublishedChanges: true });
  const sec = changed.sections.find((s) => s.key === 'publish')!;
  assert.deepEqual([sec.level, sec.statusText], ['warn', '有未发布的修改']);
  assert.equal(sec.issues[0].code, 'unpublished-changes');
  assert.equal(sec.issues[0].actionLabel, '去发布');
  assert.deepEqual(sec.issues[0].target, { kind: 'publish' });

  const synced = buildCheckup(content, { published: true, hasUnpublishedChanges: false });
  const s2 = synced.sections.find((s) => s.key === 'publish')!;
  assert.deepEqual([s2.level, s2.statusText], ['pass', '已发布']);
  assert.equal(s2.issues.length, 0);
  // 默认模板已发布一致时仍剩 3 条要点建议（warn），不改变 summary 级别为 fail
  assert.equal(synced.summary.level, 'warn');
});

test('全部通过的简历：摘要为 ✓ 通过，问题列表为空', () => {
  const clean: ResumeContent = {
    modules: [
      (() => {
        const m = createModule('basics');
        m.items = { ...m.items, name: '张三', email: 'zhang@example.com' };
        return m;
      })(),
      {
        ...createModule('projects'),
        items: [
          {
            id: 'p1',
            name: '作品集站',
            role: '',
            period: { start: '2025-01', end: null },
            summary: '',
            tags: [],
            subprojects: [{ id: 's1', name: '', role: '', summary: '', tags: [], bullets: ['主导站点重构，首屏时间减少 42%'], links: [] }],
            links: [],
            coverUrl: '',
            featured: true,
          },
        ],
      },
    ],
  };
  const report = buildCheckup(clean, { published: true, hasUnpublishedChanges: false });
  assert.equal(report.issues.length, 0);
  assert.deepEqual(report.summary, { level: 'pass', text: '通过', fail: 0, warn: 0 });
  assert.ok(report.sections.every((s) => s.level === 'pass' || s.level === 'info'));
});

test('没有个人信息模块：身份信息报缺失且不可定位，联系方式为未填写', () => {
  const content: ResumeContent = { modules: buildDefaultContent().modules.filter((m) => m.type !== 'basics') };
  const report = buildCheckup(content, { published: false, hasUnpublishedChanges: false });
  const identity = report.sections.find((s) => s.key === 'identity')!;
  assert.equal(identity.level, 'fail');
  assert.equal(identity.issues[0].code, 'missing-basics');
  assert.deepEqual(identity.issues[0].target, { kind: 'none' });
  assert.equal(identity.issues[0].actionLabel, '');
  const contact = report.sections.find((s) => s.key === 'contact')!;
  assert.deepEqual([contact.level, contact.issues.length], ['info', 0]);
});

test('自定义策略可注入 buildCheckup（例如双语时按英文规则）', () => {
  const content = buildDefaultContent();
  const contentEn = {
    modules: content.modules.map((m) => {
      if (m.type !== 'experience' && m.type !== 'projects') return m;
      return {
        ...m,
        items: (m.items as { subprojects: { bullets: string[] }[] }[]).map((it) => ({
          ...it,
          subprojects: it.subprojects.map((sp) => ({ ...sp, bullets: ['Assisted the team with testing tasks'] })),
        })),
      } as typeof m;
    }),
  } as ResumeContent;
  const zh = buildCheckup(contentEn, { published: false, hasUnpublishedChanges: false });
  const zhIssue = zh.issues.find((i) => i.code.startsWith('bullet-'))!;
  assert.ok(zhIssue.title.includes('开头不是动作动词'));

  const en = buildCheckup(contentEn, { published: false, hasUnpublishedChanges: false, strategy: EN_BULLET_STRATEGY });
  assert.equal(en.bulletStats.total, zh.bulletStats.total);
  assert.equal(en.bulletStats.withoutMetric, zh.bulletStats.withoutMetric);
  const enIssue = en.issues.find((i) => i.code.startsWith('bullet-'))!;
  assert.ok(enIssue.title.includes('starts with "Assisted"'));
  assert.ok(enIssue.detail.includes('lead with an action verb'));
});
