CREATE TYPE "public"."bot_direction" AS ENUM('entrante', 'saliente');--> statement-breakpoint
CREATE TYPE "public"."bot_state" AS ENUM('menu', 'alta_nombre', 'alta_dni', 'turno_practica', 'turno_horario', 'turno_confirmar', 'reprogramar_cual', 'derivado');--> statement-breakpoint
CREATE TABLE "bot_conversations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clinic_id" uuid NOT NULL,
	"phone" varchar(20) NOT NULL,
	"patient_id" uuid,
	"state" "bot_state" DEFAULT 'menu' NOT NULL,
	"context" jsonb,
	"handoff" boolean DEFAULT false NOT NULL,
	"last_inbound_at" timestamp with time zone,
	"last_outbound_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bot_conversations_phone_unique" UNIQUE("clinic_id","phone")
);
--> statement-breakpoint
CREATE TABLE "bot_messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conversation_id" uuid NOT NULL,
	"direction" "bot_direction" NOT NULL,
	"body" text NOT NULL,
	"state" "bot_state",
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "is_system" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "bot_conversations" ADD CONSTRAINT "bot_conversations_clinic_id_clinics_id_fk" FOREIGN KEY ("clinic_id") REFERENCES "public"."clinics"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_conversations" ADD CONSTRAINT "bot_conversations_patient_id_patients_id_fk" FOREIGN KEY ("patient_id") REFERENCES "public"."patients"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bot_messages" ADD CONSTRAINT "bot_messages_conversation_id_bot_conversations_id_fk" FOREIGN KEY ("conversation_id") REFERENCES "public"."bot_conversations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bot_conversations_clinic_idx" ON "bot_conversations" USING btree ("clinic_id","last_inbound_at");--> statement-breakpoint
CREATE INDEX "bot_messages_conversation_idx" ON "bot_messages" USING btree ("conversation_id","created_at");