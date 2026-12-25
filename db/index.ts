import 'dotenv/config';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { resumes, schoolLogos } from './schema';

const DB_PATH = process.env.DATABASE_PATH ?? resolve(process.cwd(), 'data', 'resumes.db');

function createDb() {
  if (!existsSync(dirname(DB_PATH))) mkdirSync(dirname(DB_PATH), { recursive: true });
  const sqlite = new Database(DB_PATH);
  sqlite.pragma('journal_mode = WAL');
  // WAL 下用 NORMAL：不再每次提交都 fsync，写入（自动保存 PATCH）延迟更稳；极端断电可能丢最后一条提交
  sqlite.pragma('synchronous = NORMAL');
  sqlite.pragma('foreign_keys = ON');
  return drizzle(sqlite, { schema: { resumes, schoolLogos } });
}

/**
 * 开发模式下 HMR 会反复加载模块，用 globalThis 缓存连接避免句柄泄漏。
 */
const globalForDb = globalThis as unknown as { __resumateDb?: ReturnType<typeof createDb> };

export const db = globalForDb.__resumateDb ?? createDb();
if (process.env.NODE_ENV !== 'production') globalForDb.__resumateDb = db;

export { resumes, schoolLogos };
export type Db = typeof db;
