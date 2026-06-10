CREATE INDEX `idx_appointments_client` ON `appointments` (`clientId`);--> statement-breakpoint
CREATE INDEX `idx_appointments_start` ON `appointments` (`startTime`);--> statement-breakpoint
CREATE INDEX `idx_messages_client` ON `messages` (`clientId`);--> statement-breakpoint
CREATE INDEX `idx_messages_created` ON `messages` (`createdAt`);