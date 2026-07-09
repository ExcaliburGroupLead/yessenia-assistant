CREATE TABLE `audit_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int,
	`messageId` int,
	`channel` enum('sms','email'),
	`agentMode` varchar(16),
	`input` text,
	`intent` varchar(32),
	`confidence` float,
	`modelAction` enum('auto','hand_off'),
	`chosenAction` enum('auto','hand_off'),
	`output` text,
	`draftToYessenia` text,
	`reasoning` text,
	`outboundSids` json,
	`rawResponse` json,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `audit_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_audit_client` ON `audit_log` (`clientId`);--> statement-breakpoint
CREATE INDEX `idx_audit_created` ON `audit_log` (`createdAt`);