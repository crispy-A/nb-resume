CREATE TABLE `resumes` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text DEFAULT '我的简历' NOT NULL,
	`slug` text NOT NULL,
	`theme` text DEFAULT 'editorial' NOT NULL,
	`content` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `resumes_slug_unique` ON `resumes` (`slug`);