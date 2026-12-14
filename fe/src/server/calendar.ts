import "server-only";
import type { CalendarEventDto, CalendarStatusDto } from "@odonto/be/contract";
import { api } from "./api";

export function getCalendarStatus(): Promise<CalendarStatusDto> {
  return api.get<CalendarStatusDto>("/calendar/status");
}

export function getCalendarQueue(limit = 40): Promise<CalendarEventDto[]> {
  return api.get<CalendarEventDto[]>("/calendar/queue", { query: { limit } });
}
