ALTER TABLE `resumes` ADD `published_content` text;--> statement-breakpoint
ALTER TABLE `resumes` ADD `published_at` integer;--> statement-breakpoint
-- 升级前已有的简历默认视为"已发布"：加这两列之前展示页读的就是 content，
-- 回填后对外可见性保持不变；之后新建的简历需要手动发布一次
UPDATE `resumes` SET `published_content` = `content`, `published_at` = `updated_at`;