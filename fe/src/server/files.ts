import "server-only";
import type { FileGalleryDto, FileKind } from "@odonto/be/contract";
import { api } from "./api";

export function getGallery(filters: {
  patientId?: string;
  kind?: FileKind;
  from?: string;
  to?: string;
  limit?: number;
} = {}): Promise<FileGalleryDto> {
  return api.get<FileGalleryDto>("/patient-files", { query: { ...filters } });
}
