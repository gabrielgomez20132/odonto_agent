import "server-only";
import type { ConsentDto, ConsentSummaryDto, ConsentTemplateDto } from "@odonto/be/contract";
import { api } from "./api";

export function getPatientConsents(patientId: string): Promise<ConsentSummaryDto[]> {
  return api.get<ConsentSummaryDto[]>(`/patients/${patientId}/consents`);
}

export function getConsent(id: string): Promise<ConsentDto> {
  return api.get<ConsentDto>(`/consents/${id}`);
}

export function getConsentTemplates(includeInactive = false): Promise<ConsentTemplateDto[]> {
  return api.get<ConsentTemplateDto[]>("/consent-templates", {
    query: { includeInactive: includeInactive ? "true" : undefined },
  });
}
