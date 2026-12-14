"use server";

import { revalidatePath } from "next/cache";
import {
  passwordChangeSchema,
  passwordResetSchema,
  userCreateSchema,
  userUpdateSchema,
  type UserDetailDto,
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

function refresh() {
  revalidatePath("/configuracion/usuarios");
  revalidatePath("/configuracion");
}

export async function createUser(raw: unknown): Promise<ActionResult<UserDetailDto>> {
  const parsed = userCreateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del usuario.");

  try {
    const data = await api.post<UserDetailDto>("/users", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos dar de alta al usuario.");
  }
}

export async function updateUser(id: string, raw: unknown): Promise<ActionResult<UserDetailDto>> {
  const parsed = userUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del usuario.");

  try {
    const data = await api.patch<UserDetailDto>(`/users/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar el usuario.");
  }
}

export async function resetUserPassword(id: string, raw: unknown): Promise<ActionResult<void>> {
  const parsed = passwordResetSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa la contrasena.");

  try {
    await api.put<void>(`/users/${id}/password`, parsed.data);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos cambiar la contrasena.");
  }
}

export async function deleteUser(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/users/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el usuario.");
  }
}

/** La propia, con la actual de por medio. No refresca nada: no cambia la pantalla. */
export async function changeMyPassword(raw: unknown): Promise<ActionResult<void>> {
  const parsed = passwordChangeSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa las contrasenas.");

  try {
    await api.put<void>("/me/password", parsed.data);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos cambiar tu contrasena.");
  }
}
