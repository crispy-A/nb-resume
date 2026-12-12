/**
 * 写入示例简历（slug=kexin）。表结构不用管：服务启动时会自动迁移（instrumentation.ts），
 * 这里也会先跑一遍迁移，保证在没启过服务的新环境里直接可用。
 * 已有简历时不写入。用法: npm run db:seed
 */
import { createResume, listResumes, publishResume } from '@/lib/resume/repo';
import { runMigrations } from '@/db/migrate';
import { buildDefaultContent } from '@/lib/resume/default-content';

async function main() {
  console.log('[seed] running migrations...');
  runMigrations();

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
  // 示例直接发布，/r/kexin 开箱即可访问；新建的简历默认是未发布的草稿
  await publishResume(r.id, r.content);
  console.log(`[seed] created "${r.title}" (slug=${r.slug}, modules=${r.content.modules.length}) and published it`);
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
