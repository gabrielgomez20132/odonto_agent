import "server-only";
import type {
  ClinicalNoteDto,
  Paginated,
  PatientDetailDto,
  PatientFilters,
  PatientListItemDto,
  PatientSearchItemDto,
  TimelineEntryDto,
} from "@odonto/be/contract";
import { api } from "./api";

export type { PatientListItemDto, PatientDetailDto, TimelineEntryDto, ClinicalNoteDto };

/** Listado paginado con busqueda y orden. */
export function listPatients(filters: PatientFilters): Promise<Paginated<PatientListItemDto>> {
  return api.get<Paginated<PatientListItemDto>>("/patients", {
    query: {
      q: filters.q,
      page: filters.page,
      perPage: filters.perPage,
      orderBy: filters.orderBy,
      order: filters.order,
      onlyActive: filters.onlyActive,
    },
  });
}

export function quickSearchPatients(term: string, limit = 8): Promise<PatientSearchItemDto[]> {
  const clean = term.trim();
  if (clean.length < 2) return Promise.resolve([]);
  return api.get<PatientSearchItemDto[]>("/patients/search", { query: { q: clean, limit } });
}

/** Ficha completa. Devuelve null si no existe, para que la pagina haga notFound(). */
export async function getPatient(id: string): Promise<PatientDetailDto | null> {
  try {
    return await api.get<PatientDetailDto>(`/patients/${id}`);
  } catch (error) {
    if (error instanceof Error && "status" in error && (error as { status: number }).status === 404) {
      return null;
    }
    throw error;
  }
}

export function getPatientTimeline(patientId: string): Promise<TimelineEntryDto[]> {
  return api.get<TimelineEntryDto[]>(`/patients/${patientId}/timeline`);
}

export function getRecentNotes(patientId: string): Promise<ClinicalNoteDto[]> {
  return api.get<ClinicalNoteDto[]>(`/patients/${patientId}/notes`);
}
