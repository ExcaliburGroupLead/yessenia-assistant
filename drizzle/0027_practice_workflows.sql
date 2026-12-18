ALTER TABLE invoices ADD clientPackageId int, ADD invoiceDate date;
--> statement-breakpoint
ALTER TABLE client_notes ADD sharedWithClient boolean DEFAULT false NOT NULL, ADD deletedAt timestamp NULL;
--> statement-breakpoint
ALTER TABLE clients ADD marketingSmsAt timestamp NULL, ADD marketingSmsPhone varchar(32);
--> statement-breakpoint
ALTER TABLE client_packages ADD manualSaleId varchar(36), ADD CONSTRAINT client_packages_manualSaleId_unique UNIQUE (manualSaleId);
