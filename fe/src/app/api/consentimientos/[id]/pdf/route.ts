import { NextResponse } from "next/server";
import { ApiError, apiRaw } from "@/server/api";
import { requireUser } from "@/server/session";

/**
 * Sirve el PDF firmado al navegador. El archivo no es publico: sale de la API
 * con el token de la sesion y nunca se expone la ruta del storage.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();

  try {
    const upstream = await apiRaw(`/consents/${id}/pdf`);
    const body = await upstream.arrayBuffer();

    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": upstream.headers.get("content-disposition") ?? "inline",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    const message = error instanceof ApiError ? error.message : "No pudimos abrir el documento.";
    return NextResponse.json({ message }, { status });
  }
}
