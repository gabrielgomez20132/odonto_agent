"use server";

import { revalidatePath } from "next/cache";
import {
  chairSchema,
  chairUpdateSchema,
  clinicUpdateSchema,
  locationSchema,
  locationUpdateSchema,
  professionalSchema,
  professionalUpdateSchema,
  type ChairDetailDto,
  type LocationDetailDto,
  type OrgSettingsDto,
  type ProfessionalDetailDto,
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

/**
 * Sedes, sillones y profesionales aparecen en casi toda la app: al cambiarlos
 * hay que refrescar la agenda y el panel, no solo Configuracion.
 */
function refresh() {
  revalidatePath("/configuracion");
  revalidatePath("/agenda");
  revalidatePath("/panel");
  revalidatePath("/configuracion/calendario");
}

/* --- Consultorio ------------------------------------------------------ */

export async function updateClinic(raw: unknown): Promise<ActionResult<OrgSettingsDto["clinic"]>> {
  const parsed = clinicUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del consultorio.");

  try {
    const data = await api.put<OrgSettingsDto["clinic"]>("/org/clinic", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar los datos del consultorio.");
  }
}

/* --- Sedes ------------------------------------------------------------- */

export async function createLocation(raw: unknown): Promise<ActionResult<LocationDetailDto>> {
  const parsed = locationSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la sede.");

  try {
    const data = await api.post<LocationDetailDto>("/locations", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear la sede.");
  }
}

export async function updateLocation(id: string, raw: unknown): Promise<ActionResult<LocationDetailDto>> {
  const parsed = locationUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la sede.");

  try {
    const data = await api.patch<LocationDetailDto>(`/locations/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la sede.");
  }
}

export async function deleteLocation(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/locations/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar la sede.");
  }
}

/* --- Sillones ---------------------------------------------------------- */

export async function createChair(locationId: string, raw: unknown): Promise<ActionResult<ChairDetailDto>> {
  const parsed = chairSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del sillon.");

  try {
    const data = await api.post<ChairDetailDto>(`/locations/${locationId}/chairs`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear el sillon.");
  }
}

export async function updateChair(id: string, raw: unknown): Promise<ActionResult<ChairDetailDto>> {
  const parsed = chairUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del sillon.");

  try {
    const data = await api.patch<ChairDetailDto>(`/chairs/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el sillon.");
  }
}

export async function deleteChair(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/chairs/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el sillon.");
  }
}

/* --- Profesionales ------------------------------------------------------ */

export async function createProfessional(raw: unknown): Promise<ActionResult<ProfessionalDetailDto>> {
  const parsed = professionalSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del profesional.");

  try {
    const data = await api.post<ProfessionalDetailDto>("/professionals", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos dar de alta al profesional.");
  }
}

export async function updateProfessional(
  id: string,
  raw: unknown,
): Promise<ActionResult<ProfessionalDetailDto>> {
  const parsed = professionalUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del profesional.");

  try {
    const data = await api.patch<ProfessionalDetailDto>(`/professionals/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el profesional.");
  }
}

export async function deleteProfessional(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/professionals/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el profesional.");
  }
}
