import "server-only";
import type { SchedulePageDto } from "@odonto/be/contract";
import { api } from "./api";

export function getSchedule(): Promise<SchedulePageDto> {
  return api.get<SchedulePageDto>("/schedule");
}
