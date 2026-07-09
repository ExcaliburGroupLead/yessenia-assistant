ALTER TABLE `appointments` ADD `depositAmountCents` int;--> statement-breakpoint
ALTER TABLE `appointments` ADD `depositStatus` enum('none','pending','paid','refunded','failed') DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE `appointments` ADD `stripeCheckoutSessionId` varchar(256);--> statement-breakpoint
ALTER TABLE `appointments` ADD `stripePaymentIntentId` varchar(256);--> statement-breakpoint
CREATE INDEX `idx_appointments_checkout` ON `appointments` (`stripeCheckoutSessionId`);