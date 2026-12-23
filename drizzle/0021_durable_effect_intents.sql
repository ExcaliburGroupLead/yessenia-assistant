CREATE TABLE `appointment_outbox` (
	`id` int AUTO_INCREMENT NOT NULL,
	`appointmentId` int NOT NULL,
	`revision` int NOT NULL,
	`kind` enum('state_observation','confirmation_observation','calendar_sync','booking_notice','change_notice','owner_notice','waitlist_notice','refund_review') NOT NULL,
	`executionMode` enum('record_only','mock') NOT NULL DEFAULT 'record_only',
	`payload` json NOT NULL,
	`state` enum('held','pending','leased','delivered','exhausted','uncertain','superseded') NOT NULL DEFAULT 'held',
	`attempts` int NOT NULL DEFAULT 0,
	`maxAttempts` int NOT NULL DEFAULT 3,
	`availableAt` timestamp NOT NULL DEFAULT (now()),
	`leaseToken` varchar(64),
	`leaseUntil` timestamp,
	`dispatchStartedAt` timestamp,
	`replaySafety` enum('idempotent','non_idempotent'),
	`providerReceipt` varchar(255),
	`lastErrorCode` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`completedAt` timestamp,
	CONSTRAINT `appointment_outbox_id` PRIMARY KEY(`id`),
	CONSTRAINT `idx_outbox_identity` UNIQUE(`appointmentId`,`revision`,`kind`)
);
--> statement-breakpoint
CREATE TABLE `outbox_guard` (
	`id` int NOT NULL,
	CONSTRAINT `outbox_guard_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `appointments` ADD `effectRevision` int DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `idx_outbox_due` ON `appointment_outbox` (`executionMode`,`state`,`availableAt`);
--> statement-breakpoint
INSERT INTO `outbox_guard` (`id`) VALUES (1);
