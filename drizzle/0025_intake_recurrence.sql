ALTER TABLE `intake_form_templates` ADD `recurrence` enum('once','per_appointment') DEFAULT 'once' NOT NULL;--> statement-breakpoint
ALTER TABLE `intake_submissions` ADD `appointmentId` int;