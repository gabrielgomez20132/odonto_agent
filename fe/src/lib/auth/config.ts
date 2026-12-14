import type { NextAuthConfig } from "next-auth";
import type { UserRole } from "@/types/next-auth";

/**
 * Configuracion compartida entre el runtime de Node y el edge (middleware).
 * No importa nada que dependa de Node (drizzle, bcrypt) para que el middleware
 * pueda ejecutarse en el edge.
 */
export const authConfig = {
  pages: {
    signIn: "/login",
    error: "/login",
  },
  session: {
    strategy: "jwt",
    maxAge: 60 * 60 * 12,
  },
  trustHost: true,
  providers: [],
  callbacks: {
    /** El middleware usa esto: cualquier ruta fuera de /login exige sesion. */
    authorized({ auth, request }) {
      const isLoggedIn = Boolean(auth?.user);
      const { pathname } = request.nextUrl;
      // /firmar es la pagina que abre el paciente desde el QR: no tiene usuario.
      const isPublic =
        pathname.startsWith("/login") || pathname.startsWith("/api/auth") || pathname.startsWith("/firmar/");
      if (isPublic) return true;
      return isLoggedIn;
    },
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = user.role;
        token.clinicId = user.clinicId;
        token.professionalId = user.professionalId ?? null;
      }
      return token;
    },
    session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as UserRole;
        session.user.clinicId = (token.clinicId as string | null) ?? null;
        session.user.professionalId = (token.professionalId as string | null) ?? null;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
