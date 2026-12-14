"use server";

import { revalidatePath } from "next/cache";
import {
  insurancePlanSchema,
  insurancePlanUpdateSchema,
  insurerSchema,
  insurerUpdateSchema,
  planPriceBulkSchema,
  planPriceSchema,
  practiceImportSchema,
  practiceSchema,
  practiceUpdateSchema,
  type InsurancePlanDetailDto,
  type InsurerDetailDto,
  type PlanPricesDto,
  type PracticeDetailDto,
  type PracticeImportResultDto,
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
 * El nomenclador alimenta la agenda, el presupuesto y el panel: cuando cambia
 * hay que refrescar todo lo que lo muestra, no solo la pantalla actual.
 */
function refresh() {
  revalidatePath("/configuracion");
  revalidatePath("/configuracion/nomenclador");
  revalidatePath("/configuracion/coberturas");
  revalidatePath("/agenda");
  revalidatePath("/panel");
}

/* --- Practicas ------------------------------------------------------ */

export async function createPractice(raw: unknown): Promise<ActionResult<PracticeDetailDto>> {
  const parsed = practiceSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la practica.");

  try {
    const data = await api.post<PracticeDetailDto>("/practices", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear la practica.");
  }
}

export async function updatePractice(
  id: string,
  raw: unknown,
): Promise<ActionResult<PracticeDetailDto>> {
  const parsed = practiceUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la practica.");

  try {
    const data = await api.patch<PracticeDetailDto>(`/practices/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la practica.");
  }
}

export async function deletePractice(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/practices/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar la practica.");
  }
}

/** Con `dryRun` no escribe nada: es la vista previa antes de confirmar. */
export async function importPractices(raw: unknown): Promise<ActionResult<PracticeImportResultDto>> {
  const parsed = practiceImportSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa lo que pegaste.");

  try {
    const data = await api.post<PracticeImportResultDto>("/practices/import", parsed.data);
    if (!parsed.data.dryRun) refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos importar el nomenclador.");
  }
}

/* --- Obras sociales y planes ---------------------------------------- */

export async function createInsurer(raw: unknown): Promise<ActionResult<InsurerDetailDto>> {
  const parsed = insurerSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la obra social.");

  try {
    const data = await api.post<InsurerDetailDto>("/insurers", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear la obra social.");
  }
}

export async function updateInsurer(id: string, raw: unknown): Promise<ActionResult<InsurerDetailDto>> {
  const parsed = insurerUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la obra social.");

  try {
    const data = await api.patch<InsurerDetailDto>(`/insurers/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la obra social.");
  }
}

export async function deleteInsurer(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/insurers/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar la obra social.");
  }
}

export async function createPlan(
  insurerId: string,
  raw: unknown,
): Promise<ActionResult<InsurancePlanDetailDto>> {
  const parsed = insurancePlanSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del plan.");

  try {
    const data = await api.post<InsurancePlanDetailDto>(`/insurers/${insurerId}/plans`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear el plan.");
  }
}

export async function updatePlan(
  planId: string,
  raw: unknown,
): Promise<ActionResult<InsurancePlanDetailDto>> {
  const parsed = insurancePlanUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del plan.");

  try {
    const data = await api.patch<InsurancePlanDetailDto>(`/insurance-plans/${planId}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el plan.");
  }
}

export async function deletePlan(planId: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/insurance-plans/${planId}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el plan.");
  }
}

/* --- Arancel pactado -------------------------------------------------- */

export async function fetchPlanPrices(planId: string): Promise<ActionResult<PlanPricesDto>> {
  try {
    return { ok: true, data: await api.get<PlanPricesDto>(`/insurance-plans/${planId}/prices`) };
  } catch (error) {
    return fail(error, "No pudimos abrir el arancel del plan.");
  }
}

export async function setPlanPrice(planId: string, raw: unknown): Promise<ActionResult<PlanPricesDto>> {
  const parsed = planPriceSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los importes.");

  try {
    const data = await api.put<PlanPricesDto>(`/insurance-plans/${planId}/prices`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el precio.");
  }
}

export async function clearPlanPrice(
  planId: string,
  practiceId: string,
): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/insurance-plans/${planId}/prices/${practiceId}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos sacar el precio pactado.");
  }
}

export async function bulkPlanPrices(planId: string, raw: unknown): Promise<ActionResult<PlanPricesDto>> {
  const parsed = planPriceBulkSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa el porcentaje.");

  try {
    const data = await api.post<PlanPricesDto>(`/insurance-plans/${planId}/prices/bulk`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos cargar el arancel.");
  }
}
