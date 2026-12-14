import type { Metadata } from "next";
import { AlertCircle } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { BotConsole } from "@/components/bot/bot-console";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { getBotStatus } from "@/server/bot";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Asistente" };

export default async function AsistentePage() {
  await requirePermission("asistente");
  const status = await getBotStatus();

  return (
    <>
      <PageHeader
        title="Asistente de WhatsApp"
        description="Los pacientes sacan, mueven y consultan sus turnos escribiendo."
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={status.driver === "whatsapp" ? "default" : "secondary"}>
              {status.driver === "whatsapp" ? "WhatsApp conectado" : "Modo simulado"}
            </Badge>
            <Badge variant="outline">
              {status.intentDriver === "ia" ? "Intencion con IA" : "Intencion por reglas"}
            </Badge>
          </div>
        }
      />

      {status.driver !== "whatsapp" && (
        <Alert className="mb-6">
          <AlertCircle />
          <AlertDescription>
            <p>
              Todavia no hay un numero de WhatsApp conectado, asi que nada sale afuera. El circuito
              es el mismo: probalo desde el simulador y el dia que conectes el numero funciona igual.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <BotConsole status={status} />
    </>
  );
}
