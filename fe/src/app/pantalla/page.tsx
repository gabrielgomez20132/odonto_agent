import type { Metadata } from "next";
import { VoiceScreen } from "@/components/voice/voice-screen";
import { api } from "@/server/api";
import { getActiveLocation, getClinic, getLocations } from "@/server/clinic";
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
  const [clinic, location, locations] = await Promise.all([getClinic(), getActiveLocation(), getLocations()]);
  const scene = await api.get<VoiceScene>(`/voice/screen${location ? `?locationId=${location.id}` : ""}`);
  // Con una sola sede no hace falta aclararla.
  const locationName = locations.length > 1 ? (location?.name ?? null) : null;

  return <VoiceScreen initialScene={scene} clinicName={clinic.name} locationName={locationName} />;
}
