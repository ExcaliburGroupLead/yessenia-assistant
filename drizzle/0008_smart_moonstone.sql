CREATE TABLE `orders` (
	`id` int AUTO_INCREMENT NOT NULL,
	`productId` int NOT NULL,
	`clientId` int,
	`quantity` int NOT NULL DEFAULT 1,
	`amountCents` int NOT NULL,
	`customerEmail` varchar(320),
	`customerName` varchar(255),
	`shippingAddress` json,
	`status` enum('paid','fulfilled','refunded','cancelled') NOT NULL DEFAULT 'paid',
	`stripeCheckoutSessionId` varchar(256),
	`stripePaymentIntentId` varchar(256),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `orders_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `products` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`priceCents` int NOT NULL,
	`imageUrl` text,
	`isActive` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `products_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_orders_checkout` ON `orders` (`stripeCheckoutSessionId`);--> statement-breakpoint
CREATE INDEX `idx_orders_client` ON `orders` (`clientId`);--> statement-breakpoint
CREATE INDEX `idx_orders_created` ON `orders` (`createdAt`);