ALTER TABLE "reminder_templates" ADD COLUMN "provider_template" varchar(120);--> statement-breakpoint
ALTER TABLE "reminder_templates" ADD COLUMN "provider_language" varchar(10) DEFAULT 'es_AR' NOT NULL;--> statement-breakpoint
ALTER TABLE "reminder_templates" ADD COLUMN "provider_variables" jsonb;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "template_params" jsonb;--> statement-breakpoint
ALTER TABLE "reminders" ADD COLUMN "next_attempt_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "reminders_provider_msg_idx" ON "reminders" USING btree ("provider_message_id");