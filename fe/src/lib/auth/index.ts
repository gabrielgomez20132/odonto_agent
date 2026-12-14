import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { credentialsSchema, type VerifiedUserDto } from "@odonto/be/contract";
import { apiServiceCall } from "@/server/api";
import { authConfig } from "./config";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      name: "credenciales",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Contrasena", type: "password" },
      },
      /**
       * La verificacion la hace la API: fe/ ya no toca la base ni conoce el
       * hash de la contrasena. Se autentica con la clave de servicio porque
       * en este punto todavia no hay usuario.
       */
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        try {
          const user = await apiServiceCall<VerifiedUserDto>("/auth/verify-credentials", parsed.data);

          return {
            id: user.id,
            name: user.name ?? user.email,
            email: user.email,
            image: user.image,
            role: user.role as "owner" | "admin" | "odontologo" | "asistente" | "recepcion",
            clinicId: user.clinicId,
            professionalId: user.professionalId,
          };
        } catch {
          // Credenciales incorrectas o API caida: en los dos casos no hay login.
          return null;
        }
      },
    }),
  ],
});
