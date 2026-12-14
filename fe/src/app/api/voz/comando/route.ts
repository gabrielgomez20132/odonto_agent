import { NextResponse } from "next/server";
import { ApiError, api } from "@/server/api";
import { getCurrentUser } from "@/server/session";
import { getActiveLocation } from "@/server/clinic";

/**
 * El navegador manda lo que se dijo; la API lo interpreta y lo ejecuta. Pasa
 * por aca (y no directo a la API) para que el token de servicio se firme en
 * el servidor con la sesion del usuario.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "No hay sesión activa." }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ message: "Pedido inválido." }, { status: 400 });

  try {
    return NextResponse.json(await api.post("/voice/command", { ...body, locationId: (await getActiveLocation())?.id ?? null }));
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    const message = error instanceof ApiError ? error.message : "No pudimos procesar el comando.";
    return NextResponse.json({ message }, { status });
  }
}
