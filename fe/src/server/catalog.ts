import "server-only";
import type {
  InsurerDetailDto,
  PlanPricesDto,
  PracticeDetailDto,
} from "@odonto/be/contract";
import { api } from "./api";

export function getPractices(options: { q?: string; category?: string; includeInactive?: boolean } = {}) {
  return api.get<PracticeDetailDto[]>("/practices", {
    query: {
      q: options.q,
      category: options.category,
      includeInactive: options.includeInactive ? "true" : undefined,
    },
  });
}

export function getInsurers(includeInactive = false): Promise<InsurerDetailDto[]> {
  return api.get<InsurerDetailDto[]>("/insurers", {
    query: { includeInactive: includeInactive ? "true" : undefined },
  });
}

export function getPlanPrices(planId: string): Promise<PlanPricesDto> {
  return api.get<PlanPricesDto>(`/insurance-plans/${planId}/prices`);
}
