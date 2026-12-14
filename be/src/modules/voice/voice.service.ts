import { HttpException, Inject, Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { and, asc, eq, sql } from "drizzle-orm";
import {
  FINDING_LABEL,
  FINDING_STATE_LABEL,
  MUTATING_INTENTS,
  SURFACE_FINDINGS,
  TOOTH_STATUS_LABEL,
  type OdontogramDto,
  type TreatmentPlanDto,
  type VoiceCommand,
  type VoiceRequestValues,
  type VoiceResult,
  type VoiceScene,
  type VoiceSpeakLine,
  type VoiceStatusValues,
  type VoiceView,
} from "../../contract";
import { DRIZZLE } from "../../database/database.module";
import type { Database } from "../../database/client";
import { clinics, patients, practices, toothStates } from "../../database/schema/index";
import type { RequestUser } from "../../common/types";
import { ConsentsService } from "../consents/consents.service";
import { FilesService } from "../files/files.service";
import { OdontogramService } from "../odontogram/odontogram.service";
import { RemindersService } from "../reminders/reminders.service";
import { TreatmentsService } from "../treatments/treatments.service";
import { PermissionsService } from "../permissions/permissions.service";
import type { PermissionLevel, PermissionModule } from "../../contract";
import { ConsentLinkService } from "./consent-link.service";
import { EDUCATION } from "./education";
import { interpretar } from "./parser";
import { conTildes, formatearPesos, limpiar } from "./spanish";
import { emptyScene, VoiceBus } from "./voice.bus";

type Ctx = { patientId: string | null; autoConfirm: boolean };

/** Resultado parcial de preparar un comando que escribe: listo para confirmar, o hay que aclarar. */
type Prepared =
  | { kind: "ready"; command: VoiceCommand; text: string }
  | { kind: "stop"; result: VoiceResult };

const TRANSLATE_FROM = "áéíóúüñ";
const TRANSLATE_TO = "aeiouun";

/** Columna en minuscula y sin tildes, para comparar con lo que viene de la voz. */
const plain = (column: unknown) => sql`translate(lower(${column}), ${TRANSLATE_FROM}, ${TRANSLATE_TO})`;

const sinTildes = (s: string) => limpiar(s);
const round2 = (n: number) => Math.round(n * 100) / 100;

const AYUDA =
  'Podés decir, por ejemplo: "atendemos a Diego Arrechea", "extracción de pieza 18", "caries en el 16 oclusal", ' +
  '"agregá un implante en la pieza 36 al presupuesto", "modificame el valor del implante a 950 mil", ' +
  '"aplicá 10 por ciento de descuento", "enviá el presupuesto por WhatsApp", "mostrá la radiografía", ' +
  '"leé cada pieza", "mostrale el video del implante" o "mandá el consentimiento".';

/** Que seccion y que nivel pide cada comando de voz. */
const VOICE_ACCESS: Partial<Record<VoiceCommand["intent"], [PermissionModule, PermissionLevel]>> = {
  abrir_paciente: ["pacientes", "ver"],
  odontograma_ver: ["odontograma", "ver"],
  leer_piezas: ["odontograma", "ver"],
  odontograma_pieza: ["odontograma", "editar"],
  presupuesto_ver: ["pacientes", "ver"],
  presupuesto_agregar: ["pacientes", "editar"],
  presupuesto_precio: ["pacientes", "editar"],
  presupuesto_descuento: ["pacientes", "editar"],
  presupuesto_enviar: ["pacientes", "editar"],
  radiografia_mostrar: ["imagenes", "ver"],
  consentimiento: ["pacientes", "editar"],
};

@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly config: ConfigService,
    private readonly bus: VoiceBus,
    private readonly odontogram: OdontogramService,
    private readonly treatments: TreatmentsService,
    private readonly consents: ConsentsService,
    private readonly files: FilesService,
    private readonly reminders: RemindersService,
    private readonly links: ConsentLinkService,
    private readonly permissions: PermissionsService,
  ) {}

  /* ================================================================ */
  /* Entrada                                                           */
  /* ================================================================ */

  currentScene(clinicId: string): VoiceScene {
    return this.bus.get(clinicId);
  }

  /** "Escuchando" / "procesando" que manda el micro, para que la TV lo muestre. */
  publishStatus(clinicId: string, values: VoiceStatusValues): void {
    this.bus.patch(clinicId, {
      status: values.status,
      ...(values.heard !== undefined ? { heard: values.heard } : {}),
      ...(values.highlight !== undefined ? { highlight: values.highlight } : {}),
      ...(values.step !== undefined ? { step: values.step } : {}),
    });
  }

  async command(user: RequestUser, request: VoiceRequestValues): Promise<VoiceResult> {
    const ctx: Ctx = {
      patientId: request.patientId ?? this.bus.get(user.clinicId).patient?.id ?? null,
      autoConfirm: request.autoConfirm,
    };

    // "Procesando" lo marca el servidor y no el navegador: si lo mandaba el
    // navegador en otro pedido, podia llegar despues del resultado y la TV
    // quedaba colgada en "Procesando".
    const looksLikeCommand = interpretar(request.text).intent !== "desconocido";
    if (looksLikeCommand) this.bus.patch(user.clinicId, { status: "processing", heard: request.text });

    try {
      const result = await this.handle(user, ctx, request);
      // Lo que no era un comando (charla de fondo en modo conversacion) no
      // cambia la TV.
      if (result.outcome === "ignored" && !looksLikeCommand) {
        return { ...result, scene: this.bus.get(user.clinicId) };
      }
      // La escena guarda lo que se escucho, para que la TV lo muestre.
      this.bus.set(user.clinicId, { ...result.scene, heard: request.text });
      return { ...result, scene: this.bus.get(user.clinicId) };
    } catch (error) {
      return this.failure(user, ctx, request.text, error);
    }
  }

  private async handle(user: RequestUser, ctx: Ctx, request: VoiceRequestValues): Promise<VoiceResult> {
    let command = interpretar(request.text);
    const pending = request.pending ?? null;

    switch (command.intent) {
      case "confirmar":
        if (!pending) return this.say(user, ctx, "ignored", "No hay nada para confirmar.");
        return this.execute(user, ctx, pending);

      case "cancelar":
        return this.say(user, ctx, "done", pending ? "Listo, lo cancelé. No se guardó nada." : "De acuerdo.");

      case "elegir": {
        const chosen = request.options?.[command.n - 1];
        if (!chosen) return this.say(user, ctx, "ignored", "No tengo esa opción. Decime el número de la lista.", { pending });
        command = chosen;
        break;
      }

      case "desconocido":
        if (pending) {
          return this.say(user, ctx, "ignored", "No te entendí. Decime sí para confirmar o no para cancelar.", { pending });
        }
        return this.say(user, ctx, "ignored", `No entendí "${request.text}". Decí "ayuda" para ver ejemplos.`);

      case "ayuda":
        return this.say(user, ctx, "done", AYUDA);

      default:
        break;
    }

    if (MUTATING_INTENTS.includes(command.intent)) {
      const prepared = await this.prepare(user, ctx, command);
      if (prepared.kind === "stop") return prepared.result;
      if (ctx.autoConfirm) return this.execute(user, ctx, prepared.command);

      return this.result(user, ctx, "confirm", `${prepared.text}. ¿Confirmás?`, {
        pending: prepared.command,
        status: "confirm",
      });
    }

    return this.execute(user, ctx, command);
  }

  /* ================================================================ */
  /* Preparar (comandos que escriben)                                  */
  /* ================================================================ */

  private async prepare(user: RequestUser, ctx: Ctx, command: VoiceCommand): Promise<Prepared> {
    await this.checkAccess(user, command);
    switch (command.intent) {
      case "odontograma_pieza": {
        const need = this.needPatient(user, ctx);
        if (need) return { kind: "stop", result: need };

        const caras = command.surfaces.length ? ` (${command.surfaces.join(" y ")})` : "";
        const text = command.status
          ? conTildes(`Marco la pieza ${command.tooth} como ${TOOTH_STATUS_LABEL[command.status].toLowerCase()}`)
          : conTildes(
              `Cargo ${FINDING_LABEL[command.finding!].toLowerCase()} en la pieza ${command.tooth}${caras}, estado ${FINDING_STATE_LABEL[command.state].toLowerCase()}`,
            );
        return { kind: "ready", command, text };
      }

      case "presupuesto_agregar": {
        const need = this.needPatient(user, ctx);
        if (need) return { kind: "stop", result: need };

        const found = command.practiceId
          ? await this.db.query.practices.findMany({
              where: and(eq(practices.id, command.practiceId), eq(practices.clinicId, user.clinicId)),
              limit: 1,
            })
          : await this.findPractices(user.clinicId, command.practiceQuery);

        if (found.length === 0) {
          return { kind: "stop", result: await this.say(user, ctx, "error", `No encuentro "${command.practiceQuery}" en el nomenclador.`, { status: "error" }) };
        }

        if (found.length > 1) {
          const options = found.slice(0, 5).map((p) => ({
            label: p.name,
            command: { ...command, practiceId: p.id } as VoiceCommand,
          }));
          return { kind: "stop", result: await this.clarify(user, ctx, `Hay varias prácticas. ¿Cuál?`, options) };
        }

        const practice = found[0]!;
        if (practice.requiresTooth && !command.tooth) {
          return {
            kind: "stop",
            result: await this.say(user, ctx, "error", `${practice.name} va sobre una pieza. Decime en cuál, por ejemplo "en la pieza 36".`, { status: "error" }),
          };
        }

        const price = await this.treatments.suggestPrice(user.clinicId, ctx.patientId!, practice.id);
        const donde = command.tooth ? ` en la pieza ${command.tooth}` : "";
        return {
          kind: "ready",
          command: { ...command, practiceId: practice.id },
          text: `Agrego ${practice.name}${donde} al presupuesto por ${formatearPesos(price.patientAmount)}`,
        };
      }

      case "presupuesto_precio": {
        const need = this.needPatient(user, ctx);
        if (need) return { kind: "stop", result: need };

        const plan = await this.currentPlan(user.clinicId, ctx.patientId!);
        if (!plan) return { kind: "stop", result: await this.say(user, ctx, "error", "No hay un presupuesto abierto para este paciente.", { status: "error" }) };

        const items = this.matchItems(plan, command.practiceQuery, command.itemId);
        if (items.length === 0) {
          return { kind: "stop", result: await this.say(user, ctx, "error", `No encuentro "${command.practiceQuery}" en el presupuesto.`, { status: "error" }) };
        }

        const names = items.map((i) => `${i.practiceName}${i.toothNumber ? ` pieza ${i.toothNumber}` : ""}`).join(" y ");
        return { kind: "ready", command, text: `Cambio el valor de ${names} a ${formatearPesos(command.amount)}` };
      }

      case "presupuesto_descuento": {
        const need = this.needPatient(user, ctx);
        if (need) return { kind: "stop", result: need };

        const plan = await this.currentPlan(user.clinicId, ctx.patientId!);
        if (!plan) return { kind: "stop", result: await this.say(user, ctx, "error", "No hay un presupuesto abierto para este paciente.", { status: "error" }) };

        return {
          kind: "ready",
          command,
          text: command.percent === 0 ? "Quito el descuento del presupuesto" : `Aplico ${command.percent}% de descuento al presupuesto`,
        };
      }

      case "presupuesto_enviar": {
        const need = this.needPatient(user, ctx);
        if (need) return { kind: "stop", result: need };

        const [patient, plan] = await Promise.all([
          this.loadPatient(user.clinicId, ctx.patientId!),
          this.currentPlan(user.clinicId, ctx.patientId!),
        ]);
        if (!plan) return { kind: "stop", result: await this.say(user, ctx, "error", "No hay un presupuesto para enviar.", { status: "error" }) };
        if (!patient?.mobile) {
          return { kind: "stop", result: await this.say(user, ctx, "error", `${patient?.firstName ?? "El paciente"} no tiene celular cargado en la ficha.`, { status: "error" }) };
        }
        return { kind: "ready", command, text: `Envío el presupuesto a ${patient.firstName} por WhatsApp (${patient.mobile})` };
      }

      case "consentimiento": {
        const need = this.needPatient(user, ctx);
        if (need) return { kind: "stop", result: need };

        const templates = (await this.consents.listTemplates(user.clinicId)).filter((t) => t.isActive);
        if (templates.length === 0) {
          return { kind: "stop", result: await this.say(user, ctx, "error", "No hay plantillas de consentimiento cargadas.", { status: "error" }) };
        }

        const topic = command.topic ? sinTildes(command.topic) : null;
        const matches = topic ? templates.filter((t) => sinTildes(`${t.title} ${t.code}`).includes(topic)) : templates;
        const pool = matches.length > 0 ? matches : templates;

        if (pool.length > 1) {
          const options = pool.slice(0, 5).map((t) => ({
            label: t.title,
            command: { intent: "consentimiento" as const, topic: t.title },
          }));
          return { kind: "stop", result: await this.clarify(user, ctx, "¿Qué consentimiento mando?", options) };
        }

        const template = pool[0]!;
        const patient = await this.loadPatient(user.clinicId, ctx.patientId!);
        return {
          kind: "ready",
          command: { intent: "consentimiento", topic: template.title },
          text: `Genero "${template.title}" y lo muestro con un código QR para que ${patient?.firstName ?? "el paciente"} lo firme desde su celular`,
        };
      }

      default:
        return { kind: "ready", command, text: command.intent };
    }
  }

  /* ================================================================ */
  /* Ejecutar                                                          */
  /* ================================================================ */

  private async execute(user: RequestUser, ctx: Ctx, command: VoiceCommand): Promise<VoiceResult> {
    await this.checkAccess(user, command);
    switch (command.intent) {
      case "inicio":
        this.bus.set(user.clinicId, emptyScene());
        return this.say(user, ctx, "done", "Listo, pantalla en inicio.", { patientId: null, view: "inicio", keepPatient: false });

      case "abrir_paciente":
        return this.openPatient(user, ctx, command.query);

      case "odontograma_ver": {
        const need = this.needPatient(user, ctx);
        if (need) return need;
        return this.result(user, ctx, "done", "Acá está el odontograma.", { view: "odontograma" });
      }

      case "odontograma_pieza":
        return this.saveTooth(user, ctx, command);

      case "presupuesto_ver": {
        const need = this.needPatient(user, ctx);
        if (need) return need;
        const plan = await this.currentPlan(user.clinicId, ctx.patientId!);
        if (!plan) return this.say(user, ctx, "error", "Este paciente no tiene un presupuesto abierto.", { status: "error" });
        return this.result(user, ctx, "done", `Presupuesto: ${formatearPesos(plan.patientAmount)}.`, { view: "presupuesto" });
      }

      case "presupuesto_agregar":
        return this.addToPlan(user, ctx, command);

      case "presupuesto_precio":
        return this.changePrice(user, ctx, command);

      case "presupuesto_descuento":
        return this.applyDiscount(user, ctx, command.percent);

      case "presupuesto_enviar":
        return this.sendPlan(user, ctx);

      case "radiografia_mostrar":
        return this.showRadiography(user, ctx, command.tooth);

      case "leer_piezas":
        return this.readTeeth(user, ctx);

      case "educacion":
        return this.explain(user, ctx, command.topic);

      case "consentimiento":
        return this.sendConsent(user, ctx, command.topic);

      default:
        return this.say(user, ctx, "ignored", "No entendí ese comando.");
    }
  }

  /* ---------------------------------------------------------------- */
  /* Paciente                                                          */
  /* ---------------------------------------------------------------- */

  private async openPatient(user: RequestUser, ctx: Ctx, query: string): Promise<VoiceResult> {
    const tokens = sinTildes(query).split(" ").filter((t) => t.length >= 2);
    if (tokens.length === 0) return this.say(user, ctx, "error", "No entendí el nombre del paciente.", { status: "error" });

    const rows = await this.db
      .select({
        id: patients.id,
        firstName: patients.firstName,
        lastName: patients.lastName,
        docNumber: patients.docNumber,
      })
      .from(patients)
      .where(
        and(
          eq(patients.clinicId, user.clinicId),
          eq(patients.isActive, true),
          ...tokens.map(
            (token) =>
              sql`(${plain(sql`${patients.firstName} || ' ' || ${patients.lastName}`)} like ${`%${token}%`} or ${patients.docNumber} like ${`%${token}%`})`,
          ),
        ),
      )
      .orderBy(asc(patients.lastName))
      .limit(5);

    if (rows.length === 0) return this.say(user, ctx, "error", `No encontré a "${query}" entre los pacientes.`, { status: "error" });

    if (rows.length > 1) {
      const options = rows.map((p) => ({
        label: `${p.lastName}, ${p.firstName}${p.docNumber ? ` · ${p.docNumber}` : ""}`,
        // Por documento si lo tiene: el nombre solo puede repetirse.
        command: { intent: "abrir_paciente" as const, query: p.docNumber ?? `${p.firstName} ${p.lastName}` },
      }));
      return this.clarify(user, ctx, "Encontré más de un paciente. ¿Cuál?", options);
    }

    const patient = rows[0]!;
    const next = { ...ctx, patientId: patient.id };
    return this.result(user, next, "done", `Listo, atendemos a ${patient.firstName} ${patient.lastName}.`, {
      view: "odontograma",
    });
  }

  private needPatient(user: RequestUser, ctx: Ctx): VoiceResult | null {
    if (ctx.patientId) return null;
    const scene = { ...this.bus.get(user.clinicId), status: "error" as const, message: "Primero decime qué paciente estamos atendiendo." };
    return {
      outcome: "error",
      reply: scene.message,
      pending: null,
      options: null,
      patientId: null,
      speak: [],
      scene,
    };
  }

  private async loadPatient(clinicId: string, patientId: string) {
    return this.db.query.patients.findFirst({
      where: and(eq(patients.id, patientId), eq(patients.clinicId, clinicId)),
      columns: { id: true, firstName: true, lastName: true, mobile: true, phone: true },
    });
  }

  /* ---------------------------------------------------------------- */
  /* Odontograma                                                       */
  /* ---------------------------------------------------------------- */

  private async saveTooth(
    user: RequestUser,
    ctx: Ctx,
    command: Extract<VoiceCommand, { intent: "odontograma_pieza" }>,
  ): Promise<VoiceResult> {
    const patientId = ctx.patientId!;

    if (command.status) {
      const current = await this.db.query.toothStates.findFirst({
        where: and(eq(toothStates.patientId, patientId), eq(toothStates.toothNumber, command.tooth)),
      });

      await this.odontogram.setToothState(user, patientId, command.tooth, {
        status: command.status,
        dentition: command.tooth >= 51 ? "temporaria" : "permanente",
        mobility: current?.mobility ?? 0,
        notes: current?.notes ?? undefined,
      });

      return this.result(user, ctx, "done", conTildes(`Listo, la pieza ${command.tooth} quedó como ${TOOTH_STATUS_LABEL[command.status].toLowerCase()}.`), {
        view: "odontograma",
        highlight: [command.tooth],
        status: "saved",
      });
    }

    const finding = command.finding!;
    const surfaces = SURFACE_FINDINGS.includes(finding) ? command.surfaces : [];

    // Decirlo dos veces no tiene que cargarlo dos veces.
    const existing = await this.odontogram.findings(user.clinicId, patientId);
    const repeated = existing.some(
      (f) =>
        f.toothNumber === command.tooth &&
        f.finding === finding &&
        f.state === command.state &&
        [...(f.surfaces ?? [])].sort().join() === [...surfaces].sort().join(),
    );

    if (!repeated) {
      await this.odontogram.addFinding(user, patientId, {
        toothNumber: command.tooth,
        finding,
        state: command.state,
        surfaces,
      });
    }

    const caras = surfaces.length ? ` (${surfaces.join(" y ")})` : "";
    const detalle = conTildes(
      `${FINDING_LABEL[finding]} en la pieza ${command.tooth}${caras}, estado ${FINDING_STATE_LABEL[command.state].toLowerCase()}`,
    );
    return this.result(
      user,
      ctx,
      "done",
      repeated ? `Eso ya estaba cargado: ${detalle}.` : `Guardado: ${detalle}.`,
      { view: "odontograma", highlight: [command.tooth], status: "saved" },
    );
  }

  private async readTeeth(user: RequestUser, ctx: Ctx): Promise<VoiceResult> {
    const need = this.needPatient(user, ctx);
    if (need) return need;

    const data = await this.odontogram.get(user.clinicId, ctx.patientId!);
    const lines: VoiceSpeakLine[] = [];

    const numbers = new Set<number>([
      ...data.teeth.filter((t) => t.status !== "presente").map((t) => t.toothNumber),
      ...data.findings.filter((f) => f.state !== "anulado").map((f) => f.toothNumber),
    ]);

    for (const tooth of [...numbers].sort((a, b) => a - b)) {
      const parts: string[] = [];
      const state = data.teeth.find((t) => t.toothNumber === tooth);
      if (state && state.status !== "presente") parts.push(TOOTH_STATUS_LABEL[state.status].toLowerCase());
      for (const f of data.findings.filter((x) => x.toothNumber === tooth && x.state !== "anulado")) {
        const caras = f.surfaces?.length ? ` ${f.surfaces.join(" y ")}` : "";
        parts.push(`${FINDING_LABEL[f.finding].toLowerCase()}${caras}, ${FINDING_STATE_LABEL[f.state].toLowerCase()}`);
      }
      lines.push({ text: conTildes(`Pieza ${tooth}: ${parts.join("; ")}.`), tooth });
    }

    if (lines.length === 0) {
      return this.result(user, ctx, "done", "El odontograma no tiene hallazgos cargados.", { view: "odontograma" });
    }

    return this.result(user, ctx, "done", `Leo las ${lines.length} piezas con hallazgos cargados en el odontograma.`, {
      view: "odontograma",
      speak: lines,
    });
  }

  /* ---------------------------------------------------------------- */
  /* Presupuesto                                                       */
  /* ---------------------------------------------------------------- */

  /** El presupuesto vigente: el mas nuevo que no este cancelado ni completado. */
  private async currentPlan(clinicId: string, patientId: string): Promise<(TreatmentPlanDto & { discountPercent: number }) | null> {
    const plans = await this.treatments.listPlans(clinicId, patientId);
    const open = plans.find((p) => p.status !== "cancelado" && p.status !== "completado");
    if (!open) return null;

    const plan = await this.treatments.getPlan(clinicId, open.id);
    return { ...plan, discountPercent: discountOf(plan) };
  }

  private matchItems(plan: TreatmentPlanDto, query: string, itemId?: string) {
    const live = plan.items.filter((i) => i.status !== "cancelado" && i.status !== "realizado");
    if (itemId) return live.filter((i) => i.id === itemId);
    const tokens = sinTildes(query).split(" ").filter((t) => t.length >= 3);
    if (tokens.length === 0) return [];
    return live.filter((i) => tokens.every((t) => sinTildes(i.practiceName).includes(t)));
  }

  private async findPractices(clinicId: string, query: string) {
    const tokens = sinTildes(query).split(" ").filter((t) => t.length >= 3);
    if (tokens.length === 0) return [];

    const rows = await this.db
      .select()
      .from(practices)
      .where(
        and(
          eq(practices.clinicId, clinicId),
          eq(practices.isActive, true),
          ...tokens.map((token) => sql`${plain(practices.name)} like ${`%${token}%`}`),
        ),
      )
      .limit(12);

    // Si una coincide exacto con lo que se dijo, es esa.
    const exact = rows.filter((r) => sinTildes(r.name) === sinTildes(query));
    if (exact.length === 1) return exact;
    return rows.sort((a, b) => a.name.length - b.name.length);
  }

  private async addToPlan(
    user: RequestUser,
    ctx: Ctx,
    command: Extract<VoiceCommand, { intent: "presupuesto_agregar" }>,
  ): Promise<VoiceResult> {
    const need = this.needPatient(user, ctx);
    if (need) return need;
    const patientId = ctx.patientId!;

    // Una confirmacion ya trae la practica resuelta; si no, se resuelve aca.
    const prepared = command.practiceId ? { kind: "ready" as const, command, text: "" } : await this.prepare(user, ctx, command);
    if (prepared.kind === "stop") return prepared.result;
    const resolved = prepared.command as typeof command;

    const practiceId = resolved.practiceId!;
    const price = await this.treatments.suggestPrice(user.clinicId, patientId, practiceId);

    let plan = await this.currentPlan(user.clinicId, patientId);
    if (!plan) {
      const created = await this.treatments.createPlan(user, patientId, { name: "Plan de tratamiento" });
      const fresh = await this.treatments.getPlan(user.clinicId, created.id);
      plan = { ...fresh, discountPercent: 0 };
    }

    await this.treatments.addItem(user, plan.id, {
      practiceId,
      toothNumber: resolved.tooth,
      quantity: 1,
      unitPrice: price.unitPrice,
      coveredAmount: price.coveredAmount,
      patientAmount: price.patientAmount,
    });

    // Si el presupuesto ya tiene un descuento, la linea nueva lo respeta.
    if (plan.discountPercent > 0) await this.applyDiscountToPlan(user, plan.id, plan.discountPercent);

    const practice = await this.db.query.practices.findFirst({ where: eq(practices.id, practiceId), columns: { name: true } });
    const donde = resolved.tooth ? ` en la pieza ${resolved.tooth}` : "";
    return this.result(user, ctx, "done", `Agregué ${practice?.name ?? "la práctica"}${donde} al presupuesto.`, {
      view: "presupuesto",
      highlight: resolved.tooth ? [resolved.tooth] : [],
      status: "saved",
    });
  }

  private async changePrice(
    user: RequestUser,
    ctx: Ctx,
    command: Extract<VoiceCommand, { intent: "presupuesto_precio" }>,
  ): Promise<VoiceResult> {
    const need = this.needPatient(user, ctx);
    if (need) return need;

    const plan = await this.currentPlan(user.clinicId, ctx.patientId!);
    if (!plan) return this.say(user, ctx, "error", "No hay un presupuesto abierto para este paciente.", { status: "error" });

    const items = this.matchItems(plan, command.practiceQuery, command.itemId);
    if (items.length === 0) return this.say(user, ctx, "error", `No encuentro "${command.practiceQuery}" en el presupuesto.`, { status: "error" });

    const factor = 1 - plan.discountPercent / 100;
    for (const item of items) {
      const list = Math.max(command.amount * item.quantity - item.coveredAmount, 0);
      await this.treatments.updateItem(user, item.id, {
        unitPrice: command.amount,
        patientAmount: round2(list * factor),
      });
    }

    const nombres = items.map((i) => i.practiceName).join(" y ");
    return this.result(user, ctx, "done", `Listo: ${nombres} ahora cuesta ${formatearPesos(command.amount)}.`, {
      view: "presupuesto",
      highlight: items.flatMap((i) => (i.toothNumber ? [i.toothNumber] : [])),
      status: "saved",
    });
  }

  private async applyDiscountToPlan(user: RequestUser, planId: string, percent: number): Promise<void> {
    const plan = await this.treatments.getPlan(user.clinicId, planId);
    const factor = 1 - percent / 100;

    // Solo lo que todavia no se hizo: lo realizado ya genero un cargo en la cuenta.
    for (const item of plan.items.filter((i) => i.status === "pendiente" || i.status === "autorizado")) {
      const list = Math.max(item.unitPrice * item.quantity - item.coveredAmount, 0);
      await this.treatments.updateItem(user, item.id, { patientAmount: round2(list * factor) });
    }
  }

  private async applyDiscount(user: RequestUser, ctx: Ctx, percent: number): Promise<VoiceResult> {
    const need = this.needPatient(user, ctx);
    if (need) return need;

    const plan = await this.currentPlan(user.clinicId, ctx.patientId!);
    if (!plan) return this.say(user, ctx, "error", "No hay un presupuesto abierto para este paciente.", { status: "error" });

    await this.applyDiscountToPlan(user, plan.id, percent);

    const after = await this.currentPlan(user.clinicId, ctx.patientId!);
    const total = after ? formatearPesos(after.patientAmount) : "";
    return this.result(
      user,
      ctx,
      "done",
      percent === 0 ? `Quité el descuento. Total ${total}.` : `Apliqué ${percent}% de descuento. Total ${total}.`,
      { view: "presupuesto", status: "saved" },
    );
  }

  private async sendPlan(user: RequestUser, ctx: Ctx): Promise<VoiceResult> {
    const need = this.needPatient(user, ctx);
    if (need) return need;

    const [patient, plan, clinic] = await Promise.all([
      this.loadPatient(user.clinicId, ctx.patientId!),
      this.currentPlan(user.clinicId, ctx.patientId!),
      this.db.query.clinics.findFirst({ where: eq(clinics.id, user.clinicId), columns: { name: true } }),
    ]);
    if (!plan) return this.say(user, ctx, "error", "No hay un presupuesto para enviar.", { status: "error" });
    if (!patient?.mobile) return this.say(user, ctx, "error", "El paciente no tiene celular cargado en la ficha.", { status: "error" });

    const lines = plan.items
      .filter((i) => i.status !== "cancelado")
      .map((i) => `• ${i.practiceName}${i.toothNumber ? ` (pieza ${i.toothNumber})` : ""}: ${formatearPesos(i.patientAmount)}`);

    const body = [
      `Hola ${patient.firstName}, te enviamos tu presupuesto de ${clinic?.name ?? "el consultorio"}:`,
      "",
      ...lines,
      "",
      plan.discountPercent > 0 ? `Incluye ${plan.discountPercent}% de descuento.` : null,
      `Total: ${formatearPesos(plan.patientAmount)}`,
      "",
      "Ante cualquier duda, respondé este mensaje.",
    ]
      .filter((line) => line !== null)
      .join("\n");

    try {
      const sent = await this.reminders.sendText(patient.mobile, body);

      if (plan.status === "borrador") await this.treatments.updatePlan(user, plan.id, { status: "presentado" });

      const scene = await this.buildScene(user, ctx.patientId, "whatsapp", {
        whatsapp: { to: patient.mobile, what: "Presupuesto", simulated: sent.simulated, sentAt: new Date().toISOString() },
        status: "saved",
        message: `Presupuesto enviado a ${patient.firstName} por WhatsApp.`,
      });
      return {
        outcome: "done",
        reply: sent.simulated
          ? `Presupuesto enviado a ${patient.firstName}. Ojo: WhatsApp está en modo simulado, no salió ningún mensaje real.`
          : `Presupuesto enviado a ${patient.firstName} por WhatsApp.`,
        pending: null,
        options: null,
        patientId: ctx.patientId,
        speak: [],
        scene,
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.warn(`No se pudo enviar el presupuesto por WhatsApp: ${String(error)}`);
      return this.say(
        user,
        ctx,
        "error",
        "WhatsApp no dejó enviar el mensaje. Fuera de las 24 horas desde que el paciente escribió, hace falta una plantilla aprobada.",
        { status: "error" },
      );
    }
  }

  /* ---------------------------------------------------------------- */
  /* Estudios, explicaciones y consentimiento                          */
  /* ---------------------------------------------------------------- */

  private async showRadiography(user: RequestUser, ctx: Ctx, tooth: number | null): Promise<VoiceResult> {
    const need = this.needPatient(user, ctx);
    if (need) return need;

    const all = await this.files.list(user.clinicId, ctx.patientId!, 50);
    const studies = all.filter((f) => f.isImage && (f.kind.startsWith("rx_") || f.kind === "cbct"));
    if (studies.length === 0) {
      return this.say(user, ctx, "error", "Este paciente no tiene radiografías cargadas.", { status: "error" });
    }

    const byTooth = tooth ? studies.filter((f) => f.toothNumbers?.includes(tooth)) : [];
    const pool = byTooth.length > 0 ? byTooth : studies;
    const chosen = [...pool].sort((a, b) => (b.takenAt ?? b.createdAt).localeCompare(a.takenAt ?? a.createdAt))[0]!;

    return this.result(user, ctx, "done", `Acá está ${chosen.title ?? "la radiografía"}.`, {
      view: "radiografia",
      highlight: tooth ? [tooth] : [],
      radiography: { fileId: chosen.id, title: chosen.title ?? "Radiografía", kind: chosen.kind, takenAt: chosen.takenAt },
    });
  }

  private async explain(user: RequestUser, ctx: Ctx, topic: keyof typeof EDUCATION): Promise<VoiceResult> {
    const content = EDUCATION[topic];
    const speak: VoiceSpeakLine[] = content.steps.map((s, step) => ({ text: `${s.title}. ${s.text}`, step }));

    return this.result(user, ctx, "done", content.title, {
      view: "educacion",
      education: { topic, title: content.title, steps: content.steps },
      speak,
      step: 0,
    });
  }

  private async sendConsent(user: RequestUser, ctx: Ctx, topic: string | null): Promise<VoiceResult> {
    const need = this.needPatient(user, ctx);
    if (need) return need;
    const patientId = ctx.patientId!;

    const templates = (await this.consents.listTemplates(user.clinicId)).filter((t) => t.isActive);
    const wanted = topic ? sinTildes(topic) : null;
    const template =
      templates.find((t) => wanted && sinTildes(t.title) === wanted) ??
      templates.find((t) => wanted && sinTildes(`${t.title} ${t.code}`).includes(wanted)) ??
      (templates.length === 1 ? templates[0] : undefined);
    if (!template) return this.say(user, ctx, "error", "No encontré esa plantilla de consentimiento.", { status: "error" });

    const plan = await this.currentPlan(user.clinicId, patientId);
    const consent = await this.consents.create(user, patientId, {
      templateId: template.id,
      treatmentPlanId: plan?.id,
    });

    const link = await this.links.issue(user.clinicId, consent.id);

    const warn = /localhost|127\.0\.0\.1/.test(link.url)
      ? " Ojo: el QR apunta a localhost y el celular del paciente no va a poder abrirlo. Configurá PUBLIC_APP_URL con la IP de esta PC en la red."
      : "";

    const scene = await this.buildScene(user, patientId, "consentimiento", {
      consent: { id: consent.id, title: consent.title, signUrl: link.url, expiresAt: link.expiresAt, signed: false },
      status: "saved",
      message: "Escaneá el código con tu celular para leer y firmar el consentimiento.",
    });

    return {
      outcome: "done",
      reply: `Consentimiento listo. Que escanee el código QR de la pantalla para firmar.${warn}`,
      pending: null,
      options: null,
      patientId,
      speak: [],
      scene,
    };
  }

  /* ================================================================ */
  /* Armado de respuestas y escena                                     */
  /* ================================================================ */

  private async buildScene(
    user: RequestUser,
    patientId: string | null,
    view: VoiceView,
    extra: Partial<VoiceScene> = {},
  ): Promise<VoiceScene> {
    const scene: VoiceScene = { ...emptyScene(), view, ...extra };

    if (patientId) {
      const patient = await this.loadPatient(user.clinicId, patientId);
      if (patient) {
        scene.patient = { id: patient.id, name: `${patient.firstName} ${patient.lastName}`, mobile: patient.mobile };
      }

      let odontogram: OdontogramDto | null = null;
      if (view === "odontograma") odontogram = await this.odontogram.get(user.clinicId, patientId);
      scene.odontogram = odontogram;

      if (view === "presupuesto") scene.plan = await this.currentPlan(user.clinicId, patientId);
    }

    return scene;
  }

  private async result(
    user: RequestUser,
    ctx: Ctx,
    outcome: VoiceResult["outcome"],
    reply: string,
    options: {
      view?: VoiceView;
      status?: VoiceScene["status"];
      highlight?: number[];
      step?: number | null;
      speak?: VoiceSpeakLine[];
      pending?: VoiceCommand | null;
      radiography?: VoiceScene["radiography"];
      education?: VoiceScene["education"];
    } = {},
  ): Promise<VoiceResult> {
    const previous = this.bus.get(user.clinicId);
    const view = options.view ?? previous.view;

    const scene = await this.buildScene(user, ctx.patientId, view, {
      status: options.status ?? (outcome === "error" ? "error" : outcome === "confirm" ? "confirm" : "saved"),
      message: reply,
      highlight: options.highlight ?? [],
      step: options.step ?? null,
      radiography: options.radiography ?? null,
      education: options.education ?? null,
      // Mantiene el consentimiento a la vista mientras no se cambie de pantalla.
      consent: view === "consentimiento" ? previous.consent : null,
      whatsapp: view === "whatsapp" ? previous.whatsapp : null,
    });

    return {
      outcome,
      reply,
      pending: options.pending ?? null,
      options: null,
      patientId: ctx.patientId,
      speak: options.speak ?? [],
      scene,
    };
  }

  /** Una respuesta sin cambiar lo que hay en pantalla. */
  private async say(
    user: RequestUser,
    ctx: Ctx,
    outcome: VoiceResult["outcome"],
    reply: string,
    options: { status?: VoiceScene["status"]; pending?: VoiceCommand | null; patientId?: string | null; view?: VoiceView; keepPatient?: boolean } = {},
  ): Promise<VoiceResult> {
    const previous = this.bus.get(user.clinicId);
    const scene: VoiceScene = {
      ...previous,
      ...(options.view ? { view: options.view } : {}),
      status: options.status ?? (outcome === "error" ? "error" : "idle"),
      message: reply,
    };

    return {
      outcome,
      reply,
      pending: options.pending ?? null,
      options: null,
      patientId: options.patientId !== undefined ? options.patientId : ctx.patientId,
      speak: [],
      scene,
    };
  }

  private async clarify(
    user: RequestUser,
    ctx: Ctx,
    question: string,
    options: { label: string; command: VoiceCommand }[],
  ): Promise<VoiceResult> {
    const lista = options.map((o, i) => `${i + 1}. ${o.label}`).join(". ");
    const base = await this.say(user, ctx, "clarify", `${question} ${lista}`, { status: "confirm" });
    return { ...base, options };
  }

  /**
   * La voz no saltea Roles y permisos: dictar algo pide el mismo permiso que
   * hacerlo con el mouse en esa seccion.
   */
  private async checkAccess(user: RequestUser, command: VoiceCommand): Promise<void> {
    const need = VOICE_ACCESS[command.intent];
    if (need) await this.permissions.assert(user, need[0], need[1]);
  }

  private async failure(user: RequestUser, ctx: Ctx, heard: string, error: unknown): Promise<VoiceResult> {
    const message =
      error instanceof HttpException
        ? error.message
        : "Tuve un problema al hacer eso. No se guardó nada; probá de nuevo.";
    if (!(error instanceof HttpException)) this.logger.error(`Comando de voz fallido: ${String(error)}`);

    const result = await this.say(user, ctx, "error", message, { status: "error" });
    this.bus.set(user.clinicId, { ...result.scene, heard });
    return result;
  }
}

/** Porcentaje de descuento que ya tiene el presupuesto, deducido de los importes. */
function discountOf(plan: TreatmentPlanDto): number {
  let list = 0;
  let patient = 0;
  for (const item of plan.items) {
    if (item.status === "cancelado") continue;
    list += Math.max(item.unitPrice * item.quantity - item.coveredAmount, 0);
    patient += item.patientAmount;
  }
  if (list <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((1 - patient / list) * 100)));
}
