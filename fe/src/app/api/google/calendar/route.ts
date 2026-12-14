import { NextResponse } from "next/server";
import { SignJWT } from "jose";
import { env } from "@/lib/env";
import { requireUser } from "@/server/session";

const SCOPE = "https://www.googleapis.com/auth/calendar.events";

/**
 * Arranca el consentimiento de Google.
 *
 * El `state` es un JWT corto firmado con AUTH_SECRET que lleva quien pidio la
 * conexion: asi la vuelta no puede ser inducida desde otro lado ni conectar el
 * calendario de un profesional que no sea el que se eligio.
 */
export async function GET(request: Request) {
  const user = await requireUser();
  const config = env();

  if (!config.GOOGLE_CLIENT_ID) {
    return NextResponse.redirect(new URL("/configuracion/calendario?error=sin-credenciales", request.url));
  }

  const url = new URL(request.url);
  const professionalId = url.searchParams.get("profesional") ?? user.professionalId;
  if (!professionalId) {
    return NextResponse.redirect(new URL("/configuracion/calendario?error=sin-profesional", request.url));
  }

  const state = await new SignJWT({
    professionalId,
    includePatientName: url.searchParams.get("nombre") === "1",
    userId: user.id,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(new TextEncoder().encode(config.AUTH_SECRET));

  const redirectUri = new URL("/api/google/calendar/callback", config.AUTH_URL ?? url.origin).toString();

  const consent = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  consent.searchParams.set("client_id", config.GOOGLE_CLIENT_ID);
  consent.searchParams.set("redirect_uri", redirectUri);
  consent.searchParams.set("response_type", "code");
  consent.searchParams.set("scope", SCOPE);
  // Sin esto Google no manda refresh token y la conexion se cae al rato.
  consent.searchParams.set("access_type", "offline");
  consent.searchParams.set("prompt", "consent");
  consent.searchParams.set("include_granted_scopes", "true");
  consent.searchParams.set("state", state);

  return NextResponse.redirect(consent.toString());
}
