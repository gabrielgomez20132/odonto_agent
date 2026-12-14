"use server";

import { headers } from "next/headers";
import { consentSignSchema } from "@odonto/be/contract";
import { signPublicConsent } from "@/server/public-consent";

export async function signFromPhone(token: string, raw: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const parsed = consentSignSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Revisá los datos de la firma." };
  }

  // La IP la ve el servidor, no el celular: no se puede falsear desde el formulario.
  const head = await headers();
  const ip = head.get("x-forwarded-for")?.split(",")[0]?.trim() || head.get("x-real-ip") || undefined;

  return signPublicConsent(token, parsed.data, { ip, userAgent: head.get("user-agent") ?? undefined });
}
