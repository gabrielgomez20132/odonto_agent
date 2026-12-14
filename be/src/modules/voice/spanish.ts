/**
 * Numeros hablados en espanol. El reconocimiento de voz del navegador a veces
 * devuelve "novecientos cincuenta mil" y a veces "950.000": hay que entender
 * las dos, y tambien "uno ocho" para la pieza 18.
 */

/** Saca tildes y puntuacion que molesta, deja digitos, puntos y comas. */
export function limpiar(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[¿?¡!;:"()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const UNITS: Record<string, number> = {
  cero: 0,
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  once: 11,
  doce: 12,
  trece: 13,
  catorce: 14,
  quince: 15,
  dieciseis: 16,
  diecisiete: 17,
  dieciocho: 18,
  diecinueve: 19,
  veinte: 20,
  veintiun: 21,
  veintiuno: 21,
  veintiuna: 21,
  veintidos: 22,
  veintitres: 23,
  veinticuatro: 24,
  veinticinco: 25,
  veintiseis: 26,
  veintisiete: 27,
  veintiocho: 28,
  veintinueve: 29,
};

const TENS: Record<string, number> = {
  treinta: 30,
  cuarenta: 40,
  cincuenta: 50,
  sesenta: 60,
  setenta: 70,
  ochenta: 80,
  noventa: 90,
};

const HUNDREDS: Record<string, number> = {
  cien: 100,
  ciento: 100,
  doscientos: 200,
  doscientas: 200,
  trescientos: 300,
  trescientas: 300,
  cuatrocientos: 400,
  cuatrocientas: 400,
  quinientos: 500,
  quinientas: 500,
  seiscientos: 600,
  seiscientas: 600,
  setecientos: 700,
  setecientas: 700,
  ochocientos: 800,
  ochocientas: 800,
  novecientos: 900,
  novecientas: 900,
};

const isMil = (t?: string) => t === "mil";
const isMillon = (t?: string) => t === "millon" || t === "millones";
const isNumberWord = (t?: string) =>
  t !== undefined && (t in UNITS || t in TENS || t in HUNDREDS || isMil(t) || isMillon(t));

/** Gramatica de un grupo menor a mil: cuando `value` puede sumarse a lo que ya hay. */
function puedeSeguir(value: number, current: number): boolean {
  if (current === 0) return true;
  const resto = current % 100;
  if (value >= 100) return false;
  if (value >= 30) return resto === 0; // decena despues de una centena
  if (value >= 10) return resto === 0; // "ciento diez"
  // unidad: despues de una decena ("treinta y seis") o de una centena ("ciento cinco")
  return resto === 0 || (resto >= 30 && resto % 10 === 0);
}

/**
 * Reemplaza los numeros escritos con palabras por digitos.
 *
 *   "novecientos cincuenta mil"  -> "950000"
 *   "treinta y seis"             -> "36"
 *   "uno ocho"                   -> "1 8"      (dos digitos sueltos: una pieza)
 *   "950 mil"                    -> "950000"
 *   "un millon cuatrocientos mil"-> "1400000"
 */
export function palabrasADigitos(input: string): string {
  const tokens = limpiar(input).split(" ").filter(Boolean);
  const out: string[] = [];

  let total = 0;
  let current = 0;
  let active = false;

  const flush = () => {
    if (active) out.push(String(total + current));
    total = 0;
    current = 0;
    active = false;
  };

  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!;
    const next = tokens[i + 1];

    // "950 mil", "1.4 millones": el numero ya viene en digitos.
    if (/^\d+$/.test(t) && !active && (isMil(next) || isMillon(next))) {
      current = Number(t);
      active = true;
      continue;
    }

    if (t === "y" && active && isNumberWord(next) && !isMil(next) && !isMillon(next)) continue;

    // "por ciento" es un porcentaje, no el numero 100.
    if (t === "ciento" && tokens[i - 1] === "por") {
      flush();
      out.push(t);
      continue;
    }

    if (t in UNITS || t in TENS || t in HUNDREDS) {
      const value = UNITS[t] ?? TENS[t] ?? HUNDREDS[t]!;

      // Un numero nuevo empieza cuando la palabra no puede seguir al anterior:
      // "treinta y seis" es 36, pero "uno ocho" son dos digitos (la pieza 18).
      if (active && !puedeSeguir(value, current)) flush();

      current += value;
      active = true;
      continue;
    }

    if (isMil(t)) {
      total += (current || 1) * 1000;
      current = 0;
      active = true;
      continue;
    }

    if (isMillon(t)) {
      total += (current || 1) * 1_000_000;
      current = 0;
      active = true;
      continue;
    }

    flush();
    out.push(t);
  }

  flush();
  return out.join(" ");
}

/* ------------------------------------------------------------------ */
/* Piezas (FDI)                                                        */
/* ------------------------------------------------------------------ */

/** 11-18, 21-28, 31-38, 41-48 permanentes; 51-55, 61-65, 71-75, 81-85 temporarias. */
export function esPiezaFdi(n: number): boolean {
  if (!Number.isInteger(n)) return false;
  const cuadrante = Math.floor(n / 10);
  const diente = n % 10;
  if (cuadrante >= 1 && cuadrante <= 4) return diente >= 1 && diente <= 8;
  if (cuadrante >= 5 && cuadrante <= 8) return diente >= 1 && diente <= 5;
  return false;
}

const KEYWORD_PIEZA = "(?:pieza|diente|muela|molar|premolar|incisivo|canino|colmillo|numero|nro|n)";

/**
 * Busca un numero de pieza en un texto ya pasado por `palabrasADigitos`.
 * Acepta "18", "1.8", "1 8", "1-8" y "pieza 1 8". Ignora los importes y los
 * porcentajes: "10%" o "950000" no son piezas.
 */
export function extraerPieza(textoConDigitos: string): number | null {
  const texto = textoConDigitos
    .replace(/\d+(?:[.,]\d+)?\s*(?:%|por ciento|porciento)/g, " ")
    .replace(/\$\s*[\d.,]+/g, " ")
    .replace(/\b\d{3,}(?:[.,]\d{3})*\b/g, " ");

  const candidatos: { re: RegExp; group: (m: RegExpMatchArray) => number }[] = [
    // Despues de "pieza", "diente", "molar"...
    {
      re: new RegExp(`\\b${KEYWORD_PIEZA}\\s+(?:numero\\s+|nro\\s+)?(\\d)\\s?[.,\\-]?\\s?(\\d)\\b`, "g"),
      group: (m) => Number(`${m[1]}${m[2]}`),
    },
    // "en el 36", "del 18", "a la 46"
    {
      re: /\b(?:en|del|de la|al|a la|a el)\s+(?:el\s+|la\s+)?(\d)\s?[.,\-]?\s?(\d)\b/g,
      group: (m) => Number(`${m[1]}${m[2]}`),
    },
    // Cualquier par de digitos que sea una pieza valida
    { re: /\b(\d)\s?[.,\-]?\s?(\d)\b/g, group: (m) => Number(`${m[1]}${m[2]}`) },
  ];

  for (const { re, group } of candidatos) {
    for (const match of texto.matchAll(re)) {
      const n = group(match);
      if (esPiezaFdi(n)) return n;
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Importes                                                            */
/* ------------------------------------------------------------------ */

/** "950.000" -> 950000, "28.500" -> 28500, "1.413.000" -> 1413000, "18500,50" -> 18500.5 */
export function leerImporte(raw: string): number | null {
  const s = raw.replace(/[^\d.,]/g, "");
  if (!s) return null;

  // Un solo separador seguido de tres digitos separa miles ("28.500").
  if (/^\d{1,3}([.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ""));
  if (/^\d+[.,]\d{1,2}$/.test(s)) return Number(s.replace(",", "."));
  if (/^\d+$/.test(s)) return Number(s);
  return null;
}

/** El ultimo importe del texto: en "cambia el implante de la 36 a 950000" es el que importa. */
export function ultimoImporte(textoConDigitos: string): number | null {
  const sinPorcentajes = textoConDigitos.replace(/\d+(?:[.,]\d+)?\s*(?:%|por ciento|porciento)/g, " ");
  const matches = [...sinPorcentajes.matchAll(/\$?\s*(\d[\d.,]*)/g)];
  for (let i = matches.length - 1; i >= 0; i--) {
    const value = leerImporte(matches[i]![1]!);
    if (value !== null) return value;
  }
  return null;
}

export function leerPorcentaje(textoConDigitos: string): number | null {
  const m = textoConDigitos.match(/(\d+(?:[.,]\d+)?)\s*(?:%|por ciento|porciento)/);
  if (!m) return null;
  const value = Number(m[1]!.replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

export const formatearPesos = (n: number) =>
  new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n);

/** Los rotulos del contrato van sin tildes; para mostrar y leer en voz alta se las devolvemos. */
const TILDES: [RegExp, string][] = [
  [/extraccion/gi, "extracción"],
  [/restauracion/gi, "restauración"],
  [/protesis/gi, "prótesis"],
  [/recesion/gi, "recesión"],
  [/erupcion/gi, "erupción"],
];

export function conTildes(text: string): string {
  let out = text;
  for (const [re, value] of TILDES) {
    out = out.replace(re, (match) => (match[0] === match[0]!.toUpperCase() ? value[0]!.toUpperCase() + value.slice(1) : value));
  }
  return out;
}
