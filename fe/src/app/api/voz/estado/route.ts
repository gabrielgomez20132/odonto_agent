import { NextResponse } from "next/server";
import { ApiError, api } from "@/server/api";
import { getCurrentUser } from "@/server/session";
import { getActiveLocation } from "@/server/clinic";

/** "Escuchando" / "procesando": lo que la pantalla del consultorio muestra mientras se habla. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ message: "No hay sesión activa." }, { status: 401 });

  const body = await request.json().catch(() => null);
  if (!body) return NextResponse.json({ message: "Pedido inválido." }, { status: 400 });

  try {
    await api.post("/voice/status", { ...body, locationId: (await getActiveLocation())?.id ?? null });
    return new NextResponse(null, { status: 204 });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    return NextResponse.json({ message: "No pudimos actualizar la pantalla." }, { status });
  }
}
