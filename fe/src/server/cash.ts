import "server-only";
import type { CashDayDto } from "@odonto/be/contract";
import { api } from "./api";

export function getCashDay(params: { date?: string; locationId?: string }): Promise<CashDayDto> {
  const query = new URLSearchParams();
  if (params.date) query.set("date", params.date);
  if (params.locationId) query.set("locationId", params.locationId);
  const suffix = query.toString();
  return api.get<CashDayDto>(`/cash/day${suffix ? `?${suffix}` : ""}`);
}
