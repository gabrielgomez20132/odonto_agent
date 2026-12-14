"use server";

import { revalidatePath } from "next/cache";
import { botIncomingSchema, botReplySchema } from "@odonto/be/contract";
import { ApiError, api } from "@/server/api";
import type { ActionResult } from "./patients";

function fail(error: unknown, fallback: string): ActionResult<never> {
  if (error instanceof ApiError) {
    return { ok: false, error: error.message, fieldErrors: error.fieldErrors };
  }
  console.error(fallback, error);
  return { ok: false, error: fallback };
}

function refresh() {
  revalidatePath("/asistente");
  revalidatePath("/agenda");
}

/** Le escribe al bot como si fueras el paciente, sin mandar nada a WhatsApp. */
export async function simulateBotMessage(
  raw: unknown,
): Promise<ActionResult<{ conversationId: string; replies: string[] }>> {
  const parsed = botIncomingSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Revisa el celular y el mensaje.",
      fieldErrors: parsed.error.flatten().fieldErrors as Record<string, string[]>,
    };
  }

  try {
    const data = await api.post<{ conversationId: string; replies: string[] }>(
      "/bot/simulate",
      parsed.data,
    );
    refresh();
    return { ok: true, data };
  } catch (error) {
    return fail(error, "No pudimos hablar con el asistente.");
  }
}

export async function setBotHandoff(id: string, handoff: boolean): Promise<ActionResult<void>> {
  try {
    await api.put<void>(`/bot/conversations/${id}/handoff`, { handoff });
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos cambiar quien atiende la conversacion.");
  }
}

export async function replyAsHuman(id: string, raw: unknown): Promise<ActionResult<void>> {
  const parsed = botReplySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Escribí un mensaje." };

  try {
    await api.post<void>(`/bot/conversations/${id}/reply`, parsed.data);
    refresh();
    return { ok: true, data: undefined };
  } catch (error) {
    return fail(error, "No pudimos mandar el mensaje.");
  }
}
