import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';

/**
 * 简历主表。
 * - content 存整个模块树（JSON），由 lib/resume/schema.ts 的 zod 做校验
 * - theme 存展示页主题 id
 */
export const resumes = sqliteTable('resumes', {
  id: text('id').primaryKey(),
  title: text('title').notNull().default('我的简历'),
  slug: text('slug').notNull().unique(),
  theme: text('theme').notNull().default('editorial'),
  content: text('content', { mode: 'json' }).notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
});

export type ResumeRow = typeof resumes.$inferSelect;
export type ResumeInsert = typeof resumes.$inferInsert;
