import { z } from "zod";
import { uuid } from "./common";

/* ------------------------------------------------------------------ */
/* Vocabulario                                                         */
/* ------------------------------------------------------------------ */

export const calendarProviders = ["google", "simulado"] as const;
export type CalendarProvider = (typeof calendarProviders)[number];

export const CALENDAR_PROVIDER_LABEL: Record<CalendarProvider, string> = {
  google: "Google Calendar",
  simulado: "Modo simulado",
};

export const calendarSyncStatuses = ["pendiente", "sincronizado", "fallido", "cancelado"] as const;
export type CalendarSyncStatus = (typeof calendarSyncStatuses)[number];

export const CALENDAR_SYNC_STATUS_LABEL: Record<CalendarSyncStatus, string> = {
  pendiente: "En cola",
  sincronizado: "Sincronizado",
  fallido: "Fallido",
  cancelado: "Cancelado",
};

export const calendarActions = ["crear", "actualizar", "borrar"] as const;
export type CalendarAction = (typeof calendarActions)[number];

export const CALENDAR_ACTION_LABEL: Record<CalendarAction, string> = {
  crear: "Crear evento",
  actualizar: "Actualizar evento",
  borrar: "Borrar evento",
};

/* ------------------------------------------------------------------ */
/* Entradas                                                            */
/* ------------------------------------------------------------------ */

/**
 * Conexion de un calendario. Los tokens los consigue fe/ en el ida y vuelta
 * de OAuth y los manda una sola vez; despues no vuelven a salir de la API.
 */
export const calendarConnectSchema = z.object({
  professionalId: uuid,
  provider: z.enum(calendarProviders).default("google"),
  calendarId: z.string().trim().min(1).max(200).default("primary"),
  accountEmail: z.string().trim().max(200).optional(),
  accessToken: z.string().trim().max(4000).optional(),
  refreshToken: z.string().trim().max(4000).optional(),
  /** Segundos de vida del access token, tal cual los devuelve Google. */
  expiresIn: z.coerce.number().int().min(0).max(86_400).optional(),
  scope: z.string().trim().max(1000).optional(),
  includePatientName: z.boolean().default(false),
});

export type CalendarConnectValues = z.output<typeof calendarConnectSchema>;

export const calendarAccountUpdateSchema = z.object({
  calendarId: z.string().trim().min(1).max(200).optional(),
  includePatientName: z.boolean().optional(),
  syncEnabled: z.boolean().optional(),
});

export type CalendarAccountUpdateValues = z.output<typeof calendarAccountUpdateSchema>;

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

export type CalendarAccountDto = {
  id: string;
  professionalId: string;
  professionalName: string;
  provider: CalendarProvider;
  calendarId: string;
  accountEmail: string | null;
  includePatientName: boolean;
  syncEnabled: boolean;
  /** Si la cuenta puede escribir afuera (tiene refresh token, o es simulada). */
  isReady: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
  pending: number;
  failed: number;
  synced: number;
  createdAt: string;
};

export type CalendarEventDto = {
  id: string;
  accountId: string;
  professionalName: string;
  appointmentId: string | null;
  patientName: string | null;
  startsAt: string | null;
  action: CalendarAction;
  status: CalendarSyncStatus;
  attempts: number;
  externalId: string | null;
  lastError: string | null;
  syncedAt: string | null;
  nextAttemptAt: string | null;
};

export type CalendarSyncResultDto = {
  processed: number;
  ok: number;
  failed: number;
  /** Driver con el que corrio: el real o el simulador de desarrollo. */
  driver: CalendarProvider;
};

export type CalendarStatusDto = {
  /** Driver configurado en el servidor. */
  driver: CalendarProvider;
  /** Si el servidor tiene credenciales de Google cargadas. */
  googleConfigured: boolean;
  /** Si hay clave para cifrar los tokens. */
  canStoreTokens: boolean;
  accounts: CalendarAccountDto[];
};
