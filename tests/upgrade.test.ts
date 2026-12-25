import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ResumeContent } from '../lib/resume/schema';

/**
 * 升级兼容：发布功能删除前的旧库（带 published_content / published_at）跑完 0003 迁移后：
 * - 两列被删除；content 原样保留并成为唯一可读的当前内容（包括从未发布过的草稿）
 * - 迁移幂等。用独立的临时数据库（DATABASE_PATH 要在加载 @/db 之前设置）。
 */
const realMigrations = fileURLToPath(new URL('../db/migrations', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'resumate-upgrade-'));
process.env.DATABASE_PATH = join(dir, 'upgrade.db');

let runMigrations: (folder?: string) => void;
let repo: typeof import('../lib/resume/repo');
let db: typeof import('../db').db;
let buildDefaultContent: () => ResumeContent;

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

function nameOf(content: ResumeContent): string {
  return (content.modules.find((m) => m.type === 'basics')!.items as { name: string }).name;
}

test('旧库升级：删除发布两列，保留当前 content，已发布与未发布都按当前内容读取', async () => {
  // 1) 只应用 0000~0002，把库建到「仍有发布两列」的上一版本
  const oldFolder = mkdtempSync(join(tmpdir(), 'resumate-old-migrations-'));
  mkdirSync(join(oldFolder, 'meta'));
  const journal = JSON.parse(readFileSync(join(realMigrations, 'meta/_journal.json'), 'utf8')) as {
    entries: { tag: string }[];
  };
  const previous = journal.entries.slice(0, 3);
  writeFileSync(join(oldFolder, 'meta/_journal.json'), JSON.stringify({ ...journal, entries: previous }));
  for (const e of previous) copyFileSync(join(realMigrations, `${e.tag}.sql`), join(oldFolder, `${e.tag}.sql`));
  runMigrations(oldFolder);

  const now = Date.now();
  const current = buildDefaultContent();
  const draft: ResumeContent = {
    modules: current.modules.map((m) => (m.type === 'basics' ? { ...m, items: { ...m.items, name: '未发布的新内容' } } : m)),
  };
  const insert = db.$client.prepare(
    'INSERT INTO resumes (id, title, slug, theme, layout, content, published_content, published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  insert.run('r_published', '升级前已发布', 'old', 'editorial', 'classic', JSON.stringify(current), JSON.stringify(current), now, now, now);
  insert.run('r_unpublished', '升级前未发布', 'old-draft', 'editorial', 'classic', JSON.stringify(draft), null, null, now, now);
  const beforeColumns = (db.$client.prepare("SELECT name FROM pragma_table_info('resumes')").all() as { name: string }[]).map((c) => c.name);
  assert.ok(beforeColumns.includes('published_content') && beforeColumns.includes('published_at'), '旧版本确实带发布两列');

  // 2) 跑完整迁移：0003 删除发布两列
  runMigrations();
  const afterColumns = (db.$client.prepare("SELECT name FROM pragma_table_info('resumes')").all() as { name: string }[]).map((c) => c.name);
  assert.ok(!afterColumns.includes('published_content'));
  assert.ok(!afterColumns.includes('published_at'));
  assert.ok(afterColumns.includes('typography'), '0004 迁移新增 typography 列');

  assert.equal(nameOf((await repo.getResumeBySlug('old'))!.content), nameOf(current), '已发布旧简历的当前内容原样保留');
  assert.equal(nameOf((await repo.getResumeBySlug('old-draft'))!.content), '未发布的新内容', '从未发布的内容现在也是当前内容，无需发布');
  assert.equal((await repo.listResumes()).length, 2);
  const state = (await repo.getResumeStateBySlug('old'))!;
  assert.equal(state.updatedAt.getTime(), now);
  assert.deepEqual((await repo.getResumeBySlug('old'))!.typography, { fontSizePt: 11.5, lineHeight: 1.5, bodyBold: false, moduleGap: 4, pageMargin: 8 }, '旧数据默认文字排版');

  // 3) 迁移幂等：再跑一遍不会动任何东西
  runMigrations();
  assert.equal(nameOf((await repo.getResumeBySlug('old-draft'))!.content), '未发布的新内容');

  // 4) 0006 校徽库：建表并写入东北大学种子行（BLOB 309×83 PNG），搜索可按名称 / 别名命中
  const library = await import('../lib/resume/school-logo-library');
  const all = await library.searchSchoolLogos('');
  assert.equal(all.length, 1);
  assert.deepEqual(
    all.map((x) => [x.id, x.name, x.width, x.height, x.url]),
    [['neu', '东北大学', 309, 83, '/api/school-logos/neu/image']],
  );
  assert.deepEqual((await library.searchSchoolLogos('东北')).map((x) => x.id), ['neu']);
  assert.deepEqual((await library.searchSchoolLogos('neu')).map((x) => x.id), ['neu']);
  assert.deepEqual((await library.searchSchoolLogos('東北大學')).map((x) => x.id), ['neu']);
  assert.deepEqual(await library.searchSchoolLogos('不存在的学校'), []);
  assert.deepEqual(await library.searchSchoolLogos('东北', 0).then((r) => r.map((x) => x.id)), ['neu'], 'limit 过小回落到 1 条');
  const logo = await library.getSchoolLogoImage('neu');
  assert.ok(logo);
  assert.equal(logo.mime, 'image/png');
  assert.equal(logo.image.length, 11036);
  assert.equal(logo.image.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', '种子图片是 PNG');
  assert.equal(await library.getSchoolLogoImage('missing'), null);
});
