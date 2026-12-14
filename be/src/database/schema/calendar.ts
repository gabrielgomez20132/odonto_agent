import {
  boolean,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { professionals } from "./org";
import { appointments } from "./appointments";
import { calendarActionEnum, calendarProviderEnum, calendarSyncStatusEnum } from "./enums";

/**
 * Calendario externo conectado por un profesional. La sincronizacion es en un
 * solo sentido: de la agenda del consultorio al calendario personal. Nada de
 * lo que el profesional escriba en Google vuelve al sistema.
 *
 * Los tokens se guardan cifrados con AES-256-GCM (ver common/crypto.ts): con
 * el refresh token en claro, cualquiera con acceso a la base podria leer y
 * escribir el calendario del profesional.
 */
export const calendarAccounts = pgTable(
  "calendar_accounts",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    professionalId: uuid()
      .notNull()
      .references(() => professionals.id, { onDelete: "cascade" }),
    provider: calendarProviderEnum().notNull().default("google"),
    /** Calendario destino dentro de la cuenta; "primary" es el principal. */
    calendarId: varchar({ length: 200 }).notNull().default("primary"),
    accountEmail: varchar({ length: 200 }),
    /** Cifrados. Nunca salen por la API. */
    accessToken: text(),
    refreshToken: text(),
    tokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    /**
     * Si el nombre del paciente viaja al calendario externo. Apagado por
     * defecto: un turno odontologico con nombre y apellido es un dato de
     * salud, y una vez que sale del sistema deja de estar bajo su control.
     */
    includePatientName: boolean().notNull().default(false),
    syncEnabled: boolean().notNull().default(true),
    lastSyncAt: timestamp({ withTimezone: true }),
    lastError: text(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("calendar_accounts_unique").on(t.clinicId, t.professionalId, t.provider)],
);

/**
 * Estado de sincronizacion de un turno. Una fila por turno: guarda el id del
 * evento creado afuera y que queda pendiente de hacer (crear, actualizar o
 * borrar). El worker la toma, la ejecuta y la marca sincronizada.
 */
export const calendarEvents = pgTable(
  "calendar_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    accountId: uuid()
      .notNull()
      .references(() => calendarAccounts.id, { onDelete: "cascade" }),
    /**
     * El turno puede desaparecer antes de que se borre el evento externo, asi
     * que la referencia se anula y la fila sigue viva con lo que necesita para
     * limpiar afuera.
     */
    appointmentId: uuid().references(() => appointments.id, { onDelete: "set null" }),
    /** Id del evento en el calendario externo, una vez creado. */
    externalId: varchar({ length: 200 }),
    action: calendarActionEnum().notNull().default("crear"),
    status: calendarSyncStatusEnum().notNull().default("pendiente"),
    attempts: integer().notNull().default(0),
    /** Reintento con espera creciente; null significa "ahora". */
    nextAttemptAt: timestamp({ withTimezone: true }),
    lastError: text(),
    syncedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("calendar_events_appointment_unique").on(t.accountId, t.appointmentId),
    index("calendar_events_queue_idx").on(t.status, t.nextAttemptAt),
    index("calendar_events_clinic_idx").on(t.clinicId, t.status),
  ],
);

export type CalendarAccount = typeof calendarAccounts.$inferSelect;
export type CalendarEvent = typeof calendarEvents.$inferSelect;
