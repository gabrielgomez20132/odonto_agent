import "server-only";
import type { BotStatusDto } from "@odonto/be/contract";
import { api } from "./api";

export function getBotStatus(): Promise<BotStatusDto> {
  return api.get<BotStatusDto>("/bot/status");
}
