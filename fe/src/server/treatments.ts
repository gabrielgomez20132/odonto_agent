import "server-only";
import type {
  AccountSummaryDto,
  PaymentDto,
  TreatmentPlanDto,
  TreatmentPlanSummaryDto,
} from "@odonto/be/contract";
import { api } from "./api";

export function getTreatmentPlans(patientId: string): Promise<TreatmentPlanSummaryDto[]> {
  return api.get<TreatmentPlanSummaryDto[]>(`/patients/${patientId}/treatment-plans`);
}

export function getTreatmentPlan(planId: string): Promise<TreatmentPlanDto> {
  return api.get<TreatmentPlanDto>(`/treatment-plans/${planId}`);
}

export function getAccount(patientId: string): Promise<AccountSummaryDto> {
  return api.get<AccountSummaryDto>(`/patients/${patientId}/account`);
}

export function getPayments(patientId: string): Promise<PaymentDto[]> {
  return api.get<PaymentDto[]>(`/patients/${patientId}/payments`);
}
