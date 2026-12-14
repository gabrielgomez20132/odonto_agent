import type { RolePermissions } from "./permissions";
import { z } from "zod";

export const clinicPlans = ["basico", "profesional"] as const;
export type ClinicPlan = (typeof clinicPlans)[number];

export type ClinicSettings = {
  defaultSlotMinutes?: number;
  agendaStartHour?: number;
  agendaEndHour?: number;
  remindersEnabled?: boolean;
  reminderOffsets?: number[];
};

export type ClinicDto = {
  id: string;
  name: string;
  slug: string;
  plan: ClinicPlan;
  timezone: string;
  currency: string;
  settings: ClinicSettings;
};

export type LocationDto = {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  province: string | null;
  phone: string | null;
  color: string;
};

export type ChairDto = {
  id: string;
  locationId: string;
  name: string;
  color: string;
  sortOrder: number;
};

export type ProfessionalDto = {
  id: string;
  firstName: string;
  lastName: string;
  licenseNumber: string | null;
  specialty: string | null;
  color: string;
  /** Sedes donde atiende. Vacio significa que atiende en todas. */
  locationIds: string[];
};

export type PracticeDto = {
  id: string;
  code: string;
  name: string;
  category: string;
  defaultDurationMin: number;
  basePrice: string;
  requiresTooth: boolean;
  requiresSurfaces: boolean;
  color: string;
};

/** Todo lo que la app necesita para dibujar los selectores, en una sola llamada. */
export type ClinicContextDto = {
  clinic: ClinicDto;
  locations: LocationDto[];
  chairs: ChairDto[];
  professionals: ProfessionalDto[];
  practices: PracticeDto[];
  /** Que puede hacer el rol del usuario actual en cada seccion. */
  permissions: RolePermissions;
};

export const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

export type VerifiedUserDto = {
  id: string;
  name: string | null;
  email: string;
  image: string | null;
  role: string;
  clinicId: string;
  professionalId: string | null;
};
