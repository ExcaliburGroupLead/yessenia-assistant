ALTER TABLE `clients` ADD `stripeCustomerId` varchar(256);--> statement-breakpoint
ALTER TABLE `clients` ADD `stripePaymentMethodId` varchar(256);--> statement-breakpoint
ALTER TABLE `clients` ADD `cardBrand` varchar(32);--> statement-breakpoint
ALTER TABLE `clients` ADD `cardLast4` varchar(8);--> statement-breakpoint
ALTER TABLE `clients` ADD `cardSavedAt` timestamp;