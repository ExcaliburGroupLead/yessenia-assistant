CREATE TABLE `intake_submission_receipts` (
	`id` int AUTO_INCREMENT NOT NULL,
	`tokenId` int NOT NULL,
	`templateId` int NOT NULL,
	`submissionId` int NOT NULL,
	`requestHash` varchar(64) NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `intake_submission_receipts_id` PRIMARY KEY(`id`),
	CONSTRAINT `idx_intake_receipt_token_template` UNIQUE(`tokenId`,`templateId`)
);
--> statement-breakpoint
ALTER TABLE `appointments` ADD `packageSessionReturnedAt` timestamp;