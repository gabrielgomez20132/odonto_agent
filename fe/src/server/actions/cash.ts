"use server";

import { revalidatePath } from "next/cache";
import { cashClosureSchema, type CashClosureDto } from "@odonto/be/contract";
import { ApiError, api } from "@/server/api";
import type { ActionResult } from "./patients";

function fail(error: unknown, fallback: string): ActionResult<never> {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
  }
  console.error(fallback, error);
  return { ok: false, error: fallback };
}

export async function closeCash(raw: unknown): Promise<ActionResult<CashClosureDto>> {
  const parsed = cashClosureSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa los datos del cierre.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.post<CashClosureDto>("/cash/closures", parsed.data);
    revalidatePath("/caja");
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos cerrar la caja.");
  }
}

export async function reopenCash(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/cash/closures/${id}`);
    revalidatePath("/caja");
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos reabrir la caja.");
  }
}
