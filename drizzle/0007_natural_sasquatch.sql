ALTER TABLE `users` ADD `clientId` int;--> statement-breakpoint
CREATE INDEX `idx_users_client` ON `users` (`clientId`);