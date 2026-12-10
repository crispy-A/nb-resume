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
