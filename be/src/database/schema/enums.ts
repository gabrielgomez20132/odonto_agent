import { pgEnum } from "drizzle-orm/pg-core";

/* ------------------------------------------------------------------ */
/* Organizacion y usuarios                                             */
/* ------------------------------------------------------------------ */

/** Plan comercial de la clinica. Las analiticas avanzadas son "profesional". */
export const planEnum = pgEnum("plan", ["basico", "profesional"]);

/** Rol del usuario dentro de la clinica. */
export const userRoleEnum = pgEnum("user_role", [
  "owner", // dueno del consultorio, acceso total incluida facturacion
  "admin", // administrador, acceso total operativo
  "odontologo", // profesional, ve su agenda y la clinica de sus pacientes
  "asistente", // asistente de sillon
  "recepcion", // recepcion, agenda y datos de contacto
]);

/* ------------------------------------------------------------------ */
/* Pacientes                                                           */
/* ------------------------------------------------------------------ */

export const docTypeEnum = pgEnum("doc_type", ["DNI", "LC", "LE", "CI", "PAS", "CUIT", "OTRO"]);

export const genderEnum = pgEnum("gender", ["femenino", "masculino", "otro", "sin_dato"]);

/** Severidad de una alerta medica que se muestra siempre junto al paciente. */
export const alertSeverityEnum = pgEnum("alert_severity", ["info", "advertencia", "critica"]);

/* ------------------------------------------------------------------ */
/* Turnos                                                              */
/* ------------------------------------------------------------------ */

export const appointmentStatusEnum = pgEnum("appointment_status", [
  "programado",
  "confirmado",
  "en_sala",
  "en_atencion",
  "completado",
  "cancelado",
  "ausente",
]);

/* ------------------------------------------------------------------ */
/* Odontograma                                                         */
/* ------------------------------------------------------------------ */

export const dentitionEnum = pgEnum("dentition", ["permanente", "temporaria"]);

/** Estado global de la pieza dentaria. */
export const toothStatusEnum = pgEnum("tooth_status", [
  "presente",
  "ausente",
  "a_extraer",
  "extraido",
  "implante",
  "corona",
  "protesis",
  "en_erupcion",
  "retenido",
]);

/** Caras de la pieza (notacion odontologica). */
export const toothSurfaceEnum = pgEnum("tooth_surface", [
  "oclusal",
  "mesial",
  "distal",
  "vestibular",
  "lingual",
  "palatina",
  "incisal",
  "cervical",
]);

/** Hallazgo o practica registrada sobre una pieza. */
export const toothFindingEnum = pgEnum("tooth_finding", [
  "caries",
  "restauracion",
  "corona",
  "sellador",
  "extraccion",
  "conducto",
  "implante",
  "protesis_fija",
  "protesis_removible",
  "puente",
  "perno",
  "fractura",
  "movilidad",
  "ausente",
  "diastema",
  "recesion",
  "otro",
]);

/** Ciclo de vida de un hallazgo: se diagnostica, se planifica, se ejecuta. */
export const findingStateEnum = pgEnum("finding_state", [
  "diagnosticado",
  "planificado",
  "en_proceso",
  "realizado",
  "anulado",
]);

/** Sitios periodontales medidos por pieza. */
export const perioSiteEnum = pgEnum("perio_site", ["mv", "v", "dv", "ml", "l", "dl"]);

/* ------------------------------------------------------------------ */
/* Tratamientos y cobros                                               */
/* ------------------------------------------------------------------ */

export const treatmentPlanStatusEnum = pgEnum("treatment_plan_status", [
  "borrador",
  "presentado",
  "aceptado",
  "en_proceso",
  "completado",
  "cancelado",
]);

export const treatmentItemStatusEnum = pgEnum("treatment_item_status", [
  "pendiente",
  "autorizado",
  "realizado",
  "cancelado",
]);

export const paymentMethodEnum = pgEnum("payment_method", [
  "efectivo",
  "debito",
  "credito",
  "transferencia",
  "mercado_pago",
  "cheque",
  "obra_social",
  "otro",
]);

/* ------------------------------------------------------------------ */
/* Consentimiento informado                                            */
/* ------------------------------------------------------------------ */

/** Ciclo de vida de un consentimiento: se emite, se firma, o se anula. */
export const consentStatusEnum = pgEnum("consent_status", ["pendiente", "firmado", "anulado"]);

/* ------------------------------------------------------------------ */
/* Imagenes y archivos                                                 */
/* ------------------------------------------------------------------ */

export const fileKindEnum = pgEnum("file_kind", [
  "rx_periapical",
  "rx_panoramica",
  "rx_bitewing",
  "rx_oclusal",
  "cbct",
  "foto_intraoral",
  "foto_extraoral",
  "modelo_3d",
  "consentimiento",
  "documento",
  "otro",
]);

/* ------------------------------------------------------------------ */
/* Calendario externo                                                  */
/* ------------------------------------------------------------------ */

export const calendarProviderEnum = pgEnum("calendar_provider", ["google", "simulado"]);

/** Que hay que hacer afuera con este turno. */
export const calendarActionEnum = pgEnum("calendar_action", ["crear", "actualizar", "borrar"]);

export const calendarSyncStatusEnum = pgEnum("calendar_sync_status", [
  "pendiente",
  "sincronizado",
  "fallido",
  "cancelado",
]);

/* ------------------------------------------------------------------ */
/* Recordatorios                                                       */
/* ------------------------------------------------------------------ */

export const reminderChannelEnum = pgEnum("reminder_channel", ["whatsapp", "sms", "email"]);

export const reminderStatusEnum = pgEnum("reminder_status", [
  "pendiente",
  "enviado",
  "entregado",
  "leido",
  "respondido",
  "fallido",
  "cancelado",
]);

/** Respuesta del paciente al recordatorio. */
export const reminderReplyEnum = pgEnum("reminder_reply", ["confirma", "cancela", "reprograma"]);

/* ------------------------------------------------------------------ */
/* Auditoria                                                           */
/* ------------------------------------------------------------------ */

export const auditActionEnum = pgEnum("audit_action", ["crear", "actualizar", "eliminar", "ver", "login", "logout"]);

/* ------------------------------------------------------------------ */
/* Asistente de WhatsApp                                               */
/* ------------------------------------------------------------------ */

/**
 * En que parte de la conversacion esta cada telefono. WhatsApp no recuerda
 * nada entre mensajes: este estado es toda la memoria que tiene el bot.
 */
export const botStateEnum = pgEnum("bot_state", [
  "menu", // esperando que elija una opcion
  "alta_nombre", // numero desconocido: pidiendo nombre y apellido
  "alta_dni",
  "turno_practica", // que se va a hacer
  "turno_horario", // eligiendo entre los huecos ofrecidos
  "turno_confirmar",
  "reprogramar_cual", // cual de sus turnos quiere mover
  "derivado", // se lo pasamos a una persona: el bot se calla
]);

export const botDirectionEnum = pgEnum("bot_direction", ["entrante", "saliente"]);
