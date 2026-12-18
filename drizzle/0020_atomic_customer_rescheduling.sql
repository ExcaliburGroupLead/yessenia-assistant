CREATE TABLE `reschedule_requests` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`appointmentId` int NOT NULL,
	`requestId` varchar(36) NOT NULL,
	`requestHash` varchar(64) NOT NULL,
	`previousStartTime` timestamp NOT NULL,
	`startTime` timestamp NOT NULL,
	`endTime` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reschedule_requests_id` PRIMARY KEY(`id`),
	CONSTRAINT `idx_reschedule_client_request` UNIQUE(`clientId`,`requestId`)
);
--> statement-breakpoint
CREATE TABLE `schedule_guard` (
	`id` int NOT NULL,
	CONSTRAINT `schedule_guard_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
-- One practitioner, one local scheduling mutex. Do not create this at runtime.
INSERT INTO `schedule_guard` (`id`) VALUES (1);
