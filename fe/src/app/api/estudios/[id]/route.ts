import { NextResponse } from "next/server";
import { ApiError, apiRaw } from "@/server/api";
import { requireUser } from "@/server/session";

/**
 * Sirve la imagen al navegador. El binario sale de la API con el token de la
 * sesion: la ruta del storage nunca se expone y sin sesion no se ve nada.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await requireUser();

  const url = new URL(request.url);
  const variant = url.searchParams.get("v") === "thumb" ? "thumbnail" : "original";
  const download = url.searchParams.get("descargar") === "1";

  try {
    const upstream = await apiRaw(`/patient-files/${id}/content`, {
      query: { variant, download: download ? "true" : undefined },
    });

    return new NextResponse(await upstream.arrayBuffer(), {
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
        "Content-Disposition": upstream.headers.get("content-disposition") ?? "inline",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 500;
    const message = error instanceof ApiError ? error.message : "No pudimos abrir el estudio.";
    return NextResponse.json({ message }, { status });
  }
}
