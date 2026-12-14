"use server";

import { revalidatePath } from "next/cache";
import {
  paymentSchema,
  planItemSchema,
  planItemUpdateSchema,
  planSchema,
  planUpdateSchema,
  type PriceSuggestionDto,
} from "@odonto/be/contract";
import { ApiError, api } from "@/server/api";
import { getActiveLocation } from "@/server/clinic";
import type { ActionResult } from "./patients";

function fail(error: unknown, fallback: string): ActionResult<never> {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
  }
  console.error(fallback, error);
  return { ok: false, error: fallback };
}

function refresh(patientId: string) {
  revalidatePath(`/pacientes/${patientId}`);
  revalidatePath(`/odontograma/${patientId}`);
  // Un cobro cambia la caja del dia.
  revalidatePath("/caja");
}

function invalid(error: { flatten: () => { fieldErrors: unknown } }, message: string): ActionResult<never> {
  return {
    ok: false,
    error: message,
    fieldErrors: error.flatten().fieldErrors as Record<string, string[]>,
  };
}

/* --- Planes -------------------------------------------------------- */

export async function createPlan(patientId: string, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = planSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del plan.");

  try {
    const data = await api.post<{ id: string }>(`/patients/${patientId}/treatment-plans`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear el plan.");
  }
}

export async function updatePlan(
  patientId: string,
  planId: string,
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = planUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del plan.");

  try {
    const data = await api.patch<{ id: string }>(`/treatment-plans/${planId}`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el plan.");
  }
}

export async function deletePlan(patientId: string, planId: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/treatment-plans/${planId}`);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el plan.");
  }
}

/* --- Practicas del plan -------------------------------------------- */

export async function addPlanItem(
  patientId: string,
  planId: string,
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = planItemSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la practica.");

  try {
    const data = await api.post<{ id: string }>(`/treatment-plans/${planId}/items`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos agregar la practica.");
  }
}

export async function updatePlanItem(
  patientId: string,
  itemId: string,
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  const parsed = planItemUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la practica.");

  try {
    const data = await api.patch<{ id: string }>(`/treatment-items/${itemId}`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la practica.");
  }
}

export async function deletePlanItem(patientId: string, itemId: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/treatment-items/${itemId}`);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar la practica.");
  }
}

/** Precio sugerido segun la cobertura del paciente. */
export async function suggestPrice(
  patientId: string,
  practiceId: string,
  insurancePlanId?: string,
): Promise<PriceSuggestionDto | null> {
  try {
    return await api.get<PriceSuggestionDto>(`/patients/${patientId}/price`, {
      query: { practiceId, insurancePlanId },
    });
  } catch {
    return null;
  }
}

/* --- Cobros -------------------------------------------------------- */

export async function addPayment(patientId: string, raw: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = paymentSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del cobro.");

  try {
    // El cobro entra en la caja de la sede donde se esta trabajando. Si no se
    // guarda acá, despues no hay forma de saber en que mostrador se cobro.
    const location = parsed.data.locationId ?? (await getActiveLocation())?.id ?? null;
    const data = await api.post<{ id: string }>(`/patients/${patientId}/payments`, {
      ...parsed.data,
      locationId: location,
    });
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos registrar el cobro.");
  }
}

export async function deletePayment(patientId: string, paymentId: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/payments/${paymentId}`);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el cobro.");
  }
}
