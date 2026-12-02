PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_settings` (
	`user_id` text PRIMARY KEY NOT NULL,
	`cycle_start_day` integer DEFAULT 1 NOT NULL,
	`timezone` text DEFAULT 'Asia/Kolkata' NOT NULL,
	`currency` text DEFAULT 'INR' NOT NULL,
	`auto_lock_seconds` integer DEFAULT 60 NOT NULL,
	`hide_amounts_default` integer DEFAULT false NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "settings_cycle_start_day" CHECK("__new_settings"."cycle_start_day" BETWEEN 1 AND 31),
	CONSTRAINT "settings_auto_lock" CHECK("__new_settings"."auto_lock_seconds" >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_settings`("user_id", "cycle_start_day", "timezone", "currency", "auto_lock_seconds", "hide_amounts_default", "updated_at") SELECT "user_id", "cycle_start_day", "timezone", "currency", "auto_lock_seconds", "hide_amounts_default", "updated_at" FROM `settings`;--> statement-breakpoint
DROP TABLE `settings`;--> statement-breakpoint
ALTER TABLE `__new_settings` RENAME TO `settings`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
-- The cycle setting is gone: every account runs on calendar months now.
UPDATE `settings` SET `cycle_start_day` = 1;