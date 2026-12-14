"use server";

import { revalidatePath } from "next/cache";
import {
  findingSchema,
  findingUpdateSchema,
  perioExamSchema,
  toothStateSchema,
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

function refresh(patientId: string) {
  revalidatePath(`/odontograma/${patientId}`);
  revalidatePath(`/pacientes/${patientId}`);
}

/** Estado general de la pieza: ausente, corona, implante, movilidad. */
export async function saveToothState(
  patientId: string,
  toothNumber: number,
  raw: unknown,
): Promise<ActionResult<void>> {
  const parsed = toothStateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos de la pieza.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    await api.put<void>(`/patients/${patientId}/odontogram/teeth/${toothNumber}`, parsed.data);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos guardar el estado de la pieza.");
  }
}

export async function addFinding(patientId: string, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = findingSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos del hallazgo.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.post<{ id: string }>(`/patients/${patientId}/odontogram/findings`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el hallazgo.");
  }
}

export async function updateFinding(
  patientId: string,
  findingId: string,
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = findingUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos del hallazgo.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.patch<{ id: string }>(`/odontogram/findings/${findingId}`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar los cambios.");
  }
}

export async function deleteFinding(patientId: string, findingId: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/odontogram/findings/${findingId}`);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el hallazgo.");
  }
}

/** Guarda el relevamiento periodontal completo (crea o reemplaza). */
export async function savePerioExam(
  patientId: string,
  raw: unknown,
  examId?: string,
): Promise<ActionResult<{ id: string }>> {
  const parsed = perioExamSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa las mediciones.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = examId
      ? await api.put<{ id: string }>(`/patients/${patientId}/periodontal/${examId}`, parsed.data)
      : await api.post<{ id: string }>(`/patients/${patientId}/periodontal`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el periodontograma.");
  }
}

export async function deletePerioExam(patientId: string, examId: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/periodontal/${examId}`);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el periodontograma.");
  }
}
