import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { appointments } from "./appointments";
import { patients } from "./patients";
import { reminderChannelEnum, reminderReplyEnum, reminderStatusEnum } from "./enums";

/**
 * Plantilla de recordatorio. offsetMinutes define cuanto antes del turno se
 * envia (ej. 2880 = dos dias antes, 180 = tres horas antes).
 * El cuerpo admite variables: {{paciente}}, {{fecha}}, {{hora}},
 * {{profesional}}, {{sede}}, {{direccion}}, {{clinica}}.
 */
export const reminderTemplates = pgTable(
  "reminder_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    name: varchar({ length: 120 }).notNull(),
    channel: reminderChannelEnum().notNull().default("whatsapp"),
    subject: varchar({ length: 160 }),
    body: text().notNull(),
    offsetMinutes: integer().notNull().default(1440),
    /** Permite que el paciente confirme o cancele respondiendo el mensaje. */
    allowsReply: boolean().notNull().default(true),
    /**
     * Nombre de la plantilla aprobada en WhatsApp. Meta no deja mandar texto
     * libre a alguien que no escribio en las ultimas 24 horas, asi que un
     * recordatorio de turno sale como plantilla o no sale.
     */
    providerTemplate: varchar({ length: 120 }),
    providerLanguage: varchar({ length: 10 }).notNull().default("es_AR"),
    /** Orden de las variables que espera la plantilla del proveedor. */
    providerVariables: jsonb().$type<string[]>(),
    isActive: boolean().notNull().default(true),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("reminder_templates_clinic_idx").on(t.clinicId, t.isActive)],
);

/**
 * Recordatorio concreto encolado para un turno. El worker toma los que estan
 * "pendiente" con scheduledFor <= ahora y los envia.
 */
export const reminders = pgTable(
  "reminders",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    appointmentId: uuid()
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    patientId: uuid()
      .notNull()
      .references(() => patients.id, { onDelete: "cascade" }),
    templateId: uuid().references(() => reminderTemplates.id, { onDelete: "set null" }),
    channel: reminderChannelEnum().notNull().default("whatsapp"),
    /** Telefono o email al que se envio, congelado al momento de encolar. */
    destination: varchar({ length: 160 }).notNull(),
    body: text().notNull(),
    /**
     * Valores de las variables, en el orden que espera la plantilla del
     * proveedor. Se congelan al encolar, igual que el cuerpo.
     */
    templateParams: jsonb().$type<string[]>(),
    status: reminderStatusEnum().notNull().default("pendiente"),
    scheduledFor: timestamp({ withTimezone: true }).notNull(),
    sentAt: timestamp({ withTimezone: true }),
    deliveredAt: timestamp({ withTimezone: true }),
    readAt: timestamp({ withTimezone: true }),
    /** Respuesta del paciente, si contesto el mensaje. */
    reply: reminderReplyEnum(),
    repliedAt: timestamp({ withTimezone: true }),
    providerMessageId: varchar({ length: 160 }),
    attempts: integer().notNull().default(0),
    /** Reintento con espera creciente; null significa "en cuanto toque". */
    nextAttemptAt: timestamp({ withTimezone: true }),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("reminders_queue_idx").on(t.status, t.scheduledFor),
    index("reminders_appointment_idx").on(t.appointmentId),
    /** Para encontrar el recordatorio cuando el proveedor avisa el estado. */
    index("reminders_provider_msg_idx").on(t.providerMessageId),
  ],
);

export type ReminderTemplate = typeof reminderTemplates.$inferSelect;
export type Reminder = typeof reminders.$inferSelect;
