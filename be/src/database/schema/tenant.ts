import { boolean, jsonb, pgTable, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";
import { planEnum } from "./enums";

/**
 * Clinica / consultorio. Es el tenant raiz: todo dato clinico cuelga de aca.
 */
export const clinics = pgTable("clinics", {
  id: uuid().primaryKey().defaultRandom(),
  name: varchar({ length: 160 }).notNull(),
  slug: varchar({ length: 80 }).notNull().unique(),
  taxId: varchar({ length: 20 }),
  email: varchar({ length: 160 }),
  phone: varchar({ length: 40 }),
  logoUrl: text(),
  timezone: varchar({ length: 64 }).notNull().default("America/Argentina/Buenos_Aires"),
  locale: varchar({ length: 10 }).notNull().default("es-AR"),
  currency: varchar({ length: 3 }).notNull().default("ARS"),
  plan: planEnum().notNull().default("basico"),
  /** Preferencias libres: horarios por defecto, textos, flags de modulos. */
  settings: jsonb().$type<ClinicSettings>().notNull().default({}),
  isActive: boolean().notNull().default(true),
  createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
});

export type ClinicSettings = {
  /** Duracion por defecto de un turno, en minutos. */
  defaultSlotMinutes?: number;
  /** Hora de apertura y cierre que usa la grilla de la agenda. */
  agendaStartHour?: number;
  agendaEndHour?: number;
  /** Recordatorios automaticos activados. */
  remindersEnabled?: boolean;
  /** Minutos antes del turno para cada recordatorio (ej: [2880, 180]). */
  reminderOffsets?: number[];
  /** Permisos por rol que cambio el dueño. Lo que falta toma el valor de fabrica. */
  permissions?: Partial<Record<string, Partial<Record<string, "ninguno" | "ver" | "editar">>>>;
};

export type Clinic = typeof clinics.$inferSelect;
export type NewClinic = typeof clinics.$inferInsert;
