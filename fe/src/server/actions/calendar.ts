"use server";

import { revalidatePath } from "next/cache";
import {
  calendarAccountUpdateSchema,
  calendarConnectSchema,
  type CalendarAccountDto,
  type CalendarSyncResultDto,
} from "@odonto/be/contract";
import { ApiError, api } from "@/server/api";
import type { ActionResult } from "./patients";

function fail(error: unknown, fallback: string): ActionResult<never> {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
  }
  console.error(fallback, error);
  return { ok: false, error: fallback };
}

function invalid(error: { flatten: () => { fieldErrors: unknown } }, message: string): ActionResult<never> {
  return {
    ok: false,
    error: message,
    fieldErrors: error.flatten().fieldErrors as Record<string, string[]>,
  };
}

function refresh() {
  revalidatePath("/configuracion/calendario");
  revalidatePath("/configuracion");
}

/** Conexion en modo simulado: sin tokens, para probar el circuito completo. */
export async function connectCalendar(raw: unknown): Promise<ActionResult<CalendarAccountDto>> {
  const parsed = calendarConnectSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la conexion.");

  try {
    const data = await api.post<CalendarAccountDto>("/calendar/accounts", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos conectar el calendario.");
  }
}

export async function updateCalendarAccount(
  id: string,
  raw: unknown,
): Promise<ActionResult<CalendarAccountDto>> {
  const parsed = calendarAccountUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la conexion.");

  try {
    const data = await api.patch<CalendarAccountDto>(`/calendar/accounts/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la conexion.");
  }
}

export async function disconnectCalendar(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/calendar/accounts/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos desconectar el calendario.");
  }
}

export async function resyncCalendar(id: string): Promise<ActionResult<{ queued: number }>> {
  try {
    const data = await api.post<{ queued: number }>(`/calendar/accounts/${id}/resync`, {});
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos reenviar la agenda.");
  }
}

export async function syncCalendarNow(): Promise<ActionResult<CalendarSyncResultDto>> {
  try {
    const data = await api.post<CalendarSyncResultDto>("/calendar/sync", {});
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos sincronizar.");
  }
}

export async function retryCalendarFailed(): Promise<ActionResult<{ queued: number }>> {
  try {
    const data = await api.post<{ queued: number }>("/calendar/retry", {});
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos reintentar.");
  }
}
