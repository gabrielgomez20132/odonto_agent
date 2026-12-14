import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ClinicContextDto, LocationDto } from "@odonto/be/contract";
import { ApiError, api } from "./api";

export const LOCATION_COOKIE = "odonto_sede";

/**
 * Clinica, sedes, sillones, profesionales y practicas en una sola llamada.
 * Cacheado por request: cualquier pagina que lo pida dos veces paga una.
 */
export const getClinicContext = cache(async (): Promise<ClinicContextDto> => {
  try {
    return await api.get<ClinicContextDto>("/clinic/context");
  } catch (error) {
    // La sesion apunta a una clinica o un usuario que ya no existen: en vez de
    // una pantalla de error, se cierra la sesion y se vuelve al login.
    if (error instanceof ApiError && (error.status === 401 || error.status === 404)) redirect("/salir");
    throw error;
  }
});

export const getClinic = cache(async () => (await getClinicContext()).clinic);
export const getLocations = cache(async () => (await getClinicContext()).locations);
export const getProfessionals = cache(async () => (await getClinicContext()).professionals);
export const getPractices = cache(async () => (await getClinicContext()).practices);

export const getChairs = cache(async (locationId?: string) => {
  const { chairs } = await getClinicContext();
  return locationId ? chairs.filter((chair) => chair.locationId === locationId) : chairs;
});

/**
 * Sede activa: la guardada en la cookie si sigue siendo valida, si no la
 * primera. Todas las vistas de agenda parten de aca.
 */
export const getActiveLocation = cache(async (): Promise<LocationDto | null> => {
  const locations = await getLocations();
  if (locations.length === 0) return null;

  const store = await cookies();
  const saved = store.get(LOCATION_COOKIE)?.value;
  return locations.find((l) => l.id === saved) ?? locations[0]!;
});
