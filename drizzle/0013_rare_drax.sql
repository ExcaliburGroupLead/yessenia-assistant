ALTER TABLE `business_settings` ADD `rebookRemindersEnabled` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `business_settings` ADD `rebookAfterDays` int DEFAULT 45 NOT NULL;--> statement-breakpoint
ALTER TABLE `clients` ADD `lastRebookReminderAt` timestamp;