"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import {
  consentRevokeSchema,
  consentSchema,
  consentSignSchema,
  consentTemplateSchema,
  consentTemplateUpdateSchema,
  type ConsentDto,
  type ConsentTemplateDto,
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

function refresh(patientId?: string) {
  if (patientId) revalidatePath(`/pacientes/${patientId}`);
  revalidatePath("/configuracion/consentimientos");
}

/* --- Consentimientos ------------------------------------------------ */

/** Trae el consentimiento completo (con el texto y la firma) para la pantalla. */
export async function fetchConsent(consentId: string): Promise<ActionResult<ConsentDto>> {
  try {
    return { ok: true, data: await api.get<ConsentDto>(`/consents/${consentId}`) };
  } catch (error) {
    return fail(error, "No pudimos abrir el consentimiento.");
  }
}

export async function createConsent(patientId: string, raw: unknown): Promise<ActionResult<ConsentDto>> {
  const parsed = consentSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos del consentimiento.");

  try {
    const data = await api.post<ConsentDto>(`/patients/${patientId}/consents`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos emitir el consentimiento.");
  }
}

/**
 * La firma se manda junto con la IP del navegador que la capturo. La lee el
 * servidor de las cabeceras, no el cliente: asi no se puede falsear desde la
 * pantalla del consultorio.
 */
export async function signConsent(
  patientId: string,
  consentId: string,
  raw: unknown,
): Promise<ActionResult<ConsentDto>> {
  const parsed = consentSignSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la firma.");

  try {
    const head = await headers();
    const forwarded = head.get("x-forwarded-for")?.split(",")[0]?.trim();

    const data = await api.post<ConsentDto>(`/consents/${consentId}/sign`, parsed.data, {
      headers: {
        "x-client-ip": forwarded || head.get("x-real-ip") || undefined,
        "x-client-user-agent": head.get("user-agent") ?? undefined,
      },
    });
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la firma.");
  }
}

export async function revokeConsent(
  patientId: string,
  consentId: string,
  raw: unknown,
): Promise<ActionResult<ConsentDto>> {
  const parsed = consentRevokeSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Contá por que se anula.");

  try {
    const data = await api.post<ConsentDto>(`/consents/${consentId}/revoke`, parsed.data);
    refresh(patientId);
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos anular el consentimiento.");
  }
}

export async function deleteConsent(patientId: string, consentId: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/consents/${consentId}`);
    refresh(patientId);
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar el consentimiento.");
  }
}

/* --- Plantillas ----------------------------------------------------- */

export async function createConsentTemplate(raw: unknown): Promise<ActionResult<ConsentTemplateDto>> {
  const parsed = consentTemplateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la plantilla.");

  try {
    const data = await api.post<ConsentTemplateDto>("/consent-templates", parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos crear la plantilla.");
  }
}

export async function updateConsentTemplate(
  id: string,
  raw: unknown,
): Promise<ActionResult<ConsentTemplateDto>> {
  const parsed = consentTemplateUpdateSchema.safeParse(raw);
  if (!parsed.success) return invalid(parsed.error, "Revisa los datos de la plantilla.");

  try {
    const data = await api.patch<ConsentTemplateDto>(`/consent-templates/${id}`, parsed.data);
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos guardar la plantilla.");
  }
}

export async function deleteConsentTemplate(id: string): Promise<ActionResult<void>> {
  try {
    await api.delete<void>(`/consent-templates/${id}`);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos borrar la plantilla.");
  }
}
