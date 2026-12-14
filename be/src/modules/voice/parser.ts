import type {
  EducationTopic,
  FindingState,
  ToothFinding,
  ToothStatus,
  ToothSurface,
  VoiceCommand,
} from "../../contract";
import {
  extraerPieza,
  leerPorcentaje,
  limpiar,
  palabrasADigitos,
  ultimoImporte,
} from "./spanish";

/**
 * Interprete de comandos en espanol rioplatense. Es deterministico a
 * proposito: lo que se dicta termina en una historia clinica, asi que el
 * resultado tiene que ser predecible y comprobable con pruebas. Ante la duda
 * devuelve `desconocido` y no toca nada.
 */

/** La palabra de activacion puede llegar pegada al comando; se descarta. */
const ACTIVACION = /^(?:hola|hey|oye|ok|che)?\s*odonto\b[\s,.]*/;

/* ------------------------------------------------------------------ */
/* Diccionarios                                                        */
/* ------------------------------------------------------------------ */

const HALLAZGOS: { re: RegExp; finding: ToothFinding }[] = [
  { re: /\b(extra(?:er|ccion|cciones|igo|jo|jeron|ida|ido|e)|sacar|sacamos)\b/, finding: "extraccion" },
  { re: /\b(conducto|conductos|endodoncia|endodontico)\b/, finding: "conducto" },
  { re: /\bcaries?\b/, finding: "caries" },
  { re: /\b(restauracion|obturacion|empaste|arreglo|resina|amalgama)\b/, finding: "restauracion" },
  { re: /\bcorona\b/, finding: "corona" },
  { re: /\bimplantes?\b/, finding: "implante" },
  { re: /\bsellador\b/, finding: "sellador" },
  { re: /\bpuente\b/, finding: "puente" },
  { re: /\bprotesis removible\b/, finding: "protesis_removible" },
  { re: /\bprotesis\b/, finding: "protesis_fija" },
  { re: /\b(fractura|fracturado|fracturada|roto|rota|partido|partida)\b/, finding: "fractura" },
  { re: /\bperno\b/, finding: "perno" },
  { re: /\b(movilidad|se mueve|flojo|floja)\b/, finding: "movilidad" },
];

/** Los que se planifican por defecto; el resto (caries, fractura...) se diagnostica. */
const SE_PLANIFICAN: ToothFinding[] = [
  "extraccion",
  "conducto",
  "corona",
  "implante",
  "puente",
  "protesis_fija",
  "protesis_removible",
  "restauracion",
  "sellador",
  "perno",
];

const SUPERFICIES: { re: RegExp; surface: ToothSurface }[] = [
  { re: /\b(oclusal|masticatoria|mesio\s?oclusal|disto\s?oclusal|mod)\b/, surface: "oclusal" },
  { re: /\b(mesial|mesio\w*)\b/, surface: "mesial" },
  { re: /\b(distal|disto\w*)\b/, surface: "distal" },
  { re: /\b(vestibular|vestibulo\w*)\b/, surface: "vestibular" },
  { re: /\b(lingual|linguo\w*)\b/, surface: "lingual" },
  { re: /\b(palatina|palatino|palatal)\b/, surface: "palatina" },
  { re: /\bincisal\b/, surface: "incisal" },
  { re: /\bcervical\b/, surface: "cervical" },
];

const TEMAS: { re: RegExp; topic: EducationTopic }[] = [
  { re: /\bimplantes?\b/, topic: "implante" },
  { re: /\b(extraccion|extracciones|sacar (?:una )?(?:muela|pieza|diente))\b/, topic: "extraccion" },
  { re: /\b(conducto|conductos|endodoncia)\b/, topic: "conducto" },
  { re: /\bcoronas?\b/, topic: "corona" },
  { re: /\b(limpieza|profilaxis|destartraje)\b/, topic: "limpieza" },
  { re: /\bblanqueamiento\b/, topic: "blanqueamiento" },
];

/* ------------------------------------------------------------------ */
/* Partes reutilizables                                                */
/* ------------------------------------------------------------------ */

function superficies(t: string): ToothSurface[] {
  const found = new Set<ToothSurface>();
  for (const { re, surface } of SUPERFICIES) if (re.test(t)) found.add(surface);

  // "mesio oclusal" / "mod": son dos caras o tres.
  if (/\bmesio\s?oclusal\b/.test(t)) found.add("mesial");
  if (/\bdisto\s?oclusal\b/.test(t)) found.add("distal");
  if (/\bmod\b/.test(t)) {
    found.add("mesial");
    found.add("distal");
  }
  return [...found];
}

function estado(t: string, finding: ToothFinding | undefined): FindingState {
  if (/\b(realizad[oa]s?|hech[oa]s?|termine|terminamos|se hizo|ya (?:se )?(?:hizo|coloco|extrajo|saco|puso|hicimos)|colocad[oa])\b/.test(t)) {
    return "realizado";
  }
  if (/\b(planific\w*|programad[oa]|a hacer|hay que|indicad[oa]|para hacer|a extraer)\b/.test(t)) return "planificado";
  if (finding && SE_PLANIFICAN.includes(finding)) return "planificado";
  return "diagnosticado";
}

function quitarActivacion(t: string): string {
  return t.replace(ACTIVACION, "");
}

/** Palabras que no ayudan a identificar una practica o un nombre. */
const RELLENO = new Set([
  "el", "la", "los", "las", "un", "una", "del", "de", "al", "a", "en", "por", "para", "con", "me", "te", "se", "lo",
  "valor", "precio", "costo", "importe", "presupuesto", "plan", "pieza", "diente", "muela", "numero", "nro", "y", "e",
  "paciente", "ficha", "historia", "clinica", "porfa", "favor", "por", "que", "es", "son", "pesos", "peso",
]);

function palabrasUtiles(t: string): string {
  return t
    .split(" ")
    .filter((w) => w && !RELLENO.has(w) && !/^\d/.test(w) && !/^[$%]/.test(w))
    .join(" ")
    .trim();
}

/* ------------------------------------------------------------------ */
/* Interprete                                                          */
/* ------------------------------------------------------------------ */

export function interpretar(texto: string): VoiceCommand {
  const limpio = quitarActivacion(limpiar(texto));
  if (!limpio) return { intent: "desconocido" };

  // Con los numeros pasados a digitos, el resto del analisis es mas simple.
  const t = palabrasADigitos(limpio);

  /* --- Respuestas cortas --------------------------------------------- */
  if (/^(si|sii+|dale|ok|okey|okay|listo|confirmo|confirmado|confirmalo|correcto|exacto|esta|esta bien|aceptar|guardalo|guarda|hacelo|mandalo|adelante|perfecto)$/.test(t)) {
    return { intent: "confirmar" };
  }
  if (/^(no|nop|cancelar|cancela|cancelalo|dejalo|borra eso|olvidalo|para|pará|anula|anular|no gracias|mejor no)$/.test(t)) {
    return { intent: "cancelar" };
  }
  const eleccion = t.match(/^(?:el |la |opcion |numero )?(\d)$/) ?? t.match(/^(?:el |la )?(primer[oa]?|segund[oa]|tercer[oa]?|cuart[oa])$/);
  if (eleccion) {
    const palabras: Record<string, number> = { primer: 1, primero: 1, primera: 1, segundo: 2, segunda: 2, tercer: 3, tercero: 3, tercera: 3, cuarto: 4, cuarta: 4 };
    const n = /^\d$/.test(eleccion[1]!) ? Number(eleccion[1]) : palabras[eleccion[1]!];
    if (n) return { intent: "elegir", n };
  }

  if (/\b(ayuda|que puedo decir|que sabes hacer|comandos)\b/.test(t)) return { intent: "ayuda" };
  if (/\b(inicio|pantalla principal|volver|limpiar pantalla|terminar consulta|cerrar paciente)\b/.test(t) && !/presupuesto|odontograma/.test(t)) {
    return { intent: "inicio" };
  }

  /* --- Presupuesto y consentimiento (antes que el odontograma: nombran practicas) --- */
  const hablaDePresupuesto = /\bpresupuest\w*/.test(t);

  if (/\b(envi\w*|mand\w*|pas[ae]\w*)\b/.test(t) && (hablaDePresupuesto || /\b(whatsapp|wasap|guasap)\b/.test(t)) && !/consentimiento/.test(t)) {
    return { intent: "presupuesto_enviar" };
  }

  if (/\bconsentimiento\b/.test(t)) {
    const tema = TEMAS.find(({ re }) => re.test(t))?.topic ?? null;
    return { intent: "consentimiento", topic: tema };
  }

  if (/\b(descuento|bonificacion|bonificar|rebaja)\b/.test(t)) {
    const percent = leerPorcentaje(t);
    if (percent !== null && percent >= 0 && percent <= 100) return { intent: "presupuesto_descuento", percent };
    return { intent: "desconocido" };
  }

  if (/\b(valor|precio|costo|importe)\b/.test(t) && /\b(modific\w*|cambi\w*|actualiz\w*|pon\w*|sub\w*|baj\w*|ajust\w*|deja\w*|queda\w*|es de|a)\b/.test(t)) {
    const amount = ultimoImporte(t);
    const antesDelImporte = t.split(/\b(?:a|en|por|queda|es de)\b\s*\$?\s*\d|\$/)[0] ?? t;
    const practiceQuery = palabrasUtiles(
      antesDelImporte.replace(/\b(modific\w*|cambi\w*|actualiz\w*|pon\w*|sub\w*|baj\w*|ajust\w*|deja\w*)\b/g, " "),
    );
    if (amount !== null && practiceQuery) return { intent: "presupuesto_precio", practiceQuery, amount };
    return { intent: "desconocido" };
  }

  if (/\b(agreg\w*|suma\w*|anota\w*|carga\w*|inclui\w*|presupuest(?:a|ar|ame|amelo))\b/.test(t) && (hablaDePresupuesto || /\bpresupuest(?:a|ar|ame|amelo)\b/.test(t))) {
    const tooth = extraerPieza(t);
    const practiceQuery = palabrasUtiles(
      t
        .replace(/\b(agreg\w*|suma\w*|anota\w*|carga\w*|inclui\w*|presupuest\w*)\b/g, " ")
        .replace(/\b\d\s?[.,\-]?\s?\d\b/g, " "),
    );
    if (practiceQuery) return { intent: "presupuesto_agregar", practiceQuery, tooth };
    return { intent: "desconocido" };
  }

  if (hablaDePresupuesto) return { intent: "presupuesto_ver" };

  /* --- Estudios ------------------------------------------------------ */
  if (/\b(radiografi\w*|rx|panoramic\w*|placa|tomografia|cbct)\b/.test(t)) {
    return { intent: "radiografia_mostrar", tooth: extraerPieza(t) };
  }

  if (/\b(le[eo]|lee|leer|leeme|lea|lei)\b/.test(t) && /\b(pieza|piezas|dientes|cada|odontograma|todo)\b/.test(t)) {
    return { intent: "leer_piezas" };
  }

  /* --- Explicar al paciente ------------------------------------------ */
  if (/\b(video|explic\w*|mostrale|mostrarle|contale|como (?:es|se)|que es)\b/.test(t)) {
    const tema = TEMAS.find(({ re }) => re.test(t))?.topic;
    if (tema) return { intent: "educacion", topic: tema };
  }

  /* --- Odontograma --------------------------------------------------- */
  const tooth = extraerPieza(t);
  const hallazgo = HALLAZGOS.find(({ re }) => re.test(t))?.finding;
  const ausente = /\b(ausente|falta|no tiene|extraida|extraido|perdio)\b/.test(t);

  if (tooth && (hallazgo || ausente)) {
    // "ya extraido" describe el estado de la pieza, no una practica pendiente.
    if (ausente && !hallazgo) {
      return { intent: "odontograma_pieza", tooth, status: "ausente", surfaces: [], state: "diagnosticado" };
    }
    return {
      intent: "odontograma_pieza",
      tooth,
      finding: hallazgo,
      surfaces: superficies(t),
      state: estado(t, hallazgo),
    };
  }

  if (/\bodontograma\b/.test(t) || /\b(mostr\w*|ver|abri\w*) (?:los )?dientes\b/.test(t)) {
    return { intent: "odontograma_ver" };
  }

  /* --- Paciente ------------------------------------------------------ */
  const paciente = t.match(
    /\b(?:abri\w*|abre|busca\w*|carga\w*|atendemos(?: a)?|atiende\w*|paciente|ficha(?: de)?|historia(?: clinica)?(?: de)?|vino|llego)\b\s+(.+)/,
  );
  if (paciente) {
    const query = palabrasUtiles(paciente[1]!);
    if (query.length >= 2) return { intent: "abrir_paciente", query };
  }

  return { intent: "desconocido" };
}

/** Lo que se muestra y se lee cuando hay que pedir confirmacion. */
export function resumenParaConfirmar(c: VoiceCommand): string {
  switch (c.intent) {
    case "odontograma_pieza": {
      const cual = c.status ? `pieza ${c.tooth} como ${c.status}` : `${c.finding ?? "hallazgo"} en la pieza ${c.tooth}`;
      const caras = c.surfaces.length ? ` (${c.surfaces.join(", ")})` : "";
      return `${cual}${caras}, ${c.state}`;
    }
    default:
      return c.intent;
  }
}
