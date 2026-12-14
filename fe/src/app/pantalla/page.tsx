import type { Metadata } from "next";
import { VoiceScreen } from "@/components/voice/voice-screen";
import { api } from "@/server/api";
import { getClinic } from "@/server/clinic";
import { requireUser } from "@/server/session";
import type { VoiceScene } from "@odonto/be/contract";
import { requirePermission } from "@/server/permissions";

export const metadata: Metadata = { title: "Pantalla del consultorio" };

// Muestra el estado en vivo: nada de esto se cachea.
export const dynamic = "force-dynamic";

/**
 * Pantalla para la TV del consultorio. Se abre en el navegador de la TV (o de
 * la mini PC conectada a ella) con la sesion de recepcion o del profesional.
 */
export default async function ScreenPage() {
  await requirePermission("voz", "editar");
  await requireUser();
  const [clinic, scene] = await Promise.all([getClinic(), api.get<VoiceScene>("/voice/screen")]);

  return <VoiceScreen initialScene={scene} clinicName={clinic.name} />;
}
