ALTER TABLE `shipments` ADD COLUMN `settlement_status` text NOT NULL DEFAULT 'unknown';
--> statement-breakpoint
ALTER TABLE `shipments` ADD COLUMN `settlement_date` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `shipments` ADD COLUMN `upfront_payment_date` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `shipments` ADD COLUMN `reserve_payment_date` text NOT NULL DEFAULT '';
--> statement-breakpoint
ALTER TABLE `shipments` ADD COLUMN `cpr_number` text NOT NULL DEFAULT '';
