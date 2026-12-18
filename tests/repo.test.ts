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

test('草稿与发布：未发布时对外不可见；发布后展示页读快照，之后的编辑不影响它', async () => {
  const content = buildDefaultContent();
  const r = await repo.createResume({ title: '发布测试', slug: 'pub', content });

  // 从未发布
  let draft = (await repo.getResumeDraft(r.id))!;
  assert.equal(draft.publication.publishedAt, null);
  assert.equal(draft.publication.hasUnpublishedChanges, true);
  assert.equal(draft.publishedContent, null);
  assert.equal(await repo.getPublishedBySlug('pub'), null, '未发布 → 展示页拿不到');
  assert.deepEqual(await repo.listPublished(), []);

  // 发布
  const published = await repo.publishResume(r.id, r.content);
  assert.ok(published.publication.publishedAt instanceof Date);
  assert.equal(published.publication.hasUnpublishedChanges, false);
  assert.ok((await repo.getPublishedBySlug('pub'))!, '发布后对外可见');
  assert.equal((await repo.listPublished()).length, 1);

  // 再编辑：草稿变了，已发布版本不变
  await repo.updateResume(r.id, { content: withName(content, '草稿里的新名字') });
  assert.equal(nameOf((await repo.getPublishedBySlug('pub'))!.content), '陈可欣', '已发布版本不受草稿影响');
  draft = (await repo.getResumeDraft(r.id))!;
  assert.equal(nameOf(draft.resume.content), '草稿里的新名字', '编辑器读草稿');
  assert.equal(draft.publication.hasUnpublishedChanges, true);
  assert.equal((await repo.listResumes())[0].publication.hasUnpublishedChanges, true, '后台列表也带这个状态');

  // 把内容改回原样：与已发布快照一致 → 不再提示"有未发布的修改"
  await repo.updateResume(r.id, { content });
  assert.equal((await repo.getResumeDraft(r.id))!.publication.hasUnpublishedChanges, false, '改回原样后与已发布一致');

  // 改标题 / 主题不算内容改动（它们即时生效，不经过发布）
  await repo.updateResume(r.id, { title: '只改标题', theme: 'sakura' });
  assert.equal((await repo.getResumeDraft(r.id))!.publication.hasUnpublishedChanges, false);
  assert.equal((await repo.getPublishedBySlug('pub'))!.theme, 'sakura', '主题改动对外即时生效');

  // 发布不存在的简历 → ResumeNotFound
  await assert.rejects(repo.publishResume('no-such-id', content), (e: unknown) => e instanceof repo.ResumeNotFound);
  await repo.deleteResume(r.id);
});

test('空白模板：常用模块齐全、能通过校验，必填项留空', async () => {
  const { buildBlankContent } = await import('../lib/resume/default-content');
  const blank = buildBlankContent();
  const types = blank.modules.map((m) => m.type);
  for (const t of ['basics', 'education', 'experience', 'projects', 'skills']) assert.ok(types.includes(t as never), `缺少模块 ${t}`);
  const r = await repo.createResume({ title: '空白', slug: 'blank', content: blank });
  assert.equal(nameOf(r.content), '');
  assert.equal(await repo.getPublishedBySlug('blank'), null, '新建的简历默认未发布');
  await repo.deleteResume(r.id);
});

test('版式：随主题一样即时生效，不进发布快照；展示页与草稿都读当前值', async () => {
  const content = buildDefaultContent();
  const r = await repo.createResume({ title: '版式测试', slug: 'layout-test', content });
  assert.equal(r.layout, 'classic', '默认经典单栏');
  await repo.publishResume(r.id, r.content);

  // 只改版式：属于外观，不算"未发布的内容修改"
  const updated = await repo.updateResume(r.id, { layout: 'twoColumn' });
  assert.equal(updated.layout, 'twoColumn');
  assert.equal((await repo.getResumeDraft(r.id))!.publication.hasUnpublishedChanges, false, '改版式不应标记内容有改动');
  assert.equal((await repo.getPublishedBySlug('layout-test'))!.layout, 'twoColumn', '展示页读当前版式（即时生效）');
  await assert.rejects(repo.updateResume(r.id, { layout: 'nope' as never }), '非法版式被拒');

  // 导出 → 导入保留版式
  const { exportFile } = await import('../lib/resume/portable');
  const file = exportFile(updated);
  assert.equal(file.resume.layout, 'twoColumn');
  await repo.deleteResume(r.id);
});

test('复制简历：复制草稿内容、不带发布状态；外观可选；slug 自动避让 / 冲突报错', async () => {
  const content = buildDefaultContent();
  const source = await repo.createResume({ title: '源简历', slug: 'copy-src', theme: 'midnight', layout: 'twoColumn', content });
  await repo.publishResume(source.id, source.content);
  // 草稿改动：复制要拿草稿（未发布的新名字），而不是已发布快照
  await repo.updateResume(source.id, { content: withName(content, '草稿里的新名字') });

  // 默认复制外观 + 自动 slug
  const dup = await repo.duplicateResume(source.id, { title: '副本一' });
  assert.equal(dup.slug, 'copy-src-copy');
  assert.equal(dup.title, '副本一');
  assert.equal(dup.theme, 'midnight');
  assert.equal(dup.layout, 'twoColumn');
  assert.equal(nameOf(dup.content), '草稿里的新名字', '复制的是草稿内容');
  const dupDraft = (await repo.getResumeDraft(dup.id))!;
  assert.equal(dupDraft.publication.publishedAt, null, '不复制发布状态');
  assert.equal(dupDraft.publishedContent, null);
  assert.equal(await repo.getPublishedBySlug('copy-src-copy'), null, '新简历对外不可见');
  assert.equal((await repo.listResumes()).find((r) => r.id === dup.id)?.publication.hasUnpublishedChanges, true);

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

  // 源简历之后的改动不影响已复制出去的草稿
  await repo.updateResume(source.id, { content: withName(content, '源简历又改了') });
  assert.equal(nameOf((await repo.getResumeById(dup.id))!.content), '草稿里的新名字');

  for (const r of [source, dup, dup2, dup3]) await repo.deleteResume(r.id);
});
