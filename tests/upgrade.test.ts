import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 升级兼容：带数据的旧库跑完迁移后，升级前就存在的简历仍然对外可见。
 * 加"草稿 / 发布"两列之前，展示页读的是 content；迁移里把老数据回填成已发布，可见性才不变。
 * 用独立的临时数据库（DATABASE_PATH 要在加载 @/db 之前设置）。
 */
const realMigrations = fileURLToPath(new URL('../db/migrations', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'resumate-upgrade-'));
process.env.DATABASE_PATH = join(dir, 'upgrade.db');

let runMigrations: (folder?: string) => void;
let repo: typeof import('../lib/resume/repo');
let db: typeof import('../db').db;
let buildDefaultContent: () => ReturnType<typeof import('../lib/resume/default-content').buildDefaultContent>;

before(async () => {
  ({ runMigrations } = await import('../db/migrate'));
  repo = await import('../lib/resume/repo');
  ({ db } = await import('../db'));
  ({ buildDefaultContent } = await import('../lib/resume/default-content'));
});

after(() => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* Windows 上 SQLite 句柄没关时目录删不掉，留给系统清理 */
  }
});

test('旧库里的简历，迁移后自动视为已发布', async () => {
  // 1) 只应用第一个迁移，把库建到还没有发布列的旧版本
  const oldFolder = mkdtempSync(join(tmpdir(), 'resumate-old-migrations-'));
  mkdirSync(join(oldFolder, 'meta'));
  const journal = JSON.parse(readFileSync(join(realMigrations, 'meta/_journal.json'), 'utf8')) as { entries: unknown[] };
  writeFileSync(join(oldFolder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }));
  copyFileSync(join(realMigrations, '0000_striped_giant_man.sql'), join(oldFolder, '0000_striped_giant_man.sql'));
  runMigrations(oldFolder);

  const now = Date.now();
  db.$client
    .prepare('INSERT INTO resumes (id, title, slug, theme, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run('r_old', '升级前的简历', 'old', 'editorial', JSON.stringify(buildDefaultContent()), now, now);
  const columns = (db.$client.prepare("SELECT name FROM pragma_table_info('resumes')").all() as { name: string }[]).map((c) => c.name);
  assert.ok(!columns.includes('published_content'), '旧版本确实没有发布列');

  // 2) 跑完整迁移：0001 加列并回填
  runMigrations();
  assert.ok(await repo.getPublishedBySlug('old'), '升级后旧简历仍然对外可见');
  const draft = (await repo.getResumeDraft('r_old'))!;
  assert.equal(draft.publication.publishedAt?.getTime(), now, '发布时间取原来的更新时间');
  assert.equal(draft.publication.hasUnpublishedChanges, false, '回填的快照与内容一致，不会误报"有未发布的修改"');
  assert.equal((await repo.listPublished()).length, 1);

  // 3) 迁移幂等：再跑一遍不会动任何东西
  runMigrations();
  assert.equal((await repo.getResumeDraft('r_old'))!.publication.publishedAt?.getTime(), now);
});
