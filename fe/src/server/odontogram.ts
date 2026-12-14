import "server-only";
import type {
  OdontogramDto,
  PerioExamDto,
  PerioExamSummaryDto,
  ToothFindingDto,
} from "@odonto/be/contract";
import { api } from "./api";

export function getOdontogram(patientId: string): Promise<OdontogramDto> {
  return api.get<OdontogramDto>(`/patients/${patientId}/odontogram`);
}

export function getFindings(patientId: string): Promise<ToothFindingDto[]> {
  return api.get<ToothFindingDto[]>(`/patients/${patientId}/odontogram/findings`);
}

export function getPerioExams(patientId: string): Promise<PerioExamSummaryDto[]> {
  return api.get<PerioExamSummaryDto[]>(`/patients/${patientId}/periodontal`);
}

export function getPerioExam(examId: string): Promise<PerioExamDto> {
  return api.get<PerioExamDto>(`/periodontal/${examId}`);
}
