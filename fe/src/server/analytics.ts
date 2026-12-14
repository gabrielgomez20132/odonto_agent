import "server-only";
import type {
  MonthMetricsDto,
  MonthlyActivityDto,
  ProductionByProfessionalDto,
  RecurrenceDto,
  TodayAgendaItemDto,
  TodaySummaryDto,
  TopPracticeDto,
} from "@odonto/be/contract";
import { api } from "./api";

export function getTodaySummary(locationId?: string): Promise<TodaySummaryDto> {
  return api.get<TodaySummaryDto>("/analytics/today", { query: { locationId } });
}

export function getTodayAgenda(locationId?: string): Promise<TodayAgendaItemDto[]> {
  return api.get<TodayAgendaItemDto[]>("/analytics/today-agenda", { query: { locationId } });
}

export function getMonthMetrics(): Promise<MonthMetricsDto> {
  return api.get<MonthMetricsDto>("/analytics/month");
}

export function getProductionByProfessional(): Promise<ProductionByProfessionalDto[]> {
  return api.get<ProductionByProfessionalDto[]>("/analytics/production-by-professional");
}

export function getTopPractices(): Promise<TopPracticeDto[]> {
  return api.get<TopPracticeDto[]>("/analytics/top-practices");
}

export function getMonthlyActivity(): Promise<MonthlyActivityDto[]> {
  return api.get<MonthlyActivityDto[]>("/analytics/monthly-activity");
}

export function getRecurrence(): Promise<RecurrenceDto> {
  return api.get<RecurrenceDto>("/analytics/recurrence");
}
