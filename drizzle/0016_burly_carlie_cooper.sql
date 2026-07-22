-- Catch the committed migrations up to drizzle/schema.ts for FRESH databases.
-- The live database already has everything below (created by the April 2026
-- deployment / drizzle-kit push), so there this file fails fast on the first
-- duplicate-column error and server/migrate.ts skips it as already-applied.
ALTER TABLE `business_settings` ADD `addOns` json;--> statement-breakpoint
CREATE TABLE `magic_link_tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(320) NOT NULL,
	`token` varchar(128) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`usedAt` timestamp,
	`ipAddress` varchar(45),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `magic_link_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `magic_link_tokens_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `client_sessions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`token` varchar(128) NOT NULL,
	`expiresAt` timestamp NOT NULL,
	`ipAddress` varchar(45),
	`userAgent` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `client_sessions_id` PRIMARY KEY(`id`),
	CONSTRAINT `client_sessions_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `service_packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`price` float NOT NULL,
	`sessionCount` int NOT NULL,
	`applicableServices` json NOT NULL,
	`applicableVariantMinutes` json,
	`expiresAfterDays` int,
	`isActive` boolean NOT NULL DEFAULT true,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `service_packages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `client_packages_legacy` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`packageId` int NOT NULL,
	`packageName` varchar(255) NOT NULL,
	`applicableServices` json NOT NULL,
	`applicableVariantMinutes` json,
	`sessionsTotal` int NOT NULL,
	`sessionsRemaining` int NOT NULL,
	`pricePaid` float NOT NULL,
	`purchasedAt` timestamp NOT NULL DEFAULT (now()),
	`expiresAt` timestamp,
	`status` enum('active','expired','refunded','exhausted') NOT NULL DEFAULT 'active',
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `client_packages_legacy_id` PRIMARY KEY(`id`)
);
