import { boolean, index, jsonb, pgTable, text, timestamp, unique, uuid, varchar } from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { patients } from "./patients";
import { botDirectionEnum, botStateEnum } from "./enums";

/**
 * Una conversacion por telefono y clinica. WhatsApp manda mensajes sueltos sin
 * hilo ni sesion, asi que el estado de la charla vive aca.
 */
export const botConversations = pgTable(
  "bot_conversations",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    /** E.164 sin el "+", igual que en los recordatorios. */
    phone: varchar({ length: 20 }).notNull(),
    /** Se completa cuando reconocemos al paciente o lo damos de alta. */
    patientId: uuid().references(() => patients.id, { onDelete: "set null" }),
    state: botStateEnum().notNull().default("menu"),
    /** Lo que se viene juntando en esta charla: practica elegida, huecos ofrecidos. */
    context: jsonb().$type<Record<string, unknown>>(),
    /**
     * Cuando alguien del consultorio toma la conversacion, el bot deja de
     * contestar hasta que se la devuelvan.
     */
    handoff: boolean().notNull().default(false),
    lastInboundAt: timestamp({ withTimezone: true }),
    lastOutboundAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("bot_conversations_phone_unique").on(t.clinicId, t.phone),
    index("bot_conversations_clinic_idx").on(t.clinicId, t.lastInboundAt),
  ],
);

/** Todo lo que se dijo, para que recepcion pueda leer la charla. */
export const botMessages = pgTable(
  "bot_messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    conversationId: uuid()
      .notNull()
      .references(() => botConversations.id, { onDelete: "cascade" }),
    direction: botDirectionEnum().notNull(),
    body: text().notNull(),
    /** Estado en el que estaba la charla al recibir o mandar esto. */
    state: botStateEnum(),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("bot_messages_conversation_idx").on(t.conversationId, t.createdAt)],
);

export type BotConversation = typeof botConversations.$inferSelect;
export type BotMessage = typeof botMessages.$inferSelect;
