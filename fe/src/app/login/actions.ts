"use server";

import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth";

export async function signInWithCredentials(values: { email: string; password: string }) {
  try {
    await signIn("credentials", { ...values, redirect: false });
    return { error: null };
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin") {
        return { error: "Email o contrasena incorrectos." };
      }
      return { error: "No pudimos iniciar sesion. Intenta de nuevo." };
    }
    throw error;
  }
}

export async function signOutAction() {
  const { signOut } = await import("@/lib/auth");
  await signOut({ redirectTo: "/login" });
}
