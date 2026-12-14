import type { DefaultSession } from "next-auth";

export type UserRole = "owner" | "admin" | "odontologo" | "asistente" | "recepcion";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      role: UserRole;
      clinicId: string | null;
      professionalId: string | null;
    } & DefaultSession["user"];
  }

  interface User {
    role: UserRole;
    clinicId: string | null;
    professionalId?: string | null;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: UserRole;
    clinicId: string | null;
    professionalId: string | null;
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id: string;
    role: UserRole;
    clinicId: string | null;
    professionalId: string | null;
  }
}
