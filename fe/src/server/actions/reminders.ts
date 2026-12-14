"use server";

import { revalidatePath } from "next/cache";
import {
  reminderTemplateSchema,
  reminderTemplateUpdateSchema,
  reminderTestSchema,
  type ReminderSendResultDto,
  type ReminderTemplateDto,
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
  revalidatePath("/recordatorios");
  revalidatePath("/agenda");
}

/* --- Plantillas ------------------------------------------------------ */

export async function createReminderTemplate(raw: unknown): Promise<ActionResult<ReminderTemplateDto>> {
  const parsed = reminderTemplateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la plantilla.");

  try {
    const data = await api.post<ReminderTemplateDto>("/reminders/templates", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear la plantilla.");
  }
}

export async function updateReminderTemplate(
  id: string,
  raw: unknown,
): Promise<ActionResult<ReminderTemplateDto>> {
  const parsed = reminderTemplateUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la plantilla.");

  try {
    const data = await api.patch<ReminderTemplateDto>(`/reminders/templates/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la plantilla.");
  }
}

export async function deleteReminderTemplate(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/reminders/templates/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar la plantilla.");
  }
}

/* --- Cola -------------------------------------------------------------- */

export async function sendRemindersNow(): Promise<ActionResult<ReminderSendResultDto>> {
  try {
    const data = await api.post<ReminderSendResultDto>("/reminders/send", {});
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos enviar los recordatorios.");
  }
}

export async function cancelReminder(id: string): Promise<ActionResult<void>> {
  try {
    await api.post<void>(`/reminders/${id}/cancel`, {});
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos dar de baja el recordatorio.");
  }
}

export async function retryReminder(id?: string): Promise<ActionResult<{ queued: number }>> {
  try {
    const data = await api.post<{ queued: number }>(
      id ? `/reminders/${id}/retry` : "/reminders/retry",
      {},
    );
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos reencolar.");
  }
}

export async function sendTestReminder(raw: unknown): Promise<ActionResult<{ providerMessageId: string }>> {
  const parsed = reminderTestSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa el numero y el mensaje.");

  try {
    const data = await api.post<{ providerMessageId: string }>("/reminders/test", parsed.data);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos mandar el mensaje de prueba.");
  }
}
