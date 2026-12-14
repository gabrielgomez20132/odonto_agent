/**
 * Generador de PDF minimo, escrito a mano.
 *
 * Un consentimiento es texto en una columna y una firma vectorial: no hace
 * falta arrastrar una libreria de PDF al contenedor de produccion para eso.
 * Se usan las fuentes base (Helvetica), que todo lector trae, asi que el
 * archivo no incrusta tipografias y pesa unos pocos kilobytes.
 */

const PAGE_WIDTH = 595.28; // A4 en puntos
const PAGE_HEIGHT = 841.89;
const MARGIN = 56;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const BOTTOM = 72; // espacio reservado para el pie

/** Anchos de Helvetica por 1000 unidades. Solo se usan para cortar renglones. */
const WIDTHS: Record<string, number> = {};
{
  const push = (chars: string, width: number) => {
    for (const char of chars) WIDTHS[char] = width;
  };
  push(" ", 278);
  push("!", 278);
  push('"', 355);
  push("#$", 556);
  push("%", 889);
  push("&", 667);
  push("'", 191);
  push("()", 333);
  push("*", 389);
  push("+", 584);
  push(",", 278);
  push("-", 333);
  push(".", 278);
  push("/", 278);
  push("0123456789", 556);
  push(":;", 278);
  push("<=>", 584);
  push("?", 556);
  push("@", 1015);
  push("ABDEH", 667);
  push("C", 722);
  push("F", 611);
  push("G", 778);
  push("I", 278);
  push("J", 500);
  push("K", 667);
  push("L", 556);
  push("M", 833);
  push("NRUVXY", 722);
  push("OQ", 778);
  push("PS", 667);
  push("TZ", 611);
  push("W", 944);
  push("[\\]", 278);
  push("^", 469);
  push("_", 556);
  push("`", 333);
  push("abdeghnopquy", 556);
  push("cks", 500);
  push("f", 278);
  push("ij", 222);
  push("l", 222);
  push("m", 833);
  push("r", 333);
  push("t", 278);
  push("vxz", 500);
  push("w", 722);
  push("{}", 334);
  push("|", 260);
  push("~", 584);
  // Acentuadas: mismo ancho que la letra base.
  push("áàâä", WIDTHS["a"]);
  push("éèêë", WIDTHS["e"]);
  push("íìîï", WIDTHS["i"]);
  push("óòôö", WIDTHS["o"]);
  push("úùûü", WIDTHS["u"]);
  push("ñ", WIDTHS["n"]);
  push("ç", WIDTHS["c"]);
  push("ÁÀÂÄ", WIDTHS["A"]);
  push("ÉÈÊË", WIDTHS["E"]);
  push("ÍÌÎÏ", WIDTHS["I"]);
  push("ÓÒÔÖ", WIDTHS["O"]);
  push("ÚÙÛÜ", WIDTHS["U"]);
  push("Ñ", WIDTHS["N"]);
  push("°ºª", 400);
  push("¿¡", 333);
  push("€$", 556);
}

type FontName = "regular" | "bold" | "italic";

const FONT_REF: Record<FontName, string> = { regular: "/F1", bold: "/F2", italic: "/F3" };
/** Helvetica-Bold es apenas mas ancha; alcanza con este factor para cortar. */
const FONT_FACTOR: Record<FontName, number> = { regular: 1, bold: 1.06, italic: 1 };

function charWidth(char: string): number {
  return WIDTHS[char] ?? 556;
}

export function textWidth(text: string, size: number, font: FontName = "regular"): number {
  let total = 0;
  for (const char of text) total += charWidth(char);
  return (total / 1000) * size * FONT_FACTOR[font];
}

/** Corta un parrafo en renglones que entren en `maxWidth`. */
function wrap(text: string, size: number, font: FontName, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];

  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (textWidth(candidate, size, font) <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line) lines.push(line);
    // Palabra sola mas larga que el renglon: se parte por caracteres.
    if (textWidth(word, size, font) > maxWidth) {
      let chunk = "";
      for (const char of word) {
        if (textWidth(chunk + char, size, font) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = char;
        } else {
          chunk += char;
        }
      }
      line = chunk;
    } else {
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/** WinAnsi es Latin-1 para todo lo que usamos; lo demas se reemplaza. */
function toLatin1(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 63;
    if (code === 0x2019 || code === 0x2018) out += "'";
    else if (code === 0x201c || code === 0x201d) out += '"';
    else if (code === 0x2013 || code === 0x2014) out += "-";
    else if (code === 0x2026) out += "...";
    else if (code === 0x20ac) out += String.fromCharCode(0x80); // euro en WinAnsi
    else if (code < 256) out += char;
    else out += "?";
  }
  return out;
}

function escape(text: string): string {
  return toLatin1(text).replace(/[\\()]/g, (m) => `\\${m}`);
}

function num(value: number): string {
  return (Math.round(value * 100) / 100).toString();
}

/* ------------------------------------------------------------------ */
/* Constructor de documento                                            */
/* ------------------------------------------------------------------ */

export type SignatureStroke = { x: number; y: number }[];

class PdfDocument {
  private readonly pages: string[] = [];
  private current: string[] = [];
  private y = PAGE_HEIGHT - MARGIN;

  constructor(private readonly footer: (page: number, total: number) => string) {}

  get cursor(): number {
    return this.y;
  }

  /** Deja lugar para `height` puntos; si no entra, abre pagina nueva. */
  ensure(height: number): void {
    if (this.y - height < BOTTOM) this.newPage();
  }

  newPage(): void {
    this.pages.push(this.current.join("\n"));
    this.current = [];
    this.y = PAGE_HEIGHT - MARGIN;
  }

  space(height: number): void {
    this.y -= height;
  }

  line(text: string, opts: { size?: number; font?: FontName; align?: "left" | "center" | "right"; gray?: number } = {}): void {
    const size = opts.size ?? 10.5;
    const font = opts.font ?? "regular";
    const leading = size * 1.42;
    this.ensure(leading);
    const width = textWidth(text, size, font);
    const x =
      opts.align === "center"
        ? MARGIN + (CONTENT_WIDTH - width) / 2
        : opts.align === "right"
          ? MARGIN + CONTENT_WIDTH - width
          : MARGIN;
    this.y -= leading;
    const gray = opts.gray ?? 0;
    this.current.push(
      `BT ${gray} g ${FONT_REF[font]} ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(this.y)} Tm (${escape(text)}) Tj ET 0 g`,
    );
  }

  paragraph(text: string, opts: { size?: number; font?: FontName; align?: "left" | "center" } = {}): void {
    const size = opts.size ?? 10.5;
    const font = opts.font ?? "regular";
    for (const row of wrap(text, size, font, CONTENT_WIDTH)) {
      this.line(row, { size, font, align: opts.align });
    }
  }

  rule(gray = 0.75): void {
    this.ensure(10);
    this.y -= 6;
    this.current.push(
      `${gray} G 0.6 w ${num(MARGIN)} ${num(this.y)} m ${num(MARGIN + CONTENT_WIDTH)} ${num(this.y)} l S 0 G`,
    );
    this.y -= 4;
  }

  /** Recuadro con la firma dibujada a partir de los trazos normalizados. */
  signatureBox(strokes: SignatureStroke[], width: number, height: number): void {
    this.ensure(height + 8);
    this.y -= height;
    const left = MARGIN;
    const bottom = this.y;
    const top = bottom + height;

    this.current.push(`0.8 G 0.6 w ${num(left)} ${num(bottom)} ${num(width)} ${num(height)} re S 0 G`);

    const path: string[] = ["0 G 1.4 w 1 J 1 j"];
    for (const stroke of strokes) {
      if (stroke.length === 0) continue;
      const [first, ...rest] = stroke;
      path.push(`${num(left + first.x * width)} ${num(top - first.y * height)} m`);
      for (const point of rest) {
        path.push(`${num(left + point.x * width)} ${num(top - point.y * height)} l`);
      }
      // Un punto suelto (un toque) no dibuja nada: se cierra sobre si mismo.
      if (rest.length === 0) path.push(`${num(left + first.x * width)} ${num(top - first.y * height)} l`);
      path.push("S");
    }
    this.current.push(path.join(" "));
  }

  build(): Buffer {
    if (this.current.length > 0 || this.pages.length === 0) this.pages.push(this.current.join("\n"));
    const total = this.pages.length;

    const objects: string[] = [];
    const pageIds: number[] = [];
    // 1 catalogo, 2 pages, 3-5 fuentes; las paginas arrancan en 6.
    const firstPage = 6;
    this.pages.forEach((_, index) => pageIds.push(firstPage + index * 2));

    objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
    objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${total} >>`;
    objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>";
    objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>";
    objects[5] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>";

    this.pages.forEach((content, index) => {
      const pageId = pageIds[index];
      const streamId = pageId + 1;
      const full = `${content}\n${this.footerStream(index + 1, total)}`;
      objects[pageId] =
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_WIDTH)} ${num(PAGE_HEIGHT)}] ` +
        `/Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${streamId} 0 R >>`;
      objects[streamId] = `<< /Length ${Buffer.byteLength(full, "latin1")} >>\nstream\n${full}\nendstream`;
    });

    let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    const offsets: number[] = [];
    for (let id = 1; id < objects.length; id++) {
      offsets[id] = Buffer.byteLength(out, "latin1");
      out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
    }

    const xrefAt = Buffer.byteLength(out, "latin1");
    const count = objects.length; // objeto 0 incluido
    out += `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let id = 1; id < objects.length; id++) {
      out += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
    }
    out += `trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;

    return Buffer.from(out, "latin1");
  }

  private footerStream(page: number, total: number): string {
    const text = this.footer(page, total);
    const size = 7.5;
    const width = textWidth(text, size, "regular");
    const x = MARGIN + (CONTENT_WIDTH - width) / 2;
    return `BT 0.45 g /F1 ${num(size)} Tf 1 0 0 1 ${num(x)} ${num(MARGIN / 2 + 8)} Tm (${escape(text)}) Tj ET 0 g`;
  }
}

/* ------------------------------------------------------------------ */
/* Consentimiento                                                      */
/* ------------------------------------------------------------------ */

export type ConsentPdfInput = {
  consentId: string;
  clinicName: string;
  clinicDetail: string | null;
  title: string;
  body: string;
  footer: string | null;
  patientName: string;
  patientDocument: string | null;
  patientRecord: string | null;
  professionalName: string | null;
  treatmentPlanName: string | null;
  signerName: string;
  signerDocument: string;
  signerRelation: string;
  signature: SignatureStroke[];
  signedAt: Date;
  signedIp: string | null;
};

const DATE_FORMAT = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "America/Argentina/Buenos_Aires",
});

/** Arma el PDF firmado tal cual queda archivado en la historia del paciente. */
export function renderConsentPdf(input: ConsentPdfInput): Buffer {
  const stamp = DATE_FORMAT.format(input.signedAt);
  const doc = new PdfDocument(
    (page, total) =>
      `Documento ${input.consentId} · firmado el ${stamp}${input.signedIp ? ` · IP ${input.signedIp}` : ""} · pagina ${page} de ${total}`,
  );

  doc.line(input.clinicName, { size: 13, font: "bold" });
  if (input.clinicDetail) doc.line(input.clinicDetail, { size: 9, gray: 0.4 });
  doc.rule();
  doc.space(10);

  doc.paragraph(input.title, { size: 15, font: "bold" });
  doc.space(8);

  const meta = [
    `Paciente: ${input.patientName}`,
    input.patientDocument ? `Documento: ${input.patientDocument}` : null,
    input.patientRecord ? `Historia clinica: ${input.patientRecord}` : null,
    input.professionalName ? `Profesional: ${input.professionalName}` : null,
    input.treatmentPlanName ? `Plan de tratamiento: ${input.treatmentPlanName}` : null,
    `Fecha: ${stamp}`,
  ].filter((row): row is string => row !== null);

  for (const row of meta) doc.line(row, { size: 9.5, gray: 0.25 });
  doc.space(6);
  doc.rule(0.85);
  doc.space(10);

  for (const block of input.body.split(/\n{2,}/)) {
    const text = block.trim();
    if (!text) continue;
    for (const row of text.split("\n")) doc.paragraph(row.trim(), { size: 10.5 });
    doc.space(7);
  }

  if (input.footer) {
    doc.space(4);
    doc.paragraph(input.footer, { size: 9.5, font: "italic" });
  }

  /* --- Firma ------------------------------------------------------- */
  doc.space(18);
  doc.ensure(150);
  doc.line("Firma", { size: 11, font: "bold" });
  doc.space(4);
  doc.signatureBox(input.signature, 240, 90);
  doc.space(2);
  doc.line(`Firma ${input.signerRelation}`, { size: 8.5, gray: 0.45 });
  doc.space(6);
  doc.line(`${input.signerName} — ${input.signerDocument}`, { size: 10.5, font: "bold" });
  doc.space(2);
  doc.paragraph(
    `Firmado electronicamente el ${stamp}${input.signedIp ? ` desde la direccion ${input.signedIp}` : ""}. ` +
      `La firma quedo registrada en el sistema junto con el texto que se le mostro al firmante. ` +
      `Documento ${input.consentId}.`,
    { size: 8.5, font: "italic" },
  );

  return doc.build();
}
