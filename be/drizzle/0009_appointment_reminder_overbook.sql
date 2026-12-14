ALTER TABLE "appointments" ADD COLUMN "send_reminder" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "appointments" ADD COLUMN "is_overbook" boolean DEFAULT false NOT NULL;