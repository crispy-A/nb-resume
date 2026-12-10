import { resolve } from 'node:path';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { db } from './index';

/**
 * 把 db/migrations 里尚未应用的迁移跑一遍（幂等）。
 * 服务启动时由 instrumentation.ts 调用；scripts/seed.ts 也用它。
 * standalone 部署时 cwd 是 server.js 所在目录，Dockerfile 会把 db/migrations 一并拷进去。
 */
export function runMigrations(migrationsFolder: string = resolve(process.cwd(), 'db/migrations')): void {
  migrate(db, { migrationsFolder });
}
