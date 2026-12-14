import "server-only";
import type { UsersPageDto } from "@odonto/be/contract";
import { api } from "./api";

export function getUsers(): Promise<UsersPageDto> {
  return api.get<UsersPageDto>("/users");
}
