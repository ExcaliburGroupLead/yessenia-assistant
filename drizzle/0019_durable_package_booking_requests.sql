ALTER TABLE `appointments` ADD `bookingRequestId` varchar(36);--> statement-breakpoint
ALTER TABLE `appointments` ADD `bookingRequestHash` varchar(64);--> statement-breakpoint
ALTER TABLE `appointments` ADD CONSTRAINT `idx_appointments_booking_request` UNIQUE(`clientId`,`bookingRequestId`);