"use server";

import { revalidatePath } from "next/cache";
import {
  scheduleBlockSchema,
  workingHoursSchema,
  type ProfessionalScheduleDto,
  type ScheduleBlockDto,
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

function invalid(
  error: { flatten: () => { fieldErrors: unknown } },
  message: string,
): ActionResult<never> {
  return {
    ok: false,
    error: message,
    fieldErrors: error.flatten().fieldErrors as Record<string, string[]>,
  };
}

/** Los horarios cambian lo que la agenda deja agendar. */
function refresh() {
  revalidatePath("/configuracion/horarios");
  revalidatePath("/configuracion");
  revalidatePath("/agenda");
}

export async function setWorkingHours(
  professionalId: string,
  raw: unknown,
): Promise<ActionResult<ProfessionalScheduleDto>> {
  const parsed = workingHoursSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los horarios cargados.");

  try {
    const data = await api.put<ProfessionalScheduleDto>(
      `/professionals/${professionalId}/working-hours`,
      parsed.data,
    );
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar los horarios.");
  }
}

export async function createScheduleBlock(raw: unknown): Promise<ActionResult<ScheduleBlockDto>> {
  const parsed = scheduleBlockSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del bloqueo.");

  try {
    const data = await api.post<ScheduleBlockDto>("/schedule-blocks", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos bloquear la agenda.");
  }
}

export async function updateScheduleBlock(
  id: string,
  raw: unknown,
): Promise<ActionResult<ScheduleBlockDto>> {
  const parsed = scheduleBlockSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del bloqueo.");

  try {
    const data = await api.put<ScheduleBlockDto>(`/schedule-blocks/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el bloqueo.");
  }
}

export async function deleteScheduleBlock(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/schedule-blocks/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos sacar el bloqueo.");
  }
}
