import "server-only";
import type { ReminderDto, ReminderStatusDto, ReminderTemplateDto } from "@odonto/be/contract";
import { api } from "./api";

export function getReminderStatus(): Promise<ReminderStatusDto> {
  return api.get<ReminderStatusDto>("/reminders/status");
}

export function getReminderTemplates(): Promise<ReminderTemplateDto[]> {
  return api.get<ReminderTemplateDto[]>("/reminders/templates");
}

export function getReminderQueue(limit = 60): Promise<ReminderDto[]> {
  return api.get<ReminderDto[]>("/reminders", { query: { limit } });
}
