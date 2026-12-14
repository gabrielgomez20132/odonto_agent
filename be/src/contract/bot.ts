import { z } from "zod";
import { uuid } from "./common";

export const BOT_STATES = [
  "menu",
  "alta_nombre",
  "alta_dni",
  "turno_practica",
  "turno_horario",
  "turno_confirmar",
  "reprogramar_cual",
  "derivado",
] as const;

export type BotState = (typeof BOT_STATES)[number];

export const BOT_STATE_LABEL: Record<BotState, string> = {
  menu: "En el menu",
  alta_nombre: "Pidiendo el nombre",
  alta_dni: "Pidiendo el DNI",
  turno_practica: "Eligiendo la practica",
  turno_horario: "Eligiendo el horario",
  turno_confirmar: "Confirmando el turno",
  reprogramar_cual: "Eligiendo que turno mover",
  derivado: "Con una persona",
};

/** Un mensaje entrante, venga de WhatsApp o del simulador de la pantalla. */
export const botIncomingSchema = z.object({
  /** Telefono del paciente, como lo escribiria el: se normaliza adentro. */
  phone: z.string().trim().min(6, "Poné un celular").max(30),
  text: z.string().trim().min(1, "Escribí algo").max(1000),
});

export type BotIncomingValues = z.output<typeof botIncomingSchema>;

export const botHandoffSchema = z.object({
  /** true toma la conversacion, false se la devuelve al bot. */
  handoff: z.boolean(),
});

export type BotHandoffValues = z.output<typeof botHandoffSchema>;

export const botReplySchema = z.object({
  text: z.string().trim().min(1).max(1000),
});

export type BotReplyValues = z.output<typeof botReplySchema>;

export type BotMessageDto = {
  id: string;
  direction: "entrante" | "saliente";
  body: string;
  state: BotState | null;
  createdAt: string;
};

export type BotConversationDto = {
  id: string;
  phone: string;
  patientId: string | null;
  patientName: string | null;
  state: BotState;
  handoff: boolean;
  lastInboundAt: string | null;
  lastOutboundAt: string | null;
  messages: BotMessageDto[];
};

export type BotStatusDto = {
  /** `simulado` o `whatsapp`, igual que los recordatorios. */
  driver: string;
  /** Como se interpreta el primer mensaje: `reglas` o `ia`. */
  intentDriver: string;
  enabled: boolean;
  conversations: BotConversationDto[];
};

export const botConversationQuerySchema = z.object({
  id: uuid.optional(),
});
