import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  isRichTextEmpty,
  normalizeRichTextHref,
  richTextToPlainText,
  sanitizeRichTextHtml,
} from '../lib/resume/rich-text';
import { ResumeContentSchema } from '../lib/resume/schema';
import { buildDefaultContent } from '../lib/resume/default-content';
import { toBlocks } from '../lib/resume/render';
import { buildCheckup } from '../lib/resume/checkup';

test('富文本白名单：保留加粗 / 斜体 / 对齐 / 列表 / 缩进 / 安全链接，去掉脚本与事件', () => {
  const dirty = '<p style="text-align: justify; color:red" onclick="evil()"><strong>粗体</strong><em>斜体</em><script>alert(1)</script><a href="javascript:alert(2)" onmouseover="x">坏链接</a><a href="example.com/team">好链接</a></p><ul><li><b>一</b></li></ul><blockquote style="margin-left:40px">缩进</blockquote><img src=x onerror="evil">';
  const clean = sanitizeRichTextHtml(dirty);
  assert.match(clean, /<p style="text-align:justify">/);
  assert.doesNotMatch(clean, /onclick|onmouseover|onerror|<script|<img|javascript:|color:red/i);
  assert.match(clean, /<strong>粗体<\/strong><em>斜体<\/em>/);
  assert.match(clean, /<a href="https:\/\/example\.com\/team" target="_blank" rel="noopener noreferrer">好链接<\/a>/);
  assert.match(clean, /<ul><li><b>一<\/b><\/li><\/ul>/);
  assert.match(clean, /<blockquote>缩进<\/blockquote>/);
});

test('富文本空值与纯文本：只有 <br> 视为空；链接协议归一化', () => {
  assert.equal(isRichTextEmpty('<br>'), true);
  assert.equal(isRichTextEmpty('<p><strong></strong></p>'), true);
  assert.equal(isRichTextEmpty('<p>有内容</p>'), false);
  assert.equal(richTextToPlainText('<p>第一段</p><ul><li>要点</li></ul>'), '第一段\n要点');
  assert.equal(normalizeRichTextHref('example.com'), 'https://example.com');
  assert.equal(normalizeRichTextHref('javascript:alert(1)'), '');
  assert.equal(normalizeRichTextHref('mailto:a@b.com'), 'mailto:a@b.com');
});

test('默认模板的新字段：经历 / 项目有部门、富文本、月份时间，且默认非子模块模式', () => {
  const parsed = ResumeContentSchema.parse(buildDefaultContent());
  const exp = parsed.modules.find((m) => m.type === 'experience')!.items;
  const prj = parsed.modules.find((m) => m.type === 'projects')!.items;
  assert.equal(exp[0].org, '字节跳动');
  assert.equal(exp[0].role, '前端开发实习生');
  assert.equal(exp[0].department, '飞书');
  assert.equal(exp[0].location, '上海');
  assert.equal(exp[0].submoduleMode, false);
  assert.match(exp[0].detail, /<ul>/);
  assert.match(exp[0].detail, /<strong>38%<\/strong>/);
  assert.equal(prj[0].name, '低代码表单引擎');
  assert.equal(prj[0].role, '核心开发者');
  assert.equal(prj[0].department, '前端架构组');
  assert.equal(prj[0].location, '上海');
  assert.equal(prj[0].submoduleMode, false);
  assert.match(prj[0].detail, /form\.kexin\.dev/);
  assert.match(prj[0].detail, /href="https:\/\/form\.kexin\.dev"/);
  assert.match(exp[0].period.start, /^\d{4}-\d{2}$/);
});

test('旧数据迁移：子项目转成富文本子模块，保留子模块模式；扁平要点并入主详情', () => {
  const legacy = {
    modules: [{
      id: 'm1', type: 'experience', title: '实习经历', visible: true,
      items: [{
        id: 'e1', org: '旧公司', role: '开发', location: '北京', period: { start: '2023-01', end: '2023-06' },
        url: '', tags: [], subprojects: [{ id: 's1', name: '旧项目', role: '核心开发', summary: '', tags: [], bullets: ['主导重构，性能提升 20%'], links: [] }], featured: true,
      }],
    }],
  };
  const parsed = ResumeContentSchema.parse(legacy);
  const item = parsed.modules.find((m) => m.type === 'experience')!.items[0];
  assert.equal(item.submoduleMode, true);
  assert.equal(item.department, '');
  assert.match(item.subprojects[0].detail, /主导重构，性能提升 20%/);
  assert.equal(item.subprojects[0].name, '旧项目');
  assert.equal(item.subprojects[0].role, '核心开发');
});

test('旧数据的扁平要点不需要子模块模式：转成主编辑框的富文本列表', () => {
  const legacy = {
    modules: [{
      id: 'm1', type: 'projects', title: '项目经历', visible: true,
      items: [{ id: 'p1', name: '旧项目', role: '开发', period: { start: '2022-01', end: '2022-03' }, bullets: ['做了功能，提升 30%'] }],
    }],
  };
  const parsed = ResumeContentSchema.parse(legacy);
  const item = parsed.modules.find((m) => m.type === 'projects')!.items[0];
  assert.equal(item.submoduleMode, false);
  assert.match(item.detail, /做了功能，提升 30%/);
  const block = toBlocks(parsed).find((b) => b.kind === 'entries');
  assert.ok(block && block.kind === 'entries');
  assert.equal(block.entries[0].detail, item.detail);
});

test('新富文本条目的列表项会进入要点质量检查（主编辑框与子模块）', () => {
  const parsed = ResumeContentSchema.parse({
    modules: [{
      id: 'm1', type: 'projects', title: '项目经历', visible: true,
      items: [{
        id: 'p1', name: '作品集', role: '', department: '', location: '',
        period: { start: '2025-01', end: null },
        detail: '<ul><li>负责某功能</li></ul>',
        submoduleMode: true,
        subprojects: [{ id: 's1', name: '子模块', role: '', detail: '<ul><li>主导重构，首屏提升 30%</li></ul>', summary: '', tags: [], bullets: [], links: [] }],
        summary: '', tags: [], links: [], coverUrl: '', featured: true,
      }],
    }],
  });
  const report = buildCheckup(parsed);
  assert.equal(report.bulletStats.total, 2);
  const issues = report.issues.filter((i) => i.section === 'bullets');
  assert.equal(issues.length, 1);
  assert.equal(issues[0].target.kind, 'bullet');
  if (issues[0].target.kind === 'bullet') {
    assert.equal(issues[0].target.subId, '');
    assert.equal(issues[0].target.bulletIndex, 0);
  }
});
