ALTER TABLE `clients` ADD `smsConsent` boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `clients` ADD `smsConsentAt` timestamp;--> statement-breakpoint
ALTER TABLE `clients` ADD `smsOptOutAt` timestamp;