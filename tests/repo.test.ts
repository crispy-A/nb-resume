import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * 数据访问层集成测试：在一个临时 SQLite 文件上跑真实迁移和真实读写。
 * DATABASE_PATH 必须在加载 @/db 之前设置（连接在模块加载时建立），所以用动态 import。
 */
const dir = mkdtempSync(join(tmpdir(), 'resumate-test-'));
process.env.DATABASE_PATH = join(dir, 'test.db');

let repo: typeof import('../lib/resume/repo');
let runMigrations: () => void;
let buildDefaultContent: () => ReturnType<typeof import('../lib/resume/default-content').buildDefaultContent>;

before(async () => {
  ({ runMigrations } = await import('../db/migrate'));
  repo = await import('../lib/resume/repo');
  ({ buildDefaultContent } = await import('../lib/resume/default-content'));
});

after(() => {
  // Windows 上 SQLite 句柄没关时目录删不掉（EPERM），留给系统清理临时目录
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* 见上 */
  }
});

test('迁移幂等：空库跑两遍迁移后表可用', () => {
  runMigrations();
  runMigrations();
});

test('新建 → 读取 → 更新 → 删除', async () => {
  assert.deepEqual(await repo.listResumes(), []);
  const created = await repo.createResume({ title: '测试简历', slug: 'test-resume', theme: 'sakura', content: buildDefaultContent() });
  assert.equal(created.slug, 'test-resume');
  assert.equal(created.theme, 'sakura');
  assert.equal((await repo.getResumeBySlug('test-resume'))?.title, '测试简历');
  assert.equal((await repo.getResumeById(created.id))?.id, created.id);

  const basics = created.content.modules.find((m) => m.type === 'basics')!;
  assert.ok(basics, '默认模板带个人信息模块');
  const updated = await repo.updateResume(created.id, {
    title: '改名了',
    content: { modules: created.content.modules.map((m) => (m.type === 'basics' ? { ...m, items: { ...m.items, name: '新名字' } } : m)) },
  });
  assert.equal(updated.title, '改名了');
  assert.equal((updated.content.modules.find((m) => m.type === 'basics')!.items as { name: string }).name, '新名字');
  assert.equal((await repo.listResumes()).length, 1);

  await repo.deleteResume(created.id);
  assert.equal(await repo.getResumeById(created.id), null);
});

test('slug 唯一：新建撞名抛 SlugTaken；改成别人的 slug 抛 SlugTaken；保留自己的不抛', async () => {
  const a = await repo.createResume({ title: 'A', slug: 'dup' });
  await assert.rejects(repo.createResume({ title: 'B', slug: 'dup' }), (e: unknown) => e instanceof repo.SlugTaken);
  const b = await repo.createResume({ title: 'B', slug: 'other' });
  await assert.rejects(repo.updateResume(b.id, { slug: 'dup' }), (e: unknown) => e instanceof repo.SlugTaken);
  const kept = await repo.updateResume(b.id, { slug: 'other', title: 'B2' });
  assert.equal(kept.slug, 'other');
  assert.equal(kept.title, 'B2');
  await assert.rejects(repo.updateResume('no-such-id', { title: 'x' }), (e: unknown) => e instanceof repo.ResumeNotFound);
  await repo.deleteResume(a.id);
  await repo.deleteResume(b.id);
});

test('自动生成的 slug 不会撞车', async () => {
  const ids = new Set<string>();
  for (let i = 0; i < 20; i++) {
    const r = await repo.createResume({ title: `r${i}` });
    ids.add(r.slug);
    await repo.deleteResume(r.id);
  }
  assert.equal(ids.size, 20);
});

test('编码防线：疑似 UTF-8 被按 Latin-1 解码的内容拒绝写入', async () => {
  const r = await repo.createResume({ title: '编码测试', slug: 'encoding', content: buildDefaultContent() });
  const mojibake = Array.from(new TextEncoder().encode('前端工程师')).map((b) => String.fromCharCode(b)).join('');
  await assert.rejects(repo.updateResume(r.id, { title: mojibake }), (e: unknown) => e instanceof repo.MojibakeDetected);
  const content = JSON.parse(JSON.stringify(r.content));
  content.modules.find((m: { type: string }) => m.type === 'basics').items.name = mojibake;
  await assert.rejects(repo.updateResume(r.id, { content }), (e: unknown) => e instanceof repo.MojibakeDetected);
  assert.equal((await repo.getResumeById(r.id))?.title, '编码测试', '被拒绝的写入不落库');
  await repo.deleteResume(r.id);
});

const withName = (content: ReturnType<typeof buildDefaultContent>, name: string) => ({
  modules: content.modules.map((m) => (m.type === 'basics' ? { ...m, items: { ...m.items, name } } : m)),
});
const nameOf = (content: { modules: { type: string; items: unknown }[] }) => (content.modules.find((m) => m.type === 'basics')!.items as { name: string }).name;

test('保存即生效：没有草稿 / 发布两态，展示页直接读取当前内容、标题与外观', async () => {
  const content = buildDefaultContent();
  const r = await repo.createResume({ title: '保存测试', slug: 'live', content });
  assert.equal(nameOf((await repo.getResumeBySlug('live'))!.content), '陈可欣', '新建保存后即可从展示数据读取');
  const before = (await repo.getResumeStateBySlug('live'))!;

  await repo.updateResume(r.id, { content: withName(content, '新的名字') });
  assert.equal(nameOf((await repo.getResumeBySlug('live'))!.content), '新的名字', '保存后的内容立即成为展示页读到的版本');
  const afterUpdate = (await repo.getResumeStateBySlug('live'))!;
  assert.ok(afterUpdate.updatedAt.getTime() >= before.updatedAt.getTime(), '保存会刷新 updatedAt（PDF 新鲜度依据）');

  // 改标题 / 主题也立即生效（现在只有一份当前数据）
  await repo.updateResume(r.id, { title: '只改标题', theme: 'sakura' });
  const updated = (await repo.getResumeBySlug('live'))!;
  assert.equal(updated.title, '只改标题');
  assert.equal(updated.theme, 'sakura');
  assert.equal(updated.layout, 'classic');
  const listItem = (await repo.listResumes()).find((x) => x.id === r.id)!;
  assert.deepEqual(Object.keys(listItem).sort(), ['createdAt', 'id', 'slug', 'theme', 'title', 'updatedAt']);
  await repo.deleteResume(r.id);
  assert.equal(await repo.getResumeBySlug('live'), null);
});

test('空白模板：常用模块齐全、能通过校验，必填项留空', async () => {
  const { buildBlankContent } = await import('../lib/resume/default-content');
  const blank = buildBlankContent();
  const types = blank.modules.map((m) => m.type);
  for (const t of ['basics', 'education', 'experience', 'projects', 'skills']) assert.ok(types.includes(t as never), `缺少模块 ${t}`);
  const r = await repo.createResume({ title: '空白', slug: 'blank', content: blank });
  assert.equal(nameOf(r.content), '');
  assert.equal(nameOf((await repo.getResumeStateBySlug('blank'))!.resume.content), '');
  await repo.deleteResume(r.id);
});

test('版式：随主题一样保存后即时生效；非法版式被拒', async () => {
  const content = buildDefaultContent();
  const r = await repo.createResume({ title: '版式测试', slug: 'layout-test', content });
  assert.equal(r.layout, 'classic', '默认校招蓝（classic id）');
  const updated = await repo.updateResume(r.id, { layout: 'twoColumn' });
  assert.equal(updated.layout, 'twoColumn');
  assert.equal((await repo.getResumeBySlug('layout-test'))!.layout, 'twoColumn', '展示页读当前版式');
  await assert.rejects(repo.updateResume(r.id, { layout: 'nope' as never }), '非法版式被拒');

  await repo.deleteResume(r.id);
});

test('文字排版：默认值、保存后即时读回、旧 fontScale 换算、非法值被拒、复制外观时跟随', async () => {
  const r = await repo.createResume({ title: '排版测试', slug: 'typo-test' });
  assert.deepEqual(r.typography, { fontSizePt: 11.5, lineHeight: 1.5, bodyBold: false, moduleGap: 4, pageMargin: 8 });

  const next = { fontSizePt: 13, lineHeight: 1.8, bodyBold: true, moduleGap: 6, pageMargin: 12 };
  const updated = await repo.updateResume(r.id, { typography: next });
  assert.deepEqual(updated.typography, next);
  assert.deepEqual((await repo.getResumeBySlug('typo-test'))!.typography, next, '展示页数据读当前文字排版');
  await assert.rejects(repo.updateResume(r.id, { typography: { fontSizePt: 9, lineHeight: 1.5, bodyBold: false, moduleGap: 4, pageMargin: 8 } as never }), '非法字号被拒');
  await assert.rejects(repo.updateResume(r.id, { typography: { fontSizePt: 12, lineHeight: 1.5, bodyBold: false, moduleGap: 4, pageMargin: 99 } as never }), '非法页边距被拒');

  // 旧字段 fontScale 仍可写入：读时换算成正文字号
  const legacy = await repo.updateResume(r.id, { typography: { fontScale: 1.15, lineHeight: 1.8, bodyBold: false } as never });
  assert.deepEqual(legacy.typography, { fontSizePt: 13, lineHeight: 1.8, bodyBold: false, moduleGap: 4, pageMargin: 8 }, 'fontScale 1.15 → 13pt，缺的新字段取默认');
  await repo.updateResume(r.id, { typography: next });

  const dup = await repo.duplicateResume(r.id, { title: '排版副本' });
  assert.deepEqual(dup.typography, next, 'copyAppearance 默认沿用文字排版');
  const dupDefault = await repo.duplicateResume(r.id, { title: '排版默认外观副本', copyAppearance: false });
  assert.deepEqual(dupDefault.typography, { fontSizePt: 11.5, lineHeight: 1.5, bodyBold: false, moduleGap: 4, pageMargin: 8 }, 'copyAppearance=false 用默认文字排版');
  for (const x of [r, dup, dupDefault]) await repo.deleteResume(x.id);
});

test('复制简历：复制当前内容；外观可选；slug 自动避让 / 冲突报错', async () => {
  const content = buildDefaultContent();
  const source = await repo.createResume({ title: '源简历', slug: 'copy-src', theme: 'midnight', layout: 'twoColumn', content });
  await repo.updateResume(source.id, { content: withName(content, '源简历里的新名字') });

  // 默认复制外观 + 自动 slug
  const dup = await repo.duplicateResume(source.id, { title: '副本一' });
  assert.equal(dup.slug, 'copy-src-copy');
  assert.equal(dup.title, '副本一');
  assert.equal(dup.theme, 'midnight');
  assert.equal(dup.layout, 'twoColumn');
  assert.equal(nameOf(dup.content), '源简历里的新名字', '复制的是当前保存的内容');
  assert.equal((await repo.getResumeById(dup.id))?.id, dup.id, '新副本已独立存在');

  // 第二次同名：自动避让 -copy-2；copyAppearance=false 用默认外观
  const dup2 = await repo.duplicateResume(source.id, { title: '副本二', copyAppearance: false });
  assert.equal(dup2.slug, 'copy-src-copy-2');
  assert.equal(dup2.theme, 'editorial');
  assert.equal(dup2.layout, 'classic');

  // 显式 slug：可用则用；被占用（源简历自己也算）抛 SlugTaken
  const dup3 = await repo.duplicateResume(source.id, { title: '副本三', slug: 'copy-explicit' });
  assert.equal(dup3.slug, 'copy-explicit');
  assert.equal(dup3.theme, 'midnight', 'copyAppearance 默认 true');
  await assert.rejects(repo.duplicateResume(source.id, { title: 'x', slug: 'copy-src' }), (e: unknown) => e instanceof repo.SlugTaken);
  await assert.rejects(repo.duplicateResume(source.id, { title: 'x', slug: 'copy-explicit' }), (e: unknown) => e instanceof repo.SlugTaken);
  await assert.rejects(repo.duplicateResume('no-such-id', { title: 'x' }), (e: unknown) => e instanceof repo.ResumeNotFound);

  // 源简历之后的改动不影响已复制出去的副本
  await repo.updateResume(source.id, { content: withName(content, '源简历又改了') });
  assert.equal(nameOf((await repo.getResumeById(dup.id))!.content), '源简历里的新名字');

  for (const r of [source, dup, dup2, dup3]) await repo.deleteResume(r.id);
});
