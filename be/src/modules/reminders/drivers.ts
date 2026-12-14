import { Logger } from "@nestjs/common";

/** Un mensaje listo para salir. */
export type OutboundMessage = {
  /** Destino ya normalizado a E.164 sin el signo +. */
  to: string;
  /** Texto completo, con las variables ya reemplazadas. */
  body: string;
  /** Plantilla aprobada en el proveedor, si la hay. */
  template: string | null;
  language: string;
  /** Valores de las variables, en el orden que espera la plantilla. */
  params: string[];
};

export interface ReminderDriver {
  readonly name: "whatsapp" | "simulado";
  send(message: OutboundMessage): Promise<{ providerMessageId: string }>;
}

/**
 * Error que el worker sabe leer: `retryable` decide si el recordatorio vuelve
 * a la cola o si se marca fallido sin insistir. Un numero invalido no mejora
 * por reintentarlo; un 503 del proveedor, si.
 */
export class ReminderDriverError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ReminderDriverError";
  }
}

/* ------------------------------------------------------------------ */
/* Telefonos                                                           */
/* ------------------------------------------------------------------ */

/**
 * Normaliza un celular argentino a E.164 sin el "+", que es lo que espera
 * WhatsApp.
 *
 * Acepta lo que se escribe en la ficha: "+54 9 11 1234-5678", "011 15
 * 1234-5678", "11 1234 5678". Para Argentina, WhatsApp usa el formato con 9
 * despues del 54 y sin el 15, asi que se arma eso. Si no se puede interpretar
 * devuelve null y el recordatorio no se encola.
 */
export function toE164(raw: string, defaultCountry = "54"): string | null {
  let digits = raw.replace(/[^\d+]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  digits = digits.replace(/\D/g, "");
  if (digits.length < 8) return null;

  if (digits.startsWith(defaultCountry)) {
    let rest = digits.slice(defaultCountry.length);
    if (defaultCountry === "54") {
      // El 0 de larga distancia y el 15 de celular no van en el numero internacional.
      if (rest.startsWith("0")) rest = rest.slice(1);
      if (rest.startsWith("9")) rest = rest.slice(1);
      rest = dropFifteen(rest);
      return `549${rest}`;
    }
    return `${defaultCountry}${rest}`;
  }

  // Sin codigo de pais: se asume local.
  let local = digits;
  if (local.startsWith("0")) local = local.slice(1);
  if (defaultCountry === "54") {
    local = dropFifteen(local);
    return `549${local}`;
  }
  return `${defaultCountry}${local}`;
}

/** El 15 va despues del codigo de area (2 a 4 digitos) y sobra en E.164. */
function dropFifteen(local: string): string {
  for (const areaLength of [2, 3, 4]) {
    if (local.slice(areaLength, areaLength + 2) === "15" && local.length >= areaLength + 8) {
      return local.slice(0, areaLength) + local.slice(areaLength + 2);
    }
  }
  return local;
}

/* ------------------------------------------------------------------ */
/* Simulado                                                            */
/* ------------------------------------------------------------------ */

/**
 * Driver de desarrollo. No sale a la red: registra el mensaje en el log y
 * devuelve un id falso. Permite probar el circuito completo (encolado,
 * envio, reintentos, respuestas) sin cuenta de WhatsApp Business.
 */
export class SimulatedReminderDriver implements ReminderDriver {
  readonly name = "simulado" as const;
  private readonly logger = new Logger("RecordatoriosSimulado");

  async send(message: OutboundMessage) {
    this.logger.log(`-> ${message.to}: ${message.body.replace(/\n/g, " ")}`);
    return { providerMessageId: `sim-${Math.random().toString(36).slice(2, 14)}` };
  }
}

/* ------------------------------------------------------------------ */
/* WhatsApp Cloud API (Meta)                                           */
/* ------------------------------------------------------------------ */

const GRAPH_VERSION = "v21.0";

/**
 * WhatsApp Business Cloud API.
 *
 * Meta no deja mandar texto libre a alguien que no escribio en las ultimas 24
 * horas, y un recordatorio de turno casi nunca cae dentro de esa ventana. Por
 * eso, si la plantilla tiene un `providerTemplate` cargado el mensaje sale
 * como plantilla aprobada, que es lo que funciona en produccion; el texto
 * libre queda para responder a quien escribio recien.
 */
export class WhatsAppDriver implements ReminderDriver {
  readonly name = "whatsapp" as const;

  constructor(
    private readonly phoneNumberId: string,
    private readonly token: string,
  ) {}

  private body(message: OutboundMessage): Record<string, unknown> {
    if (!message.template) {
      return { messaging_product: "whatsapp", to: message.to, type: "text", text: { body: message.body } };
    }

    return {
      messaging_product: "whatsapp",
      to: message.to,
      type: "template",
      template: {
        name: message.template,
        language: { code: message.language },
        components: message.params.length
          ? [
              {
                type: "body",
                parameters: message.params.map((text) => ({ type: "text", text })),
              },
            ]
          : undefined,
      },
    };
  }

  async send(message: OutboundMessage): Promise<{ providerMessageId: string }> {
    const response = await fetch(
      `https://graph.facebook.com/${GRAPH_VERSION}/${this.phoneNumberId}/messages`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(this.body(message)),
      },
    ).catch((cause: unknown) => {
      throw new ReminderDriverError(`No pudimos hablar con WhatsApp: ${String(cause)}`, true);
    });

    const payload = (await response.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number };
    } | null;

    if (!response.ok) {
      // 4xx suele ser numero invalido, plantilla no aprobada o token vencido:
      // insistir no cambia nada. 429 y 5xx si conviene reintentarlos.
      const retryable = response.status === 429 || response.status >= 500;
      throw new ReminderDriverError(
        `WhatsApp respondio ${response.status}: ${payload?.error?.message ?? "sin detalle"}`,
        retryable,
      );
    }

    const id = payload?.messages?.[0]?.id;
    if (!id) throw new ReminderDriverError("WhatsApp no devolvio el id del mensaje.", true);

    return { providerMessageId: id };
  }
}
