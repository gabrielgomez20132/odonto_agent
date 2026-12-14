import { signOut } from "@/lib/auth";

/**
 * Cierra una sesion que ya no sirve (por ejemplo, la base se volvio a crear y
 * el usuario o la clinica de la cookie no existen mas) y manda al login.
 * Un componente de servidor no puede borrar cookies: redirige aca.
 */
export async function GET() {
  await signOut({ redirectTo: "/login" });
}
