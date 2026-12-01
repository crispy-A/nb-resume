/**
 * 初始化数据库：运行迁移 + 若无简历则写入一份默认简历。
 * 用法: npm run db:seed
 */
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { resolve } from 'node:path';
import { db } from '@/db';
import { createResume, listResumes } from '@/lib/resume/repo';
import { buildDefaultContent } from '@/lib/resume/default-content';

async function main() {
  console.log('[seed] running migrations...');
  migrate(db, { migrationsFolder: resolve(process.cwd(), 'db/migrations') });

  const existing = await listResumes();
  if (existing.length > 0) {
    console.log(`[seed] ${existing.length} resume(s) already exist, skipping default seed.`);
    return;
  }

  console.log('[seed] creating default resume...');
  const r = await createResume({
    title: '陈可欣 · 前端工程师',
    slug: 'kexin',
    theme: 'editorial',
    content: buildDefaultContent(),
  });
  console.log(`[seed] created "${r.title}" (slug=${r.slug}, modules=${r.content.modules.length})`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
