import { ApiError, apiRaw } from "@/server/api";
import { getCurrentUser } from "@/server/session";

export const dynamic = "force-dynamic";

/**
 * Eventos de la pantalla del consultorio. La API habla SSE; aca se reenvia el
 * flujo tal cual al navegador de la TV, que no tiene (ni debe tener) el token
 * de servicio.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("No hay sesión activa.", { status: 401 });

  try {
    const upstream = await apiRaw("/voice/screen/stream");
    return new Response(upstream.body, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    const status = error instanceof ApiError ? error.status : 502;
    return new Response("No pudimos conectar con la pantalla.", { status });
  }
}
