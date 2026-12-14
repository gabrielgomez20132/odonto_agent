import { NextResponse } from "next/server";
import { z } from "zod";
import { getCurrentUser } from "@/server/session";
import { quickSearchPatients } from "@/server/patients";

const querySchema = z.object({ q: z.string().min(2).max(80) });

/**
 * Route Handler para el buscador del encabezado.
 * Se usa desde el cliente con debounce, por eso no es un Server Action.
 */
export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({ q: searchParams.get("q") ?? "" });
  if (!parsed.success) {
    return NextResponse.json({ items: [] });
  }

  const items = await quickSearchPatients(parsed.data.q);
  return NextResponse.json({ items });
}
