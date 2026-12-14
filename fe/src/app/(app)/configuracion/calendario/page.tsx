import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { CalendarManager } from "@/components/calendar/calendar-manager";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { getCalendarQueue, getCalendarStatus } from "@/server/calendar";
import { getProfessionals } from "@/server/clinic";
import { requireRole } from "@/server/session";

export const metadata: Metadata = { title: "Calendario" };

const ERRORS: Record<string, string> = {
  "sin-credenciales": "El servidor no tiene cargadas las credenciales de Google.",
  "sin-profesional": "Elegí a que profesional corresponde el calendario.",
  "permiso-denegado": "No diste permiso en la pantalla de Google.",
  "respuesta-incompleta": "Google volvio sin los datos necesarios. Probá de nuevo.",
  "estado-invalido": "La vuelta de Google no coincide con la conexion que iniciaste.",
  "sin-refresh-token": "Google no mando el permiso permanente. Volvé a autorizar desde cero.",
  "sin-cifrado": "Falta ENCRYPTION_KEY en el servidor para guardar los tokens.",
  "no-guardado": "No pudimos guardar la conexion. Mirá los logs del servidor.",
};

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole("odontologo");
  const query = await searchParams;

  const [status, queue, professionals] = await Promise.all([
    getCalendarStatus(),
    getCalendarQueue(),
    getProfessionals(),
  ]);

  const error = typeof query.error === "string" ? ERRORS[query.error] : null;
  const connected = query.conectado === "1";

  return (
    <>
      <PageHeader
        title="Calendario"
        description="Publicá los turnos de cada profesional en su Google Calendar."
        actions={
          <Button variant="outline" asChild>
            <Link href="/configuracion">
              <ArrowLeft /> Volver
            </Link>
          </Button>
        }
      />

      {error && (
        <Alert variant="destructive" className="mb-6">
          <AlertTitle>No pudimos conectar</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {connected && (
        <Alert variant="success" className="mb-6">
          <AlertTitle>Calendario conectado</AlertTitle>
          <AlertDescription>
            Ya encolamos los turnos futuros del profesional. En unos segundos aparecen en su
            calendario.
          </AlertDescription>
        </Alert>
      )}

      <CalendarManager status={status} queue={queue} professionals={professionals} />
    </>
  );
}
