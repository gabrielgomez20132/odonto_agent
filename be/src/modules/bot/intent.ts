import { Logger } from "@nestjs/common";

/**
 * Lo que el paciente quiere hacer. El resto de la charla es un menu
 * deterministico: la interpretacion libre se usa solo para el primer mensaje.
 */
export type BotIntent =
  | "sacar_turno"
  | "reprogramar"
  | "mis_turnos"
  | "hablar_con_alguien"
  | "saludo"
  | "desconocido";

export interface IntentDriver {
  readonly name: "reglas" | "ia";
  detect(text: string): Promise<BotIntent>;
}

/** Saca tildes y deja todo en minuscula, para comparar sin sorpresas. */
export function normalizar(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

const REGLAS: { intent: BotIntent; patrones: RegExp[] }[] = [
  {
    intent: "hablar_con_alguien",
    patrones: [
      /\bhablar con (alguien|una persona|un humano|recepcion)\b/,
      /\b(operador|humano|persona real)\b/,
      /\bme atiende alguien\b/,
    ],
  },
  {
    intent: "reprogramar",
    patrones: [
      /\b(reprogramar|reprograma|cambiar|mover|correr|pasar)\b.*\b(turno|cita|hora)\b/,
      /\b(turno|cita)\b.*\b(reprogramar|cambiar|mover|correr|otro dia|otro horario)\b/,
    ],
  },
  {
    intent: "mis_turnos",
    patrones: [
      /\b(cuando|que dia|a que hora)\b.*\b(turno|cita)\b/,
      /\bmis? (turnos?|citas?)\b/,
      /\b(tengo|tenia)\b.*\bturno\b/,
      /\bconsultar\b.*\bturno\b/,
    ],
  },
  {
    intent: "sacar_turno",
    patrones: [
      /\b(sacar|pedir|reservar|agendar|necesito|queria|quiero|quisiera|dar)\b.*\b(turno|cita|hora)\b/,
      /\bturno\b/,
      /\bcita\b/,
    ],
  },
  {
    intent: "saludo",
    patrones: [/^(hola|buenas|buen dia|buenas tardes|buenas noches|hey|holis)\b/],
  },
];

/**
 * Por defecto: sin costo, sin clave y sin depender de nadie. Alcanza para lo
 * que la gente escribe de verdad al pedir un turno.
 */
export class RuleIntentDriver implements IntentDriver {
  readonly name = "reglas" as const;

  async detect(text: string): Promise<BotIntent> {
    const limpio = normalizar(text);
    for (const regla of REGLAS) {
      if (regla.patrones.some((patron) => patron.test(limpio))) return regla.intent;
    }
    return "desconocido";
  }
}

const INTENTS: BotIntent[] = [
  "sacar_turno",
  "reprogramar",
  "mis_turnos",
  "hablar_con_alguien",
  "saludo",
  "desconocido",
];

/**
 * Clasificador con un modelo. Solo devuelve una etiqueta de la lista: no
 * escribe la respuesta al paciente ni decide nada mas. Si falla o tarda, se
 * cae a las reglas, porque un turno no se pierde por un timeout.
 */
export class AiIntentDriver implements IntentDriver {
  readonly name = "ia" as const;
  private readonly logger = new Logger("BotIntentIA");
  private readonly fallback = new RuleIntentDriver();

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly baseUrl: string,
  ) {}

  async detect(text: string): Promise<BotIntent> {
    const prompt = [
      "Sos un clasificador de intenciones de un consultorio odontologico.",
      `Respondé UNA sola palabra de esta lista: ${INTENTS.join(", ")}.`,
      "No expliques nada. Si no encaja en ninguna, respondé desconocido.",
      `Mensaje del paciente: """${text.slice(0, 500)}"""`,
    ].join("\n");

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);

      const response = await fetch(`${this.baseUrl}/v1/messages`, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          "x-api-key": this.apiKey,
          "anthropic-version": "2023-06-01",
        },
        body: JSON.stringify({
          model: this.model,
          max_tokens: 16,
          messages: [{ role: "user", content: prompt }],
        }),
      }).finally(() => clearTimeout(timeout));

      if (!response.ok) {
        this.logger.warn(`El clasificador respondio ${response.status}: se usan las reglas.`);
        return this.fallback.detect(text);
      }

      const payload = (await response.json()) as { content?: { text?: string }[] };
      const etiqueta = normalizar(payload.content?.[0]?.text ?? "");
      const encontrada = INTENTS.find((intent) => etiqueta.includes(intent));

      return encontrada ?? this.fallback.detect(text);
    } catch (error) {
      this.logger.warn(`No pudimos clasificar con IA (${String(error)}): se usan las reglas.`);
      return this.fallback.detect(text);
    }
  }
}
