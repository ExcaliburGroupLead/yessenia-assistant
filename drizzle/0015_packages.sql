CREATE TABLE `packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`category` varchar(64),
	`tagline` text,
	`priceCents` int NOT NULL,
	`sessionsTotal` int NOT NULL,
	`savingsCents` int DEFAULT 0 NOT NULL,
	`bullets` json,
	`kind` enum('package','membership') DEFAULT 'package' NOT NULL,
	`expiresMonths` int DEFAULT 6 NOT NULL,
	`isActive` boolean DEFAULT true NOT NULL,
	`sortOrder` int DEFAULT 0 NOT NULL,
	`createdAt` timestamp DEFAULT (now()) NOT NULL,
	`updatedAt` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT `packages_id` PRIMARY KEY(`id`)
);--> statement-breakpoint
CREATE TABLE `client_packages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`packageId` int NOT NULL,
	`name` varchar(255) NOT NULL,
	`sessionsTotal` int NOT NULL,
	`sessionsUsed` int DEFAULT 0 NOT NULL,
	`amountCents` int NOT NULL,
	`status` enum('active','completed','expired','cancelled') DEFAULT 'active' NOT NULL,
	`purchasedAt` timestamp DEFAULT (now()) NOT NULL,
	`expiresAt` timestamp,
	`stripeCheckoutSessionId` varchar(256),
	`stripePaymentIntentId` varchar(256),
	`createdAt` timestamp DEFAULT (now()) NOT NULL,
	`updatedAt` timestamp DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP NOT NULL,
	CONSTRAINT `client_packages_id` PRIMARY KEY(`id`)
);--> statement-breakpoint
CREATE INDEX `idx_client_packages_client` ON `client_packages` (`clientId`);--> statement-breakpoint
CREATE INDEX `idx_client_packages_checkout` ON `client_packages` (`stripeCheckoutSessionId`);--> statement-breakpoint
ALTER TABLE `appointments` ADD `clientPackageId` int;
