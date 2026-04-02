CREATE TABLE `appointments` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`serviceType` varchar(128) NOT NULL,
	`durationMinutes` int NOT NULL DEFAULT 60,
	`price` float,
	`startTime` timestamp NOT NULL,
	`endTime` timestamp NOT NULL,
	`status` enum('scheduled','confirmed','completed','cancelled','no_show') NOT NULL DEFAULT 'scheduled',
	`googleEventId` varchar(256),
	`notes` text,
	`reminderSentAt` timestamp,
	`confirmationSentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `appointments_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `business_settings` (
	`id` int AUTO_INCREMENT NOT NULL,
	`businessName` varchar(255) NOT NULL DEFAULT 'Yessenia''s Massage Therapy',
	`ownerName` varchar(255) NOT NULL DEFAULT 'Yessenia',
	`phone` varchar(32),
	`email` varchar(320),
	`autoReplyThreshold` float NOT NULL DEFAULT 0.85,
	`handOffThreshold` float NOT NULL DEFAULT 0.65,
	`businessHours` json,
	`services` json,
	`cancellationPolicy` text DEFAULT ('24-hour cancellation notice required.'),
	`bookingBufferMinutes` int NOT NULL DEFAULT 15,
	`googleCalendarId` varchar(256),
	`googleRefreshToken` text,
	`googleBusinessAccountId` varchar(256),
	`googleBusinessLocationId` varchar(256),
	`googlePlaceId` varchar(256),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `business_settings_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `campaigns` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`channel` enum('sms','email','both') NOT NULL DEFAULT 'both',
	`subject` varchar(500),
	`body` text NOT NULL,
	`audienceFilter` json,
	`audienceCount` int NOT NULL DEFAULT 0,
	`sentCount` int NOT NULL DEFAULT 0,
	`status` enum('draft','scheduled','sending','sent','cancelled') NOT NULL DEFAULT 'draft',
	`scheduledAt` timestamp,
	`sentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `campaigns_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `client_notes` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`note` text NOT NULL,
	`createdBy` enum('yessenia','ai') NOT NULL DEFAULT 'yessenia',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `client_notes_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `clients` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`phone` varchar(32),
	`email` varchar(320),
	`channel` enum('sms','email','both') NOT NULL DEFAULT 'sms',
	`status` enum('active','blocked','vip') NOT NULL DEFAULT 'active',
	`noShowCount` int NOT NULL DEFAULT 0,
	`rescheduleCount` int NOT NULL DEFAULT 0,
	`isFlagged` boolean NOT NULL DEFAULT false,
	`flagReason` text,
	`preferences` text,
	`summary` text,
	`lastMessages` json DEFAULT ('[]'),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `clients_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` int AUTO_INCREMENT NOT NULL,
	`date` timestamp NOT NULL,
	`category` enum('supplies','equipment','rent','insurance','marketing','software','education','travel','utilities','other') NOT NULL DEFAULT 'other',
	`description` varchar(500) NOT NULL,
	`amount` float NOT NULL,
	`vendor` varchar(255),
	`receiptUrl` text,
	`isRecurring` boolean NOT NULL DEFAULT false,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `expenses_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `intake_form_templates` (
	`id` int AUTO_INCREMENT NOT NULL,
	`name` varchar(255) NOT NULL,
	`description` text,
	`category` enum('medical','waiver','preferences','emergency') NOT NULL,
	`fields` json NOT NULL,
	`isActive` boolean NOT NULL DEFAULT true,
	`sortOrder` int NOT NULL DEFAULT 0,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `intake_form_templates_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `intake_submissions` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`templateId` int NOT NULL,
	`responses` json NOT NULL,
	`signedAt` timestamp,
	`ipAddress` varchar(64),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `intake_submissions_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `intake_tokens` (
	`id` int AUTO_INCREMENT NOT NULL,
	`token` varchar(128) NOT NULL,
	`clientId` int NOT NULL,
	`appointmentId` int,
	`usedAt` timestamp,
	`expiresAt` timestamp NOT NULL,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `intake_tokens_id` PRIMARY KEY(`id`),
	CONSTRAINT `intake_tokens_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `invoices` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`appointmentId` int,
	`invoiceNumber` varchar(32) NOT NULL,
	`lineItems` json NOT NULL,
	`subtotal` float NOT NULL,
	`tax` float NOT NULL DEFAULT 0,
	`discount` float NOT NULL DEFAULT 0,
	`total` float NOT NULL,
	`status` enum('draft','sent','paid','overdue','cancelled') NOT NULL DEFAULT 'draft',
	`stripePaymentIntentId` varchar(256),
	`paidAt` timestamp,
	`sentAt` timestamp,
	`dueDate` timestamp,
	`notes` text,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `invoices_id` PRIMARY KEY(`id`),
	CONSTRAINT `invoices_invoiceNumber_unique` UNIQUE(`invoiceNumber`)
);
--> statement-breakpoint
CREATE TABLE `messages` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`direction` enum('inbound','outbound') NOT NULL,
	`channel` enum('sms','email') NOT NULL DEFAULT 'sms',
	`body` text NOT NULL,
	`senderType` enum('client','yessenia','ai') NOT NULL,
	`status` enum('new','processing','ai_replied','pending_review','sent','archived') NOT NULL DEFAULT 'new',
	`intent` enum('booking','reschedule','cancel','inquiry','yessenia_directive','other') DEFAULT 'other',
	`confidence` float,
	`action` enum('auto','hand_off'),
	`draftReplyToClient` text,
	`draftReplyToYessenia` text,
	`reasoning` text,
	`calendarAction` enum('create','update','cancel','none') DEFAULT 'none',
	`proposedTime` timestamp,
	`appointmentId` int,
	`aiResponse` json,
	`readAt` timestamp,
	`sentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	CONSTRAINT `messages_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `notification_log` (
	`id` int AUTO_INCREMENT NOT NULL,
	`type` enum('confirmation','reminder','hand_off_alert','booking_alert','custom') NOT NULL,
	`recipient` enum('client','yessenia') NOT NULL,
	`clientId` int,
	`messageId` int,
	`appointmentId` int,
	`channel` enum('sms','email','push') NOT NULL DEFAULT 'push',
	`body` text NOT NULL,
	`status` enum('pending','sent','failed') NOT NULL DEFAULT 'pending',
	`sentAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `notification_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `referrals` (
	`id` int AUTO_INCREMENT NOT NULL,
	`referrerId` int NOT NULL,
	`referredClientId` int,
	`referredName` varchar(255) NOT NULL,
	`referredPhone` varchar(32),
	`referredEmail` varchar(320),
	`code` varchar(32) NOT NULL,
	`status` enum('pending','booked','completed','rewarded') NOT NULL DEFAULT 'pending',
	`rewardDescription` varchar(255),
	`rewardAppliedAt` timestamp,
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `referrals_id` PRIMARY KEY(`id`),
	CONSTRAINT `referrals_code_unique` UNIQUE(`code`)
);
--> statement-breakpoint
CREATE TABLE `reviews` (
	`id` int AUTO_INCREMENT NOT NULL,
	`clientId` int NOT NULL,
	`appointmentId` int,
	`rating` int NOT NULL,
	`comment` text,
	`response` text,
	`respondedAt` timestamp,
	`status` enum('pending','published','hidden') NOT NULL DEFAULT 'pending',
	`token` varchar(128),
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `reviews_id` PRIMARY KEY(`id`),
	CONSTRAINT `reviews_token_unique` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` int AUTO_INCREMENT NOT NULL,
	`openId` varchar(64) NOT NULL,
	`name` text,
	`email` varchar(320),
	`loginMethod` varchar(64),
	`role` enum('user','admin') NOT NULL DEFAULT 'user',
	`createdAt` timestamp NOT NULL DEFAULT (now()),
	`updatedAt` timestamp NOT NULL DEFAULT (now()) ON UPDATE CURRENT_TIMESTAMP,
	`lastSignedIn` timestamp NOT NULL DEFAULT (now()),
	CONSTRAINT `users_id` PRIMARY KEY(`id`),
	CONSTRAINT `users_openId_unique` UNIQUE(`openId`)
);
