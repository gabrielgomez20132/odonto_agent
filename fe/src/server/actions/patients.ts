"use server";

import { revalidatePath } from "next/cache";
import {
  clinicalNoteSchema,
  medicalRecordSchema,
  patientSchema,
} from "@odonto/be/contract";
import { ApiError, api } from "@/server/api";

export type ActionResult<T = void> =
  | { ok: true; data: T }
  | {
      ok: false;
      error: string;
      fieldErrors?: Record<string, string[]>;
      /**
       * Codigo que manda la API cuando el problema es reversible y la pantalla
       * puede ofrecer seguir igual (por ejemplo `AppointmentBlocked`).
       */
      code?: string;
    };

/**
 * Los Server Actions quedan como una capa fina sobre la API: validan primero
 * en el servidor de Next para dar feedback rapido y traducen los errores de
 * la API al formato que consume el formulario.
 */
function fromApiError(error: unknown, fallback: string): ActionResult<never> {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
  }
  console.error(fallback, error);
  return { ok: false, error: fallback };
}

export async function createPatient(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = patientSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos del formulario.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.post<{ id: string }>("/patients", parsed.data);
    revalidatePath("/pacientes");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.isConflict) {
      return { ok: false, error: "Ya existe un paciente con ese documento en el consultorio." };
    }
    return fromApiError(error, "No pudimos guardar el paciente. Intenta de nuevo.");
  }
}

export async function updatePatient(id: string, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = patientSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos del formulario.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.patch<{ id: string }>(`/patients/${id}`, parsed.data);
    revalidatePath("/pacientes");
    revalidatePath(`/pacientes/${id}`);
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.isConflict) {
      return { ok: false, error: "Ya existe otro paciente con ese documento." };
    }
    return fromApiError(error, "No pudimos guardar los cambios.");
  }
}

export async function addClinicalNote(raw: unknown): Promise<ActionResult<{ id: string }>> {
  const input = raw as { patientId?: string };
  if (!input?.patientId) return { ok: false, error: "Falta el paciente." };

  const parsed = clinicalNoteSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa la nota.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.post<{ id: string }>(`/patients/${input.patientId}/notes`, parsed.data);
    revalidatePath(`/pacientes/${input.patientId}`);
    return { ok: true, data };
  } catch (error) {
    return fromApiError(error, "No pudimos guardar la nota.");
  }
}

export async function saveMedicalRecord(patientId: string, raw: unknown): Promise<ActionResult> {
  const parsed = medicalRecordSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los antecedentes.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    await api.put<void>(`/patients/${patientId}/medical-record`, parsed.data);
    revalidatePath(`/pacientes/${patientId}`);
    return { ok: true, data: undefined };
  } catch (error) {
    return fromApiError(error, "No pudimos guardar los antecedentes.");
  }
}

/** Baja logica: el paciente deja de aparecer pero la historia clinica se conserva. */
export async function archivePatient(id: string): Promise<ActionResult> {
  try {
    await api.delete<void>(`/patients/${id}`);
    revalidatePath("/pacientes");
    return { ok: true, data: undefined };
  } catch (error) {
    return fromApiError(error, "No pudimos archivar el paciente.");
  }
}
