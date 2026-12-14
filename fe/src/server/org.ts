import "server-only";
import type { OrgSettingsDto } from "@odonto/be/contract";
import { api } from "./api";

export function getOrgSettings(): Promise<OrgSettingsDto> {
  return api.get<OrgSettingsDto>("/org/settings");
}
