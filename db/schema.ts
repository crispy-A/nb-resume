import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import type { ResumeContent } from '@/lib/resume/schema';

/**
 * 简历主表。
 * - content 存编辑中的草稿（整棵模块树 JSON），由 lib/resume/schema.ts 的 zod 做校验
 * - published_content 存最近一次"发布"时的内容快照；为 null 表示从未发布、对外不可见。
 *   展示页 / 打印页只读这个快照，编辑中的中间状态不会漏给访客（见 README「草稿与发布」）
 * - theme 存展示页主题 id（标题与主题改动即时生效，不经过发布）
 */
export const resumes = sqliteTable('resumes', {
  id: text('id').primaryKey(),
  title: text('title').notNull().default('我的简历'),
  slug: text('slug').notNull().unique(),
  theme: text('theme').notNull().default('editorial'),
  /** 纸面版式 id（见 lib/resume/schema.ts 的 LAYOUT_IDS）；与主题一样属于外观，改动即时生效 */
  layout: text('layout').notNull().default('classic'),
  content: text('content', { mode: 'json' }).$type<ResumeContent>().notNull(),
  publishedContent: text('published_content', { mode: 'json' }).$type<ResumeContent>(),
  publishedAt: integer('published_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
});

export type ResumeRow = typeof resumes.$inferSelect;
export type ResumeInsert = typeof resumes.$inferInsert;
