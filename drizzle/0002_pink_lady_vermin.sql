ALTER TABLE `notification_log` ADD `twilioSid` varchar(64);--> statement-breakpoint
ALTER TABLE `notification_log` ADD `deliveryStatus` varchar(32);--> statement-breakpoint
CREATE INDEX `idx_notiflog_twilio_sid` ON `notification_log` (`twilioSid`);