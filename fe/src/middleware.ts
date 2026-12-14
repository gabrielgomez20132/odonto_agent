import NextAuth from "next-auth";
import { authConfig } from "@/lib/auth/config";

// El middleware corre en el edge, por eso usa la config sin proveedores:
// solo lee el JWT de la cookie y decide si deja pasar.
export const { auth: middleware } = NextAuth(authConfig);

export default middleware;

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
