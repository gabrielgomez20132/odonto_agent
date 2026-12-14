"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { LOCATION_COOKIE } from "@/server/clinic";

/** Cambia la sede activa. Se guarda en cookie para que persista entre visitas. */
export async function setActiveLocation(locationId: string) {
  const store = await cookies();
  store.set(LOCATION_COOKIE, locationId, {
    path: "/",
    httpOnly: false,
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
}
