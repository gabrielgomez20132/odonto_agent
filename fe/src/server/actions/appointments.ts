"use server";

import { revalidatePath } from "next/cache";
import { appointmentSchema, type AppointmentStatus, type PatientSearchItemDto } from "@odonto/be/contract";
import { ApiError, api } from "@/server/api";
import { quickSearchPatients } from "@/server/patients";
import type { ActionResult } from "./patients";

export async function saveAppointment(
  raw: unknown,
  options?: { force?: boolean },
): Promise<ActionResult<{ id: string }>> {
  const parsed = appointmentSchema.safeParse({ ...(raw as object), force: options?.force ?? false });
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos del turno.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  const values = parsed.data;

  try {
    const data = values.id
      ? await api.patch<{ id: string }>(`/appointments/${values.id}`, values)
      : await api.post<{ id: string }>("/appointments", values);

    revalidatePath("/agenda");
    return { ok: true, data };
  } catch (error) {
    // Un 409 es "se puede, pero ojo": se pisa con otro turno, cae fuera del
    // horario del profesional o hay un bloqueo. El dialogo ofrece seguir igual.
    if (error instanceof ApiError && error.isConflict) {
      const code = (error.body as { error?: string } | undefined)?.error;
      return { ok: false, error: error.message, code };
    }
    if (error instanceof ApiError) {
      return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
    }
    console.error("saveAppointment", error);
    return { ok: false, error: "No pudimos guardar el turno." };
  }
}

export async function changeAppointmentStatus(
  id: string,
  status: AppointmentStatus,
  reason?: string,
): Promise<ActionResult> {
  try {
    await api.patch<void>(`/appointments/${id}/status`, { status, reason });
    revalidatePath("/agenda");
    return { ok: true, data: undefined };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: "No pudimos cambiar el estado del turno." };
  }
}

export async function deleteAppointment(id: string): Promise<ActionResult> {
  try {
    await api.delete<void>(`/appointments/${id}`);
    revalidatePath("/agenda");
    return { ok: true, data: undefined };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    return { ok: false, error: "No pudimos eliminar el turno." };
  }
}

/** Buscador de pacientes para el formulario de turno. */
export async function searchPatientsForAppointment(term: string): Promise<PatientSearchItemDto[]> {
  return quickSearchPatients(term, 10);
}
