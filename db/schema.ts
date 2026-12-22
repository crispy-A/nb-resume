import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
import type { ResumeContent, ResumeTypography } from '@/lib/resume/schema';

/**
 * 简历主表。
 * - content 存简历内容（整棵模块树 JSON），由 lib/resume/schema.ts 的 zod 校验；保存后即是展示页读到的版本
 * - title / slug / theme / layout 是每份简历的元信息与外观
 * - 项目所有数据访问都需要管理会话（启动时生成的唯一密钥），因此没有草稿 / 发布两态
 */
export const resumes = sqliteTable('resumes', {
  id: text('id').primaryKey(),
  title: text('title').notNull().default('我的简历'),
  slug: text('slug').notNull().unique(),
  theme: text('theme').notNull().default('editorial'),
  /** 纸面版式 id（见 lib/resume/schema.ts 的 LAYOUT_IDS）；与主题一样属于外观，改动即时生效 */
  layout: text('layout').notNull().default('classic'),
  /** 文字排版（字号倍率 / 行间距 / 正文加粗）；可空，老数据读出时由 schema 补默认值 */
  typography: text('typography', { mode: 'json' }).$type<ResumeTypography>(),
  content: text('content', { mode: 'json' }).$type<ResumeContent>().notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()),
});

export type ResumeRow = typeof resumes.$inferSelect;
export type ResumeInsert = typeof resumes.$inferInsert;
