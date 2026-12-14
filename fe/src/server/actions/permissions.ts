"use server";

import { revalidatePath } from "next/cache";
import { permissionsUpdateSchema, type PermissionsDto } from "@odonto/be/contract";
import { ApiError, api } from "@/server/api";
import type { ActionResult } from "./patients";

export async function savePermissions(raw: unknown): Promise<ActionResult<PermissionsDto>> {
  const parsed = permissionsUpdateSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Revisá los permisos: hay un valor que no corresponde." };

  try {
    const data = await api.put<PermissionsDto>("/permissions", parsed.data);
    // El menu y los accesos de todas las pantallas dependen de esto.
    revalidatePath("/", "layout");
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError) return { ok: false, error: error.message };
    console.error("savePermissions", error);
    return { ok: false, error: "No pudimos guardar los permisos." };
  }
}
