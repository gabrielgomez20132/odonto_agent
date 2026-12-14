ALTER TABLE "consents" ADD COLUMN "sign_token_hash" varchar(64);--> statement-breakpoint
ALTER TABLE "consents" ADD COLUMN "sign_token_expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_sign_token_unique" UNIQUE("sign_token_hash");