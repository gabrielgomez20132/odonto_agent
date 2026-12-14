import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { interpretar } from "../src/modules/voice/parser";
import { extraerPieza, palabrasADigitos, ultimoImporte } from "../src/modules/voice/spanish";

describe("numeros hablados", () => {
  const casos: [string, string][] = [
    ["novecientos cincuenta mil", "950000"],
    ["treinta y seis", "36"],
    ["cuarenta y seis", "46"],
    ["dieciocho", "18"],
    ["uno ocho", "1 8"],
    ["tres tres", "3 3"],
    ["950 mil", "950000"],
    ["un millon cuatrocientos mil", "1400000"],
    ["ciento cinco", "105"],
    ["mil quinientos", "1500"],
    ["diez por ciento", "10 por ciento"],
    ["dos mil veinte", "2020"],
  ];
  for (const [entrada, esperado] of casos) {
    it(`${entrada} -> ${esperado}`, () => assert.equal(palabrasADigitos(entrada), esperado));
  }

  it("piezas en distintos formatos", () => {
    assert.equal(extraerPieza("pieza 18"), 18);
    assert.equal(extraerPieza("pieza 1.8"), 18);
    assert.equal(extraerPieza("pieza 1 8"), 18);
    assert.equal(extraerPieza("en el 36"), 36);
    assert.equal(extraerPieza("pieza 55"), 55);
    assert.equal(extraerPieza("pieza 19"), null);
    assert.equal(extraerPieza("descuento de 10 por ciento"), null);
    assert.equal(extraerPieza("implante a 950000"), null);
  });

  it("importes", () => {
    assert.equal(ultimoImporte("cambia el implante de la 36 a 950000"), 950000);
    assert.equal(ultimoImporte("a $ 28.500"), 28500);
    assert.equal(ultimoImporte("1.413.000"), 1413000);
    assert.equal(ultimoImporte("18500,50"), 18500.5);
  });
});

describe("comandos", () => {
  it("extraccion de una pieza", () => {
    const c = interpretar("Extracción de pieza 18");
    assert.deepEqual(c, { intent: "odontograma_pieza", tooth: 18, finding: "extraccion", surfaces: [], state: "planificado" });
  });

  it("extraccion con la pieza dicha en palabras", () => {
    const c = interpretar("extracción de la pieza uno ocho");
    assert.equal(c.intent, "odontograma_pieza");
    if (c.intent === "odontograma_pieza") assert.equal(c.tooth, 18);
  });

  it("caries con caras", () => {
    const c = interpretar("caries en el 16 oclusal y distal");
    assert.equal(c.intent, "odontograma_pieza");
    if (c.intent === "odontograma_pieza") {
      assert.equal(c.tooth, 16);
      assert.equal(c.finding, "caries");
      assert.deepEqual([...c.surfaces].sort(), ["distal", "oclusal"]);
      assert.equal(c.state, "diagnosticado");
    }
  });

  it("practica ya realizada", () => {
    const c = interpretar("ya se hizo el conducto de la pieza 46");
    assert.equal(c.intent, "odontograma_pieza");
    if (c.intent === "odontograma_pieza") {
      assert.equal(c.finding, "conducto");
      assert.equal(c.state, "realizado");
    }
  });

  it("pieza ausente", () => {
    const c = interpretar("la pieza 38 esta ausente");
    assert.equal(c.intent, "odontograma_pieza");
    if (c.intent === "odontograma_pieza") assert.equal(c.status, "ausente");
  });

  it("modificar el valor de una practica", () => {
    const c = interpretar("Modificame el valor del implante a novecientos cincuenta mil");
    assert.deepEqual(c, { intent: "presupuesto_precio", practiceQuery: "implante", amount: 950000 });
  });

  it("descuento", () => {
    assert.deepEqual(interpretar("aplicá un diez por ciento de descuento"), { intent: "presupuesto_descuento", percent: 10 });
    assert.deepEqual(interpretar("descuento del 15%"), { intent: "presupuesto_descuento", percent: 15 });
  });

  it("descuento sin porcentaje no hace nada", () => {
    assert.equal(interpretar("aplicá un descuento").intent, "desconocido");
  });

  it("agregar al presupuesto", () => {
    const c = interpretar("agregá un implante en la pieza 36 al presupuesto");
    assert.equal(c.intent, "presupuesto_agregar");
    if (c.intent === "presupuesto_agregar") {
      assert.equal(c.tooth, 36);
      assert.equal(c.practiceQuery, "implante");
    }
  });

  it("enviar el presupuesto", () => {
    assert.equal(interpretar("enviá el presupuesto por WhatsApp").intent, "presupuesto_enviar");
    assert.equal(interpretar("mandale el presupuesto").intent, "presupuesto_enviar");
  });

  it("ver el presupuesto", () => {
    assert.equal(interpretar("mostrame el presupuesto").intent, "presupuesto_ver");
  });

  it("radiografia", () => {
    assert.equal(interpretar("mostrá la radiografía").intent, "radiografia_mostrar");
    assert.equal(interpretar("mostrame la panorámica").intent, "radiografia_mostrar");
  });

  it("leer cada pieza", () => {
    assert.equal(interpretar("leé cada pieza").intent, "leer_piezas");
  });

  it("video para el paciente", () => {
    assert.deepEqual(interpretar("mostrale el video del implante al paciente"), { intent: "educacion", topic: "implante" });
    assert.deepEqual(interpretar("explicale como es un tratamiento de conducto"), { intent: "educacion", topic: "conducto" });
  });

  it("consentimiento", () => {
    assert.deepEqual(interpretar("mandá el consentimiento del implante"), { intent: "consentimiento", topic: "implante" });
    assert.deepEqual(interpretar("consentimiento informado"), { intent: "consentimiento", topic: null });
  });

  it("abrir paciente", () => {
    assert.deepEqual(interpretar("abrí la ficha de Diego Arrechea"), { intent: "abrir_paciente", query: "diego arrechea" });
    assert.deepEqual(interpretar("atendemos a Diego Arrechea"), { intent: "abrir_paciente", query: "diego arrechea" });
  });

  it("confirmar y cancelar", () => {
    assert.equal(interpretar("sí").intent, "confirmar");
    assert.equal(interpretar("dale").intent, "confirmar");
    assert.equal(interpretar("no").intent, "cancelar");
    assert.equal(interpretar("cancelar").intent, "cancelar");
  });

  it("elegir una opcion", () => {
    assert.deepEqual(interpretar("el segundo"), { intent: "elegir", n: 2 });
    assert.deepEqual(interpretar("dos"), { intent: "elegir", n: 2 });
  });

  it("ignora la palabra de activacion", () => {
    const c = interpretar("Hola Odonto, extracción de pieza 18");
    assert.equal(c.intent, "odontograma_pieza");
  });

  it("lo que no entiende no toca nada", () => {
    assert.equal(interpretar("hoy hace mucho calor").intent, "desconocido");
    assert.equal(interpretar("pieza 18").intent, "desconocido");
    assert.equal(interpretar("").intent, "desconocido");
  });

  it("acepta un si aunque venga acompañado o con el eco de la pregunta", () => {
    for (const t of ["sí", "Sí.", "sí dale", "si si", "sí, confirmo", "dale sí", "de acuerdo"]) {
      assert.equal(interpretar(t).intent, "confirmar", t);
    }
    assert.equal(interpretar("Cargo extracción en la pieza 18, estado planificado. ¿Confirmás? Sí").intent, "confirmar");
    assert.equal(interpretar("no, cancelá").intent, "cancelar");
    assert.equal(interpretar("sí no").intent, "desconocido");
    assert.deepEqual(interpretar("Dos."), { intent: "elegir", n: 2 });
  });

  it("cambia de paciente de muchas formas", () => {
    const q = (t: string) => {
      const c = interpretar(t);
      return c.intent === "abrir_paciente" ? c.query : c.intent;
    };
    assert.equal(q("quiero el de Álvarez Pablo"), "alvarez pablo");
    assert.equal(q("el de Álvarez Pablo quiero"), "alvarez pablo");
    assert.equal(q("abrime el odontograma de Paula Álvarez"), "paula alvarez");
    assert.equal(q("la ficha de Gómez"), "gomez");
    assert.equal(q("pasemos a Romero"), "romero");
    assert.equal(q("ahora con Diego Acosta"), "diego acosta");
    assert.equal(q("abrime el odontograma de otro paciente"), "pedir_paciente");
    assert.equal(q("cambiemos de paciente"), "pedir_paciente");
    assert.equal(interpretar("odontograma").intent, "odontograma_ver");
    assert.equal(interpretar("extracción de pieza 18").intent, "odontograma_pieza");
  });

  it("muestra los turnos", () => {
    const t = (x: string) => interpretar(x) as Record<string, unknown>;
    assert.deepEqual(t("mostrame los turnos de hoy"), { intent: "turnos_ver", day: "hoy", mine: false, next: false, read: false, move: 0, status: null, locationQuery: null });
    assert.equal(t("turnos de mañana").day, "manana");
    assert.equal(t("la agenda del jueves").day, "jueves");
    assert.equal(t("¿quién sigue?").next, true);
    assert.equal(t("próximo paciente").next, true);
    assert.equal(t("¿cuándo vuelve el paciente?").mine, true);
    assert.equal(t("leé los turnos de hoy").read, true);
    assert.equal(interpretar("agendale un turno para mañana").intent, "desconocido");
  });

  it("recorre los turnos desde el ultimo nombrado", () => {
    const m = (x: string) => (interpretar(x) as { move?: number }).move;
    assert.equal(m("¿y el que le sigue?"), 1);
    assert.equal(m("¿y después?"), 1);
    assert.equal(m("y el otro"), 1);
    assert.equal(m("¿y el anterior?"), -1);
    assert.equal(m("¿quién sigue?"), 0);
    assert.notEqual(interpretar("y después mandá el presupuesto por whatsapp").intent, "turnos_ver");
  });

  it("cuando vuelve el paciente es de su ficha, no de la agenda", () => {
    const c = (x: string) => interpretar(x) as { intent: string; mine?: boolean; next?: boolean };
    for (const x of ["¿cuál es el siguiente turno en el que tiene que volver?", "¿cuándo vuelve?", "¿cuándo le toca?", "su próximo turno", "¿cuándo tiene que volver el paciente?"]) {
      assert.equal(c(x).mine, true, x);
      assert.equal(c(x).next, true, x);
    }
    assert.equal(c("¿quién sigue?").mine, false);
  });

  it("filtra los turnos por estado", () => {
    const st = (x: string) => (interpretar(x) as { status?: string | null }).status;
    assert.equal(st("mostrame todos los turnos confirmados"), "confirmado");
    assert.equal(st("los turnos sin confirmar de mañana"), "programado");
    assert.equal(st("¿quiénes faltaron hoy?"), "ausente");
    assert.equal(st("¿quién está en sala?"), "en_sala");
    assert.equal(st("turnos cancelados"), "cancelado");
    assert.equal(st("pacientes atendidos hoy"), "completado");
    assert.equal(st("mostrame la agenda"), null);
  });

  it("filtra los turnos por sede si la nombran", () => {
    const sede = (x: string) => (interpretar(x) as { locationQuery?: string | null }).locationQuery;
    assert.equal(sede("los turnos de la sede Norte"), "norte");
    assert.equal(sede("turnos confirmados de la sede centro de mañana"), "centro");
    assert.equal(sede("la agenda de hoy de todas las sedes"), "todas");
    assert.equal(sede("mostrame la agenda"), null);
  });
});
