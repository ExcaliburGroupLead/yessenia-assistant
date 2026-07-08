CREATE TABLE `waitlist_entries` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int,
	`name` varchar(255) NOT NULL,
	`phone` varchar(32),
	`email` varchar(320),
	`serviceName` varchar(128) NOT NULL,
	`durationMinutes` int NOT NULL,
	`price` float,
	`preferredDate` varchar(10),
	`notes` text,
	`status` enum('waiting','notified','booked','cancelled','expired') NOT NULL DEFAULT 'waiting',
	`notifiedAt` timestamp,
	`bookedAppointmentId` int,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `waitlist_entries_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `clients` ADD `cancellationCount` int DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `clients` ADD `lateCancellationCount` int DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_waitlist_status_date` ON `waitlist_entries` (`status`,`preferredDate`);--> statement-breakpoint
CREATE INDEX `idx_waitlist_client` ON `waitlist_entries` (`clientId`);