import "server-only";
import type { ApiErrorBody, PublicConsentDto } from "@odonto/be/contract";
import { env } from "@/lib/env";

/**
 * Llamadas sin sesion para la firma desde el celular del paciente. La
 * autorizacion es el token del enlace del QR: lo valida la API.
 */
function url(path: string): string {
  return `${env().API_URL.replace(/\/$/, "")}${path}`;
}

export async function getPublicConsent(token: string): Promise<PublicConsentDto | null> {
  try {
    const response = await fetch(url(`/public/consents/${encodeURIComponent(token)}`), { cache: "no-store" });
    if (!response.ok) return null;
    return (await response.json()) as PublicConsentDto;
  } catch {
    return null;
  }
}

export async function signPublicConsent(
  token: string,
  body: unknown,
  client: { ip?: string; userAgent?: string },
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const response = await fetch(url(`/public/consents/${encodeURIComponent(token)}/sign`), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(client.ip ? { "x-client-ip": client.ip } : {}),
        ...(client.userAgent ? { "x-client-user-agent": client.userAgent } : {}),
      },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    if (response.ok) return { ok: true };

    const payload = (await response.json().catch(() => null)) as Partial<ApiErrorBody> | null;
    return { ok: false, error: payload?.message ?? "No pudimos guardar la firma." };
  } catch {
    return { ok: false, error: "No pudimos conectar con el consultorio. Probá de nuevo en un momento." };
  }
}
