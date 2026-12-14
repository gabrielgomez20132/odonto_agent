"use server";

import { revalidatePath } from "next/cache";
import { fileUpdateSchema, type PatientFileDto } from "@odonto/be/contract";
import { ApiError, api, apiUpload } from "@/server/api";
import type { ActionResult } from "./patients";

function fail(error: unknown, fallback: string): ActionResult<never> {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
  }
  console.error(fallback, error);
  return { ok: false, error: fallback };
}

function refresh(patientId?: string) {
  revalidatePath("/imagenes");
  if (patientId) revalidatePath(`/pacientes/${patientId}`);
}

/**
 * Sube un estudio. El `FormData` llega armado desde el navegador con el
 * archivo, su miniatura y los metadatos, y se reenvia a la API sin tocarlo.
 */
export async function uploadPatientFile(
  patientId: string,
  form: FormData,
): Promise<ActionResult<PatientFileDto>> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false, error: "Elegí un archivo para subir." };
  }

  try {
    const data = await apiUpload<PatientFileDto>(`/patients/${patientId}/files`, form);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos subir el estudio.");
  }
}

export async function updatePatientFile(
  id: string,
  raw: unknown,
): Promise<ActionResult<PatientFileDto>> {
  const parsed = fileUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos del estudio.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.patch<PatientFileDto>(`/patient-files/${id}`, parsed.data);
    refresh(data.patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar los cambios.");
  }
}

export async function deletePatientFile(id: string, patientId?: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/patient-files/${id}`);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el estudio.");
  }
}
