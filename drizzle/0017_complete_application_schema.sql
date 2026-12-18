CREATE TABLE `blog_posts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(220) NOT NULL,
	`title` varchar(255) NOT NULL,
	`excerpt` text,
	`content` mediumtext NOT NULL,
	`coverImageUrl` varchar(512),
	`published` boolean NOT NULL DEFAULT false,
	`publishedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `blog_posts_id` PRIMARY KEY(`id`),
	CONSTRAINT `blog_posts_slug_unique` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `media_uploads` (
	`id` int AUTO_INCREMENT NOT NULL,
	`mediaKey` varchar(48) NOT NULL,
	`filename` varchar(255),
	`mimeType` varchar(100) NOT NULL,
	`sizeBytes` int NOT NULL,
	`dataBase64` longtext NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `media_uploads_id` PRIMARY KEY(`id`),
	CONSTRAINT `media_uploads_mediaKey_unique` UNIQUE(`mediaKey`)
);
--> statement-breakpoint
CREATE TABLE `time_blocks` (
	`id` int AUTO_INCREMENT NOT NULL,
	`title` varchar(120) NOT NULL DEFAULT 'Personal',
	`startTime` timestamp NOT NULL,
	`endTime` timestamp NOT NULL,
	`recurrence` enum('none','weekly') NOT NULL DEFAULT 'none',
	`recurrenceUntil` timestamp,
	`googleEventId` varchar(256),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `time_blocks_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `appointments` ADD `homework` text;--> statement-breakpoint
ALTER TABLE `business_settings` ADD `paymentMode` enum('stripe','zelle') DEFAULT 'zelle' NOT NULL;--> statement-breakpoint
ALTER TABLE `campaigns` ADD `imageUrl` varchar(512);--> statement-breakpoint
CREATE INDEX `idx_time_blocks_start` ON `time_blocks` (`startTime`);