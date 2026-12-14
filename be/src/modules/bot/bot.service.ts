import { Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, asc, desc, eq, gte, inArray, isNull, or, sql } from "drizzle-orm";
import type {
  BotConversationDto,
  BotState,
  BotStatusDto,
  SlotDto,
} from "../../contract";
import { ACTIVE_STATUSES } from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import {
  appointments,
  botConversations,
  botMessages,
  clinics,
  patients,
  practices,
  users,
} from "../../database/schema/index";
import type { RequestUser } from "../../common/types";
import { SimulatedReminderDriver, toE164, WhatsAppDriver, type ReminderDriver } from "../reminders/drivers";
import { AppointmentsService } from "../appointments/appointments.service";
import { PatientsService } from "../patients/patients.service";
import { ScheduleService } from "../schedule/schedule.service";
import { AiIntentDriver, RuleIntentDriver, normalizar, type IntentDriver } from "./intent";

/** Lo que se va juntando en la charla. */
type BotContext = {
  practiceId?: string | null;
  practiceName?: string;
  durationMin?: number;
  slots?: SlotDto[];
  chosen?: SlotDto;
  /** Turno que se esta reprogramando. */
  movingAppointmentId?: string;
  firstName?: string;
  lastName?: string;
  /** Cuantas veces seguidas no entendimos la respuesta. */
  misses?: number;
};

/** Despues de este silencio, la charla arranca de cero. */
const STALE_MINUTES = 180;

/** Pedir una persona, escrito como lo escribe la gente. */
const PEDIR_HUMANO =
  /\b(hablar con (alguien|una persona|un humano|recepcion|el consultorio)|operador|humano|persona real|me atiende alguien)\b/;

const MENU = [
  "1. Sacar un turno",
  "2. Reprogramar un turno",
  "3. Ver mis proximos turnos",
  "4. Hablar con el consultorio",
].join("\n");

function fechaLarga(iso: string): string {
  const date = new Date(iso);
  const dias = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
  const meses = [
    "enero", "febrero", "marzo", "abril", "mayo", "junio",
    "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
  ];
  const hora = `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${dias[date.getDay()]} ${date.getDate()} de ${meses[date.getMonth()]} a las ${hora}`;
}

@Injectable()
export class BotService {
  private readonly logger = new Logger(BotService.name);
  private readonly driver: ReminderDriver;
  private readonly intent: IntentDriver;
  readonly enabled: boolean;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly config: ConfigService,
    private readonly appointmentsService: AppointmentsService,
    private readonly patientsService: PatientsService,
    private readonly schedule: ScheduleService,
  ) {
    this.enabled = (config.get<string>("BOT_ENABLED") ?? "true") !== "false";

    const phoneNumberId = config.get<string>("WHATSAPP_PHONE_NUMBER_ID") ?? "";
    const token = config.get<string>("WHATSAPP_TOKEN") ?? "";
    const requested = config.get<string>("REMINDERS_DRIVER") ?? "simulado";
    this.driver =
      requested === "whatsapp" && phoneNumberId && token
        ? new WhatsAppDriver(phoneNumberId, token)
        : new SimulatedReminderDriver();

    const apiKey = config.get<string>("BOT_INTENT_API_KEY") ?? "";
    const quiereIa = (config.get<string>("BOT_INTENT_DRIVER") ?? "reglas") === "ia";
    if (quiereIa && apiKey) {
      this.intent = new AiIntentDriver(
        apiKey,
        config.get<string>("BOT_INTENT_MODEL") ?? "claude-3-5-haiku-latest",
        config.get<string>("BOT_INTENT_BASE_URL") ?? "https://api.anthropic.com",
      );
    } else {
      if (quiereIa) {
        this.logger.warn("BOT_INTENT_DRIVER=ia pero falta BOT_INTENT_API_KEY: se usan las reglas.");
      }
      this.intent = new RuleIntentDriver();
    }
  }

  /* ================================================================ */
  /* La cuenta con la que el bot escribe en la agenda                  */
  /* ================================================================ */

  /**
   * El bot agenda como un usuario propio del sistema, para que en la ficha y
   * en la caja quede escrito quien cargo cada cosa. No entra con contrasena.
   */
  private async botUser(clinicId: string): Promise<RequestUser> {
    const email = `asistente+${clinicId}@odonto.local`;

    const existente = await this.db.query.users.findFirst({
      where: eq(users.email, email),
      columns: { id: true, email: true, role: true },
    });

    if (existente) {
      return {
        id: existente.id,
        email: existente.email,
        role: "recepcion",
        clinicId,
        professionalId: null,
      };
    }

    const [creado] = await this.db
      .insert(users)
      .values({
        clinicId,
        name: "Asistente de WhatsApp",
        email,
        role: "recepcion",
        isActive: false,
        isSystem: true,
      })
      .returning({ id: users.id });

    return { id: creado.id, email, role: "recepcion", clinicId, professionalId: null };
  }

  /* ================================================================ */
  /* Conversaciones                                                    */
  /* ================================================================ */

  private async conversation(clinicId: string, phone: string) {
    const existente = await this.db.query.botConversations.findFirst({
      where: and(eq(botConversations.clinicId, clinicId), eq(botConversations.phone, phone)),
    });
    if (existente) return existente;

    // Si el numero ya esta en una ficha, lo reconocemos de entrada.
    const paciente = await this.findPatientByPhone(clinicId, phone);

    const [creada] = await this.db
      .insert(botConversations)
      .values({ clinicId, phone, patientId: paciente?.id ?? null, state: "menu", context: {} })
      .returning();

    return creada;
  }

  /**
   * Busca la ficha por celular. Se compara normalizado porque en la ficha el
   * numero esta escrito como a cada uno se le ocurrio.
   */
  private async findPatientByPhone(clinicId: string, phone: string) {
    const candidatos = await this.db
      .select({
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        mobile: patients.mobile,
        phone: patients.phone,
      })
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, clinicId),
          eq(patients.isActive, true),
          or(sql`${patients.mobile} is not null`, sql`${patients.phone} is not null`),
        ),
      );

    return (
      candidatos.find(
        (candidato) =>
          (candidato.mobile && toE164(candidato.mobile) === phone) ||
          (candidato.phone && toE164(candidato.phone) === phone),
      ) ?? null
    );
  }

  private async log(
    conversationId: string,
    direction: "entrante" | "saliente",
    body: string,
    state: BotState,
  ) {
    await this.db.insert(botMessages).values({ conversationId, direction, body, state });
  }

  /* ================================================================ */
  /* El punto de entrada                                               */
  /* ================================================================ */

  /**
   * Procesa un mensaje del paciente y devuelve lo que se le respondio. El
   * webhook lo llama con lo que llega de WhatsApp; la pantalla de prueba lo
   * llama con lo que se escribe a mano.
   */
  async handleIncoming(
    clinicId: string,
    rawPhone: string,
    text: string,
    options: { send?: boolean } = {},
  ): Promise<{ conversationId: string; replies: string[] }> {
    const phone = toE164(rawPhone) ?? rawPhone.replace(/\D/g, "");
    const charla = await this.conversation(clinicId, phone);

    // Si estuvo callado un rato largo, volvemos al principio: los huecos que le
    // habiamos ofrecido ya no existen y el no se acuerda en que quedamos.
    const silencio = Date.now() - (charla.lastInboundAt?.getTime() ?? Date.now());
    if (!charla.handoff && charla.state !== "menu" && silencio > STALE_MINUTES * 60_000) {
      await this.setState(charla.id, "menu", {});
      charla.state = "menu";
      charla.context = {};
    }

    await this.db
      .update(botConversations)
      .set({ lastInboundAt: new Date(), updatedAt: new Date() })
      .where(eq(botConversations.id, charla.id));
    await this.log(charla.id, "entrante", text, charla.state);

    // Con una persona del consultorio en el medio, el bot no se mete.
    if (charla.handoff || !this.enabled) {
      return { conversationId: charla.id, replies: [] };
    }

    const replies = await this.responder(clinicId, charla.id, text);

    for (const reply of replies) {
      const estado = await this.estadoActual(charla.id);
      await this.log(charla.id, "saliente", reply, estado);
      if (options.send !== false) {
        await this.driver
          .send({ to: phone, body: reply, template: null, language: "es_AR", params: [] })
          .catch((error) => this.logger.warn(`No pudimos responder a ${phone}: ${String(error)}`));
      }
    }

    if (replies.length > 0) {
      await this.db
        .update(botConversations)
        .set({ lastOutboundAt: new Date() })
        .where(eq(botConversations.id, charla.id));
    }

    return { conversationId: charla.id, replies };
  }

/**
   * Entrada desde WhatsApp. Hay que averiguar de que consultorio es el mensaje:
   * si el numero ya tuvo una charla, de ese; si hay una sola clinica, de esa.
   * Con varias clinicas y un numero nuevo preferimos no adivinar.
   */
  async handleFromWhatsApp(rawPhone: string, text: string): Promise<boolean> {
    const phone = toE164(rawPhone) ?? rawPhone.replace(/\D/g, "");

    const conocida = await this.db.query.botConversations.findFirst({
      where: eq(botConversations.phone, phone),
      columns: { clinicId: true },
    });

    let clinicId = conocida?.clinicId ?? null;

    if (!clinicId) {
      const todas = await this.db.select({ id: clinics.id }).from(clinics).limit(2);
      if (todas.length === 1) clinicId = todas[0].id;
    }

    if (!clinicId) {
      this.logger.warn(`Mensaje de ${phone} sin clinica que lo reclame: se ignora.`);
      return false;
    }

    await this.handleIncoming(clinicId, phone, text);
    return true;
  }

  private async estadoActual(conversationId: string): Promise<BotState> {
    const row = await this.db.query.botConversations.findFirst({
      where: eq(botConversations.id, conversationId),
      columns: { state: true },
    });
    return (row?.state ?? "menu") as BotState;
  }

  private async setState(conversationId: string, state: BotState, context: BotContext = {}) {
    await this.db
      .update(botConversations)
      .set({ state, context: context as Record<string, unknown>, updatedAt: new Date() })
      .where(eq(botConversations.id, conversationId));
  }

  /* ================================================================ */
  /* La maquina                                                        */
  /* ================================================================ */

  private async responder(clinicId: string, conversationId: string, text: string): Promise<string[]> {
    const charla = await this.db.query.botConversations.findFirst({
      where: eq(botConversations.id, conversationId),
    });
    if (!charla) return [];

    const context = (charla.context ?? {}) as BotContext;
    const limpio = normalizar(text);

    // "menu" y "cancelar" vuelven al principio desde cualquier lado.
    if (["menu", "volver", "cancelar", "salir", "0"].includes(limpio)) {
      await this.setState(conversationId, "menu", {});
      return [await this.saludo(clinicId, charla.patientId), MENU];
    }

    // Pedir una persona funciona en cualquier momento: alguien trabado en el
    // medio de un flujo tiene que poder salir sin adivinar la palabra magica.
    if (PEDIR_HUMANO.test(limpio)) {
      await this.db
        .update(botConversations)
        .set({ handoff: true, state: "derivado", updatedAt: new Date() })
        .where(eq(botConversations.id, conversationId));
      return ["Listo, le aviso al consultorio y te escriben desde acá."];
    }

    switch (charla.state as BotState) {
      case "menu":
        return this.enMenu(clinicId, charla.id, charla.patientId, text, context);
      case "alta_nombre":
        return this.enAltaNombre(conversationId, text, context);
      case "alta_dni":
        return this.enAltaDni(clinicId, conversationId, charla.phone, text, context);
      case "turno_practica":
        return this.enPractica(clinicId, conversationId, text, context);
      case "turno_horario":
        return this.enHorario(conversationId, text, context);
      case "turno_confirmar":
        return this.enConfirmar(clinicId, conversationId, charla.patientId, text, context);
      case "reprogramar_cual":
        return this.enReprogramar(clinicId, conversationId, charla.patientId, text, context);
      default:
        await this.setState(conversationId, "menu", {});
        return [MENU];
    }
  }

/**
   * Cuando la respuesta no encaja. A la segunda vez volvemos al menu: repetir
   * "elegí una opcion" indefinidamente es como te deja hablando solo un IVR.
   */
  private async noEntendi(
    conversationId: string,
    state: BotState,
    context: BotContext,
    mensaje: string,
  ): Promise<string[]> {
    const fallos = (context.misses ?? 0) + 1;

    if (fallos >= 2) {
      await this.setState(conversationId, "menu", {});
      return ["Perdon, no te sigo. Te dejo el menu de nuevo:", MENU];
    }

    await this.setState(conversationId, state, { ...context, misses: fallos });
    return [mensaje];
  }

  private async saludo(clinicId: string, patientId: string | null): Promise<string> {
    const clinic = await this.db.query.clinics.findFirst({
      where: eq(clinics.id, clinicId),
      columns: { name: true },
    });

    if (!patientId) return `Hola, soy el asistente de ${clinic?.name ?? "el consultorio"}.`;

    const paciente = await this.db.query.patients.findFirst({
      where: eq(patients.id, patientId),
      columns: { firstName: true },
    });
    return `Hola ${paciente?.firstName ?? ""}, soy el asistente de ${clinic?.name ?? "el consultorio"}.`.replace(
      "  ",
      " ",
    );
  }

  private async enMenu(
    clinicId: string,
    conversationId: string,
    patientId: string | null,
    text: string,
    context: BotContext,
  ): Promise<string[]> {
    const limpio = normalizar(text);
    const opcion = limpio.match(/^[1-4]$/)?.[0];
    const intent = opcion
      ? ({ "1": "sacar_turno", "2": "reprogramar", "3": "mis_turnos", "4": "hablar_con_alguien" } as const)[
          opcion as "1" | "2" | "3" | "4"
        ]
      : await this.intent.detect(text);

    if (intent === "hablar_con_alguien") {
      await this.db
        .update(botConversations)
        .set({ handoff: true, state: "derivado", updatedAt: new Date() })
        .where(eq(botConversations.id, conversationId));
      return ["Listo, le aviso al consultorio y te escriben desde acá. Si necesitás algo mas, escribí *menu*."];
    }

    if (intent === "saludo" || intent === "desconocido") {
      return [await this.saludo(clinicId, patientId), `Decime que necesitás:\n${MENU}`];
    }

    // De acá en mas hace falta saber quien es.
    if (!patientId) {
      await this.setState(conversationId, "alta_nombre", { ...context });
      return [
        "Para darte un turno necesito tus datos. ¿Cual es tu nombre y apellido?",
      ];
    }

    if (intent === "mis_turnos") return this.listarTurnos(clinicId, patientId);
    if (intent === "reprogramar") return this.empezarReprogramar(clinicId, conversationId, patientId);
    return this.empezarTurno(clinicId, conversationId, context);
  }

  /* --- Alta de un numero desconocido ---------------------------------- */

  private async enAltaNombre(
    conversationId: string,
    text: string,
    context: BotContext,
  ): Promise<string[]> {
    const partes = text.trim().split(/\s+/).filter(Boolean);
    if (partes.length < 2) {
      return ["Necesito nombre y apellido, por ejemplo: Ana Gomez."];
    }

    const firstName = partes[0];
    const lastName = partes.slice(1).join(" ");
    await this.setState(conversationId, "alta_dni", { ...context, firstName, lastName });
    return [`Gracias ${firstName}. ¿Cual es tu DNI? (solo los numeros)`];
  }

  private async enAltaDni(
    clinicId: string,
    conversationId: string,
    phone: string,
    text: string,
    context: BotContext,
  ): Promise<string[]> {
    const dni = text.replace(/\D/g, "");
    if (dni.length < 7 || dni.length > 9) {
      return ["Ese DNI no me cierra. Mandámelo solo con numeros, por ejemplo: 30123456."];
    }

    // Lo mas comun: el consultorio ya lo tiene cargado, pero con otro telefono
    // (o escrito de una forma que no reconocimos). Si el DNI existe, en vez de
    // chocar contra el indice unico lo reconocemos.
    // Se busca sin mirar si esta activo: el indice unico del DNI tampoco mira,
    // asi que una ficha archivada igual haria fallar el alta.
    const yaEsta = await this.db.query.patients.findFirst({
      where: and(eq(patients.clinicId, clinicId), eq(patients.docNumber, dni)),
      columns: { id: true, firstName: true, lastName: true, mobile: true, isActive: true },
    });

    if (yaEsta) {
      // El DNI solo no alcanza para abrir la ficha de otro: tiene que coincidir
      // tambien el nombre que nos dijo. Si no, no confirmamos ni negamos que
      // exista y lo pasamos a una persona.
      const coincide =
        yaEsta.isActive &&
        normalizar(yaEsta.lastName) === normalizar(context.lastName ?? "") &&
        normalizar(yaEsta.firstName).split(" ")[0] === normalizar(context.firstName ?? "");

      // Una ficha archivada tampoco se reabre por WhatsApp: eso lo decide el
      // consultorio.
      if (!coincide) {
        await this.db
          .update(botConversations)
          .set({ handoff: true, state: "derivado", updatedAt: new Date() })
          .where(eq(botConversations.id, conversationId));
        return [
          "No pude confirmar tus datos por acá. Le aviso al consultorio y te escriben en un rato.",
        ];
      }

      // Se guarda el celular solo si la ficha no tenia: no le pisamos el
      // telefono al paciente por un mensaje de WhatsApp.
      if (!yaEsta.mobile) {
        await this.db
          .update(patients)
          .set({ mobile: `+${phone}` })
          .where(eq(patients.id, yaEsta.id));
      }

      await this.db
        .update(botConversations)
        .set({ patientId: yaEsta.id, updatedAt: new Date() })
        .where(eq(botConversations.id, conversationId));

      return [
        "Gracias, ya te encontre en el sistema.",
        ...(await this.empezarTurno(clinicId, conversationId, context)),
      ];
    }

    const actor = await this.botUser(clinicId);
    const { id } = await this.patientsService.create(actor, {
      firstName: context.firstName ?? "Sin nombre",
      lastName: context.lastName ?? "Sin apellido",
      docType: "DNI",
      docNumber: dni,
      gender: "sin_dato",
      mobile: `+${phone}`,
      isActive: true,
    } as never);

    await this.db
      .update(botConversations)
      .set({ patientId: id, updatedAt: new Date() })
      .where(eq(botConversations.id, conversationId));

    return [
      "Listo, ya te tengo registrado.",
      ...(await this.empezarTurno(clinicId, conversationId, context)),
    ];
  }

  /* --- Sacar un turno -------------------------------------------------- */

  private async empezarTurno(
    clinicId: string,
    conversationId: string,
    context: BotContext,
  ): Promise<string[]> {
    const disponibles = await this.db
      .select({ id: practices.id, name: practices.name, durationMin: practices.defaultDurationMin })
      .from(practices)
      .where(and(eq(practices.clinicId, clinicId), eq(practices.isActive, true)))
      .orderBy(asc(practices.name))
      .limit(6);

    if (disponibles.length === 0) {
      return this.ofrecerHorarios(clinicId, conversationId, { ...context, durationMin: 30 });
    }

    await this.setState(conversationId, "turno_practica", context);
    const lista = disponibles.map((practice, i) => `${i + 1}. ${practice.name}`).join("\n");
    return [`¿Que necesitás?\n${lista}\n\nSi no sabés, poné 1 y lo vemos en el consultorio.`];
  }

  private async enPractica(
    clinicId: string,
    conversationId: string,
    text: string,
    context: BotContext,
  ): Promise<string[]> {
    const disponibles = await this.db
      .select({ id: practices.id, name: practices.name, durationMin: practices.defaultDurationMin })
      .from(practices)
      .where(and(eq(practices.clinicId, clinicId), eq(practices.isActive, true)))
      .orderBy(asc(practices.name))
      .limit(6);

    const indice = Number(text.replace(/\D/g, "")) - 1;
    const elegida = disponibles[indice];
    if (!elegida) {
      return this.noEntendi(
        conversationId,
        "turno_practica",
        context,
        `Elegí una opcion del 1 al ${disponibles.length}, o escribí *menu* para volver.`,
      );
    }

    return this.ofrecerHorarios(clinicId, conversationId, {
      ...context,
      practiceId: elegida.id,
      practiceName: elegida.name,
      durationMin: elegida.durationMin ?? 30,
    });
  }

  private async ofrecerHorarios(
    clinicId: string,
    conversationId: string,
    context: BotContext,
  ): Promise<string[]> {
    const slots = await this.schedule.findSlots(clinicId, {
      durationMin: context.durationMin ?? 30,
      days: 14,
      limit: 5,
    });

    if (slots.length === 0) {
      await this.setState(conversationId, "menu", {});
      return [
        "No me quedan horarios libres en los proximos dias. Escribí *4* y te contesta alguien del consultorio.",
      ];
    }

    await this.setState(conversationId, "turno_horario", { ...context, slots });
    const lista = slots
      .map((slot, i) => `${i + 1}. ${fechaLarga(slot.startsAt)} con ${slot.professionalName}`)
      .join("\n");

    return [`Tengo estos horarios:\n${lista}\n\nRespondé con el numero que te sirva.`];
  }

  private async enHorario(
    conversationId: string,
    text: string,
    context: BotContext,
  ): Promise<string[]> {
    const slots = context.slots ?? [];
    const indice = Number(text.replace(/\D/g, "")) - 1;
    const elegido = slots[indice];

    if (!elegido) {
      return this.noEntendi(
        conversationId,
        "turno_horario",
        context,
        `Elegí una opcion del 1 al ${slots.length}, o escribí *menu* para volver.`,
      );
    }

    await this.setState(conversationId, "turno_confirmar", { ...context, chosen: elegido, misses: 0 });
    return [
      `Te reservo el ${fechaLarga(elegido.startsAt)} con ${elegido.professionalName} en ${elegido.locationName}.\n\nRespondé *SI* para confirmar o *menu* para volver.`,
    ];
  }

  private async enConfirmar(
    clinicId: string,
    conversationId: string,
    patientId: string | null,
    text: string,
    context: BotContext,
  ): Promise<string[]> {
    const limpio = normalizar(text);
    if (!/^(si|s|dale|confirmo|confirmar|ok|listo)$/.test(limpio)) {
      return this.noEntendi(
        conversationId,
        "turno_confirmar",
        context,
        "Respondé *SI* para confirmar, o *menu* para volver al principio.",
      );
    }

    const slot = context.chosen;
    if (!slot || !patientId) {
      await this.setState(conversationId, "menu", {});
      return ["Se me perdio el hilo. Empecemos de nuevo:", MENU];
    }

    const actor = await this.botUser(clinicId);
    const inicio = new Date(slot.startsAt);
    const pad = (value: number) => String(value).padStart(2, "0");

    try {
      // Si esta reprogramando, primero libera el anterior.
      if (context.movingAppointmentId) {
        await this.appointmentsService.changeStatus(
          actor,
          context.movingAppointmentId,
          "cancelado",
          "Reprogramado por el paciente desde WhatsApp",
        );
      }

      await this.appointmentsService.save(actor, {
        patientId,
        professionalId: slot.professionalId,
        locationId: slot.locationId,
        chairId: slot.chairId,
        practiceId: context.practiceId ?? null,
        date: `${inicio.getFullYear()}-${pad(inicio.getMonth() + 1)}-${pad(inicio.getDate())}`,
        time: `${pad(inicio.getHours())}:${pad(inicio.getMinutes())}`,
        durationMin: context.durationMin ?? 30,
        status: "programado",
        reason: context.practiceName ?? undefined,
        notes: "Agendado por el paciente desde WhatsApp",
        isFirstVisit: false,
        sendReminder: true,
        isOverbook: false,
        force: false,
      } as never);
    } catch (error) {
      this.logger.warn(`No pudimos agendar desde el bot: ${String(error)}`);
      await this.setState(conversationId, "menu", {});
      return [
        "Justo me lo tomaron. Probemos de nuevo:",
        MENU,
      ];
    }

    await this.setState(conversationId, "menu", {});
    return [
      `Listo. Te espero el ${fechaLarga(slot.startsAt)} en ${slot.locationName}.`,
      "Si necesitás cambiarlo, escribí *menu*.",
    ];
  }

  /* --- Reprogramar ------------------------------------------------------ */

  private async proximosTurnos(clinicId: string, patientId: string) {
    return this.db
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        durationMin: appointments.durationMin,
        practiceId: appointments.practiceId,
      })
      .from(appointments)
      .where(
        and(
          eq(appointments.clinicId, clinicId),
          eq(appointments.patientId, patientId),
          inArray(appointments.status, ACTIVE_STATUSES),
          gte(appointments.startsAt, new Date()),
        ),
      )
      .orderBy(asc(appointments.startsAt))
      .limit(5);
  }

  private async listarTurnos(clinicId: string, patientId: string): Promise<string[]> {
    const turnos = await this.proximosTurnos(clinicId, patientId);
    if (turnos.length === 0) return ["No tenés turnos agendados. Escribí *1* si querés sacar uno."];

    const lista = turnos.map((turno) => `· ${fechaLarga(turno.startsAt.toISOString())}`).join("\n");
    return [`Tus proximos turnos:\n${lista}`];
  }

  private async empezarReprogramar(
    clinicId: string,
    conversationId: string,
    patientId: string,
  ): Promise<string[]> {
    const turnos = await this.proximosTurnos(clinicId, patientId);
    if (turnos.length === 0) {
      return ["No tenés turnos para mover. Escribí *1* si querés sacar uno."];
    }

    await this.setState(conversationId, "reprogramar_cual", {
      slots: [],
    });

    const lista = turnos
      .map((turno, i) => `${i + 1}. ${fechaLarga(turno.startsAt.toISOString())}`)
      .join("\n");
    return [`¿Cual querés mover?\n${lista}`];
  }

  private async enReprogramar(
    clinicId: string,
    conversationId: string,
    patientId: string | null,
    text: string,
    context: BotContext,
  ): Promise<string[]> {
    if (!patientId) {
      await this.setState(conversationId, "menu", {});
      return [MENU];
    }

    const turnos = await this.proximosTurnos(clinicId, patientId);
    const indice = Number(text.replace(/\D/g, "")) - 1;
    const elegido = turnos[indice];

    if (!elegido) {
      return this.noEntendi(
        conversationId,
        "reprogramar_cual",
        context,
        `Elegí una opcion del 1 al ${turnos.length}, o escribí *menu* para volver.`,
      );
    }

    return this.ofrecerHorarios(clinicId, conversationId, {
      ...context,
      movingAppointmentId: elegido.id,
      durationMin: elegido.durationMin,
      practiceId: elegido.practiceId,
    });
  }

  /* ================================================================ */
  /* Lo que ve el consultorio                                          */
  /* ================================================================ */

  async status(clinicId: string): Promise<BotStatusDto> {
    const charlas = await this.db
      .select({
        id: botConversations.id,
        phone: botConversations.phone,
        patientId: botConversations.patientId,
        patientFirst: patients.firstName,
        patientLast: patients.lastName,
        state: botConversations.state,
        handoff: botConversations.handoff,
        lastInboundAt: botConversations.lastInboundAt,
        lastOutboundAt: botConversations.lastOutboundAt,
      })
      .from(botConversations)
      .leftJoin(patients, eq(patients.id, botConversations.patientId))
      .where(eq(botConversations.clinicId, clinicId))
      .orderBy(desc(botConversations.lastInboundAt))
      .limit(30);

    const ids = charlas.map((charla) => charla.id);
    const mensajes = ids.length
      ? await this.db
          .select()
          .from(botMessages)
          .where(inArray(botMessages.conversationId, ids))
          .orderBy(asc(botMessages.createdAt))
      : [];

    return {
      driver: this.driver.name,
      intentDriver: this.intent.name,
      enabled: this.enabled,
      conversations: charlas.map((charla) => ({
        id: charla.id,
        phone: charla.phone,
        patientId: charla.patientId,
        patientName: charla.patientLast ? `${charla.patientLast}, ${charla.patientFirst}` : null,
        state: charla.state as BotState,
        handoff: charla.handoff,
        lastInboundAt: charla.lastInboundAt?.toISOString() ?? null,
        lastOutboundAt: charla.lastOutboundAt?.toISOString() ?? null,
        messages: mensajes
          .filter((mensaje) => mensaje.conversationId === charla.id)
          .map((mensaje) => ({
            id: mensaje.id,
            direction: mensaje.direction,
            body: mensaje.body,
            state: mensaje.state as BotState | null,
            createdAt: mensaje.createdAt.toISOString(),
          })),
      })) satisfies BotConversationDto[],
    };
  }

  /** Recepcion toma la conversacion, o se la devuelve al bot. */
  async setHandoff(clinicId: string, id: string, handoff: boolean): Promise<void> {
    const [updated] = await this.db
      .update(botConversations)
      .set({
        handoff,
        state: handoff ? "derivado" : "menu",
        context: {},
        updatedAt: new Date(),
      })
      .where(and(eq(botConversations.id, id), eq(botConversations.clinicId, clinicId)))
      .returning({ id: botConversations.id });

    if (!updated) throw new NotFoundException("Esa conversacion no existe");
  }

  /** Un mensaje escrito a mano por alguien del consultorio. */
  async replyAsHuman(clinicId: string, id: string, text: string): Promise<void> {
    const charla = await this.db.query.botConversations.findFirst({
      where: and(eq(botConversations.id, id), eq(botConversations.clinicId, clinicId)),
    });
    if (!charla) throw new NotFoundException("Esa conversacion no existe");

    await this.log(charla.id, "saliente", text, charla.state as BotState);
    await this.db
      .update(botConversations)
      .set({ lastOutboundAt: new Date() })
      .where(eq(botConversations.id, charla.id));

    await this.driver
      .send({ to: charla.phone, body: text, template: null, language: "es_AR", params: [] })
      .catch((error) => this.logger.warn(`No salio el mensaje: ${String(error)}`));
  }
}
