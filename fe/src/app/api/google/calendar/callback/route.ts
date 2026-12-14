import { NextResponse } from "next/server";
import { jwtVerify } from "jose";
import { env } from "@/lib/env";
import { ApiError, api } from "@/server/api";
import { requireUser } from "@/server/session";

/**
 * Vuelta de Google. Cambia el `code` por los tokens y se los pasa a la API,
 * que los guarda cifrados. Los tokens no tocan el navegador en ningun momento.
 */
export async function GET(request: Request) {
  const user = await requireUser();
  const config = env();
  const url = new URL(request.url);
  const back = (reason: string) =>
    NextResponse.redirect(new URL(`/configuracion/calendario?error=${reason}`, config.AUTH_URL ?? url.origin));

  if (url.searchParams.get("error")) return back("permiso-denegado");

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return back("respuesta-incompleta");

  let payload: { professionalId?: string; includePatientName?: boolean; userId?: string };
  try {
    const verified = await jwtVerify(state, new TextEncoder().encode(config.AUTH_SECRET));
    payload = verified.payload as typeof payload;
  } catch {
    return back("estado-invalido");
  }

  // El que vuelve tiene que ser el mismo que arranco la conexion.
  if (!payload.professionalId || payload.userId !== user.id) return back("estado-invalido");

  if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) return back("sin-credenciales");

  const redirectUri = new URL("/api/google/calendar/callback", config.AUTH_URL ?? url.origin).toString();

  const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.GOOGLE_CLIENT_ID,
      client_secret: config.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  }).catch(() => null);

  const tokens = (await tokenResponse?.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
    id_token?: string;
  } | null;

  if (!tokenResponse?.ok || !tokens?.refresh_token) return back("sin-refresh-token");

  try {
    await api.post("/calendar/accounts", {
      professionalId: payload.professionalId,
      provider: "google",
      calendarId: "primary",
      accountEmail: emailFromIdToken(tokens.id_token) ?? undefined,
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresIn: tokens.expires_in,
      scope: tokens.scope,
      includePatientName: payload.includePatientName === true,
    });
  } catch (error) {
    console.error("No pudimos guardar la conexion de calendario", error);
    return back(error instanceof ApiError && error.status === 400 ? "sin-cifrado" : "no-guardado");
  }

  return NextResponse.redirect(
    new URL("/configuracion/calendario?conectado=1", config.AUTH_URL ?? url.origin),
  );
}

/** El id_token es un JWT de Google; solo se lee el email, sin verificarlo. */
function emailFromIdToken(idToken: string | undefined): string | null {
  if (!idToken) return null;
  try {
    const [, body] = idToken.split(".");
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as {
      email?: string;
    };
    return payload.email ?? null;
  } catch {
    return null;
  }
}
