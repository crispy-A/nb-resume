import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockHasContent, toBlocks, type Block } from '../lib/resume/render';
import { buildDefaultContent } from '../lib/resume/default-content';
import type { ResumeContent } from '../lib/resume/schema';

type Entries = Extract<Block, { kind: 'entries' }>;
const entriesOf = (content: ResumeContent, type: string): Entries['entries'] => {
  const block = toBlocks(content).find((b) => b.moduleType === type);
  assert.ok(block && block.kind === 'entries', `没有 ${type} 的 entries 区块`);
  return block.entries;
};

test('空区块判定：条目为空 / 技能组为空 / 简介为空的区块不展示', () => {
  const content = buildDefaultContent();
  const languages = content.modules.find((m) => m.type === 'languages')!;
  languages.visible = true;
  languages.items = [];
  const langBlock = toBlocks(content).find((b) => b.moduleType === 'languages');
  assert.ok(langBlock);
  assert.equal(blockHasContent(langBlock!), false, '语言条目为空时标题不应展示');

  const education = content.modules.find((m) => m.type === 'education')!;
  const eduBlock = toBlocks({ ...content, modules: [{ ...education, items: [] }] })[0];
  assert.equal(blockHasContent(eduBlock), false, '必填条目被过滤后区块为空');
  assert.equal(blockHasContent({ kind: 'about', moduleId: 'x', moduleType: 'about', title: '简介', body: '  ', traits: [] }), false);
  assert.equal(blockHasContent({ kind: 'about', moduleId: 'x', moduleType: 'about', title: '简介', body: '有内容', traits: [] }), true);
  assert.equal(blockHasContent({ kind: 'skills', moduleId: 'x', moduleType: 'skills', title: '技能', groups: [], showLevels: false }), false);
  assert.equal(blockHasContent(toBlocks(content).find((b) => b.kind === 'basics')!), true, 'basics 始终展示');
});

test('只输出可见且完整的条目；隐藏模块整体不出现', () => {
  const content = buildDefaultContent();
  // 默认模板里的"开源贡献"是隐藏的
  assert.equal(toBlocks(content).some((b) => b.moduleType === 'custom'), false);
  content.modules.find((m) => m.type === 'custom')!.visible = true;
  content.modules.find((m) => m.type === 'education')!.items.push({ id: 'e2', school: '', degree: '', major: '', period: { start: '', end: null }, gpa: '', courses: [], honors: '', logoUrl: '' });
  assert.deepEqual(entriesOf(content, 'education').map((e) => e.primary), ['华东师范大学']);
  assert.deepEqual(entriesOf(content, 'custom').map((e) => e.primary), ['ant-design · Contributor']);
});

test('教育经历校徽：默认预设东北大学校徽，渲染时映射到校徽库接口；清空不显示；上传地址保留', () => {
  const content = buildDefaultContent();
  const education = content.modules.find((m) => m.type === 'education')!;
  // 默认模板与新建条目都带预设外链
  const first = education.items[0] as { logoUrl?: string };
  assert.equal(first.logoUrl, 'https://www.neu.edu.cn/images/libpic/logo.png');
  // 渲染 IR 换成校徽库图片接口（数据库读取，不访问外网，PDF 也能加载）
  assert.equal(entriesOf(content, 'education')[0].logoUrl, '/api/school-logos/neu/image');
  // 旧静态路径 / 已保存的校徽库接口地址都归一化到同一个接口（不重复加 basePath）
  first.logoUrl = '/school-logos/neu.png';
  assert.equal(entriesOf(content, 'education')[0].logoUrl, '/api/school-logos/neu/image');
  first.logoUrl = '/api/school-logos/neu/image';
  assert.equal(entriesOf(content, 'education')[0].logoUrl, '/api/school-logos/neu/image');
  first.logoUrl = '/api/school-logos/custom-school/image';
  assert.equal(entriesOf(content, 'education')[0].logoUrl, '/api/school-logos/custom-school/image');
  // 清空 → 不渲染校徽
  first.logoUrl = '';
  assert.equal(entriesOf(content, 'education')[0].logoUrl, '');
  // 本地上传的站内地址 / 旧自定义外链原样保留
  first.logoUrl = '/api/uploads/0123456789abcdef.png';
  assert.equal(entriesOf(content, 'education')[0].logoUrl, '/api/uploads/0123456789abcdef.png');
  first.logoUrl = 'https://example.com/logo.png';
  assert.equal(entriesOf(content, 'education')[0].logoUrl, 'https://example.com/logo.png');
});

test('一句话简介：IR 仍保留（展示页使用），但纸面 Sheet 不再渲染（由组件与冒烟覆盖）', () => {
  const content = buildDefaultContent();
  const basics = toBlocks(content).find((b) => b.kind === 'basics');
  assert.ok(basics && basics.kind === 'basics');
  assert.ok(basics.summary.length > 0, '展示页需要的简介仍保留在 IR 中');
});

test('自定义模块：空标题条目不进 IR', () => {
  const content = buildDefaultContent();
  const custom = content.modules.find((m) => m.type === 'custom')!;
  custom.visible = true;
  custom.items.push({ id: 'c-empty', title: ' ', subtitle: '', body: '有正文也没用' });
  assert.deepEqual(entriesOf(content, 'custom').map((e) => e.primary), ['ant-design · Contributor']);
});

test('要点：留空的行不进 IR（拍平路径与具名子项目一致）', () => {
  const content = buildDefaultContent();
  const exp = content.modules.find((m) => m.type === 'experience')!;
  exp.items[0].subprojects.push({ id: 'sx', name: '', role: '', detail: '', summary: '', tags: [], bullets: ['', '  ', '直接写在经历下的要点'], links: [] });
  exp.items[0].subprojects[0].bullets.push('', '\t');
  const [first] = entriesOf(content, 'experience');
  assert.deepEqual(first.bullets, ['直接写在经历下的要点']);
  assert.deepEqual(first.subprojects?.[0].bullets, ['负责飞书审批流前端模块重构，将 12 个遗留 Class 组件迁移到 Hooks，包体积减少 38%']);
});

test('链接：空 URL 与不安全协议被剔除，无协议头的补 https', () => {
  const content = buildDefaultContent();
  const basics = content.modules.find((m) => m.type === 'basics')!;
  basics.items.links = [
    { label: 'ok', url: 'github.com/me' },
    { label: 'js', url: 'javascript:alert(1)' },
    { label: 'empty', url: '   ' },
  ];
  basics.items.avatarUrl = 'data:image/png;base64,AAAA';
  const block = toBlocks(content).find((b) => b.kind === 'basics');
  assert.ok(block && block.kind === 'basics');
  assert.deepEqual(block.links, [{ label: 'ok', url: 'https://github.com/me' }]);
  assert.equal(block.avatarUrl, '', '不安全的头像 URL 回落为首字');
});

test('日期格式：证书的日精度日期不再出现连字符', () => {
  const content = buildDefaultContent();
  content.modules.find((m) => m.type === 'credentials')!.items[0].date = '2023-10-05';
  assert.deepEqual(entriesOf(content, 'credentials').map((e) => e.period), ['2023.10.05', '2022.11']);
});

test('回归：默认模板的关键输出保持稳定', () => {
  const content = buildDefaultContent();
  const [exp0, exp1] = entriesOf(content, 'experience');
  assert.equal(exp0.primary, '字节跳动');
  assert.deepEqual(exp0.subprojects?.map((s) => s.bullets.length), [1, 2]);
  assert.equal(exp1.subprojects?.length, 1);
  const projects = entriesOf(content, 'projects');
  assert.equal(projects.length, 3);
  assert.deepEqual(projects[1].bullets, ['封装 Button、Modal、Table 等 8 个基础组件，单元测试覆盖率 90%+']);
  assert.deepEqual(projects[0].links, [{ label: '线上地址', url: 'https://form.kexin.dev' }]);
});
