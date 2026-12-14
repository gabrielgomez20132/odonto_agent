/**
 * Prueba de humo de la API contra una base real.
 *
 *   1. npm run db:up && npm run db:migrate && npm run db:seed
 *   2. npm run start -w @odonto/be
 *   3. npm run test:api -w @odonto/be
 *
 * Firma sus propios tokens de servicio, igual que hace fe/, asi que tambien
 * verifica que el guard y el aislamiento por clinica funcionen.
 */
import { SignJWT } from "jose";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

const env = Object.fromEntries(
  readFileSync(path.resolve(here, "..", "..", ".env"), "utf8")
    .split("\n")
    .filter((line) => line.includes("=") && !line.trim().startsWith("#"))
    .map((line) => {
      const i = line.indexOf("=");
      return [line.slice(0, i).trim(), line.slice(i + 1).trim().replace(/^"|"$/g, "")];
    }),
);

const BASE = (env.API_URL ?? "http://127.0.0.1:4000/api/v1").replace(/\/$/, "");
const secret = new TextEncoder().encode(env.SERVICE_JWT_SECRET);

let pass = 0;
let fail = 0;

function check(name, ok, extra = "") {
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${extra ? "  -> " + extra : ""}`);
  ok ? pass++ : fail++;
}

async function token(user, roleOverride) {
  return new SignJWT({
    email: user.email,
    role: roleOverride ?? user.role,
    clinicId: user.clinicId,
    professionalId: user.professionalId,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuer(env.SERVICE_JWT_ISSUER ?? "odonto-fe")
    .setAudience(env.SERVICE_JWT_AUDIENCE ?? "odonto-be")
    .setIssuedAt()
    .setExpirationTime("60s")
    .sign(secret);
}

async function call(bearer, path, init = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${bearer}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const body = res.status === 204 ? null : await res.json().catch(() => null);
  return { status: res.status, body };
}

async function login(password = "admin1234") {
  const res = await fetch(`${BASE}/auth/verify-credentials`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-service-key": env.SERVICE_JWT_SECRET },
    body: JSON.stringify({ email: env.SEED_ADMIN_EMAIL ?? "admin@odonto.local", password }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

/* ------------------------------------------------------------------ */

const health = await fetch(`${BASE}/health`).catch(() => null);
if (!health?.ok) {
  console.error(`La API no responde en ${BASE}. Levantala con: npm run start -w @odonto/be`);
  process.exit(1);
}

const session = await login();
check("POST /auth/verify-credentials", session.status === 200 && !!session.body?.id, session.body?.email);
const user = session.body;
const t = await token(user);

check("credenciales incorrectas -> 401", (await login("mala")).status === 401);
check("sin token -> 401", (await fetch(`${BASE}/patients`)).status === 401);
check("token invalido -> 401", (await call("basura", "/patients")).status === 401);

const noKey = await fetch(`${BASE}/auth/verify-credentials`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: "admin@odonto.local", password: "admin1234" }),
});
check("login sin clave de servicio -> 401", noKey.status === 401);

const ctx = await call(t, "/clinic/context");
check(
  "GET /clinic/context",
  ctx.status === 200 && ctx.body.locations.length > 0,
  `${ctx.body?.locations?.length} sedes, ${ctx.body?.professionals?.length} profesionales`,
);

const list = await call(t, "/patients?page=1&perPage=5");
check("GET /patients", list.status === 200 && list.body.items.length > 0, `total ${list.body?.total}`);

const search = await call(t, "/patients/search?q=go");
check("GET /patients/search", search.status === 200, `${search.body?.length} resultados`);
check("search con menos de 2 letras -> 400", (await call(t, "/patients/search?q=a")).status === 400);

const dni = String(Math.floor(10000000 + Math.random() * 80000000));
const created = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Api",
    lastName: "Prueba",
    docType: "DNI",
    docNumber: dni,
    mobile: "+54 9 11 1234-5678",
  }),
});
check("POST /patients", created.status === 201, created.body?.id);
const patientId = created.body?.id;

const invalid = await call(t, "/patients", { method: "POST", body: JSON.stringify({ firstName: "A" }) });
check("POST /patients invalido -> 400 con fieldErrors", invalid.status === 400 && !!invalid.body?.fieldErrors);

const dup = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({ firstName: "Otro", lastName: "Paciente", docType: "DNI", docNumber: dni }),
});
check("documento duplicado -> 409", dup.status === 409);

check("GET /patients/:id", (await call(t, `/patients/${patientId}`)).status === 200);

await call(t, `/patients/${patientId}`, { method: "PATCH", body: JSON.stringify({ city: "La Plata" }) });
const patched = await call(t, `/patients/${patientId}`);
check(
  "PATCH parcial no pisa el resto de la ficha",
  patched.body?.city === "La Plata" && patched.body?.mobile === "+54 9 11 1234-5678",
);
check("PATCH vacio -> 400", (await call(t, `/patients/${patientId}`, { method: "PATCH", body: "{}" })).status === 400);

const note = await call(t, `/patients/${patientId}/notes`, {
  method: "POST",
  body: JSON.stringify({ content: "Nota creada por la prueba de la API." }),
});
check("POST /patients/:id/notes", note.status === 201);
check("GET /patients/:id/timeline", (await call(t, `/patients/${patientId}/timeline`)).body?.length >= 1);

const record = await call(t, `/patients/${patientId}/medical-record`, {
  method: "PUT",
  body: JSON.stringify({ allergies: "Penicilina", conditions: { diabetes: true } }),
});
check("PUT /patients/:id/medical-record -> 204", record.status === 204);
check(
  "los antecedentes quedaron guardados",
  (await call(t, `/patients/${patientId}`)).body?.medicalRecord?.allergies === "Penicilina",
);

// El aislamiento por clinica es la garantia mas importante de un multi-tenant.
const otherClinic = await token({ ...user, clinicId: "00000000-0000-4000-8000-000000000000" });
check("otra clinica no ve el paciente -> 404", (await call(otherClinic, `/patients/${patientId}`)).status === 404);

const from = new Date();
from.setHours(0, 0, 0, 0);
const to = new Date();
to.setHours(23, 59, 59, 999);
const agenda = await call(
  t,
  `/appointments?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`,
);
check("GET /appointments", agenda.status === 200, `${agenda.body?.length} turnos hoy`);

const loc = ctx.body.locations[0];
const horariosIniciales = await call(t, "/schedule");
const atiendeAca = horariosIniciales.body.professionals.find((p) =>
  p.hours.some((hour) => hour.locationId === loc.id),
);
const prof =
  ctx.body.professionals.find((p) => p.id === atiendeAca?.professionalId) ??
  ctx.body.professionals[0];
const chair = ctx.body.chairs.find((c) => c.locationId === loc.id);
const proximoHabil = () => {
  const date = new Date(Date.now() + 86_400_000);
  while (date.getDay() === 0 || date.getDay() === 6) date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
};
let tomorrow = proximoHabil();
const base = {
  patientId,
  professionalId: prof.id,
  locationId: loc.id,
  chairId: chair.id,
  date: tomorrow,
  time: "09:05",
  durationMin: 30,
  status: "programado",
};

// La agenda del seed ya tiene turnos en el horario de atencion, asi que se
// prueban varios dias y varios horarios hasta encontrar un hueco libre.
let appt = { status: 0, body: null };
for (let dia = 0; dia < 5 && appt.status !== 201; dia++) {
  const fecha = new Date(`${tomorrow}T12:00:00`);
  fecha.setDate(fecha.getDate() + dia);
  while (fecha.getDay() === 0 || fecha.getDay() === 6) fecha.setDate(fecha.getDate() + 1);
  base.date = fecha.toISOString().slice(0, 10);

  for (let intento = 0; intento < 10 && appt.status !== 201; intento++) {
    base.time = `${String(9 + intento).padStart(2, "0")}:${Math.random() < 0.5 ? "05" : "35"}`;
    appt = await call(t, "/appointments", { method: "POST", body: JSON.stringify(base) });
  }
}
tomorrow = base.date;
check("POST /appointments", appt.status === 201, `${base.date} ${base.time}`);

const conflict = await call(t, "/appointments", { method: "POST", body: JSON.stringify(base) });
check("turno superpuesto -> 409 con conflicts", conflict.status === 409 && conflict.body?.conflicts?.length > 0);

const forced = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({ ...base, force: true }),
});
check("turno superpuesto con force -> 201", forced.status === 201);

check("GET /reminders (encolados al agendar)", (await call(t, "/reminders")).body?.length > 0);
check("GET /reminders/templates", (await call(t, "/reminders/templates")).body?.length > 0);

const status = await call(t, `/appointments/${appt.body.id}/status`, {
  method: "PATCH",
  body: JSON.stringify({ status: "confirmado" }),
});
check("PATCH /appointments/:id/status -> 204", status.status === 204);
check("DELETE /appointments/:id -> 204", (await call(t, `/appointments/${forced.body.id}`, { method: "DELETE" })).status === 204);
// El turno de prueba tambien se borra: si no, la corrida siguiente se
// superpone consigo misma y el 409 aparece donde no corresponde.
await call(t, `/appointments/${appt.body.id}`, { method: "DELETE" });

check("GET /analytics/today", (await call(t, "/analytics/today")).status === 200);
check("GET /analytics/month", (await call(t, "/analytics/month")).status === 200);
check(
  "GET /analytics/monthly-activity",
  (await call(t, "/analytics/monthly-activity")).body?.every((p) => "newPatients" in p),
);

const reception = await token(user, "recepcion");
check("recepcion no ve /analytics/month -> 403", (await call(reception, "/analytics/month")).status === 403);
check("recepcion si ve /analytics/today", (await call(reception, "/analytics/today")).status === 200);
check(
  "recepcion no archiva pacientes -> 403",
  (await call(reception, `/patients/${patientId}`, { method: "DELETE" })).status === 403,
);
check("DELETE /patients/:id (owner) -> 204", (await call(t, `/patients/${patientId}`, { method: "DELETE" })).status === 204);

/* --- Odontograma -------------------------------------------------- */

const odontoPatient = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Odonto",
    lastName: "Prueba",
    docType: "DNI",
    docNumber: String(Math.floor(10000000 + Math.random() * 80000000)),
  }),
});
const odontoId = odontoPatient.body?.id;
check("paciente para el odontograma", odontoPatient.status === 201);

const emptyChart = await call(t, `/patients/${odontoId}/odontogram`);
check(
  "GET odontograma vacio",
  emptyChart.status === 200 && emptyChart.body.teeth.length === 0 && emptyChart.body.findings.length === 0,
);

const caries = await call(t, `/patients/${odontoId}/odontogram/findings`, {
  method: "POST",
  body: JSON.stringify({
    toothNumber: 16,
    finding: "caries",
    state: "diagnosticado",
    surfaces: ["oclusal", "mesial"],
  }),
});
check("POST caries en la pieza 16", caries.status === 201 && !!caries.body.id);

const badTooth = await call(t, `/patients/${odontoId}/odontogram/findings`, {
  method: "POST",
  body: JSON.stringify({ toothNumber: 99, finding: "caries" }),
});
check("pieza inexistente -> 400", badTooth.status === 400);

const withCaries = await call(t, `/patients/${odontoId}/odontogram`);
check(
  "el hallazgo vuelve con sus caras",
  withCaries.body?.findings?.[0]?.surfaces?.length === 2 &&
    withCaries.body.findings[0].state === "diagnosticado",
);
check("un hallazgo pendiente no tiene fecha de realizacion", withCaries.body?.findings?.[0]?.performedAt === null);

const done = await call(t, `/odontogram/findings/${caries.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ state: "realizado", finding: "restauracion", material: "Composite" }),
});
check("PATCH a realizado", done.status === 200);

const afterDone = await call(t, `/patients/${odontoId}/odontogram`);
check(
  "al pasar a realizado se sella la fecha",
  afterDone.body?.findings?.[0]?.state === "realizado" && afterDone.body.findings[0].performedAt !== null,
);

const state = await call(t, `/patients/${odontoId}/odontogram/teeth/26`, {
  method: "PUT",
  body: JSON.stringify({ status: "corona", mobility: 2, dentition: "permanente" }),
});
check("PUT estado de la pieza 26", state.status === 200 && state.body.status === "corona");

const stateAgain = await call(t, `/patients/${odontoId}/odontogram/teeth/26`, {
  method: "PUT",
  body: JSON.stringify({ status: "implante", mobility: 0, dentition: "permanente" }),
});
const chartAfter = await call(t, `/patients/${odontoId}/odontogram`);
check(
  "el estado de la pieza se actualiza en vez de duplicarse",
  stateAgain.status === 200 && chartAfter.body.teeth.filter((x) => x.toothNumber === 26).length === 1,
);

const otherClinicChart = await call(otherClinic, `/patients/${odontoId}/odontogram`);
check("otra clinica no ve el odontograma -> 404", otherClinicChart.status === 404);

/* --- Periodontograma ---------------------------------------------- */

const measurement = (tooth, depths, bleeding) => ({
  toothNumber: tooth,
  probingDepth: depths,
  gingivalMargin: [0, 0, 0, 0, 0, 0],
  bleeding,
  plaque: [true, false, false, true, false, false],
  suppuration: [false, false, false, false, false, false],
  mobility: 0,
  furcation: 0,
  isMissing: false,
  implant: false,
});

const perio = await call(t, `/patients/${odontoId}/periodontal`, {
  method: "POST",
  body: JSON.stringify({
    diagnosis: "Periodontitis estadio II",
    measurements: [
      measurement(16, [3, 2, 5, 4, 3, 3], [true, false, true, false, false, false]),
      measurement(11, [2, 2, 2, 2, 2, 2], [false, false, false, false, false, false]),
    ],
  }),
});
check("POST periodontograma", perio.status === 201 && !!perio.body.id);

const perioDetail = await call(t, `/periodontal/${perio.body.id}`);
check("GET periodontograma con mediciones", perioDetail.status === 200 && perioDetail.body.measurements.length === 2);
// 2 sitios con placa por pieza sobre 6 sitios: 4 de 12 = 33%
check(
  "los indices se calculan en el servidor",
  perioDetail.body.plaqueIndex === 33 && perioDetail.body.bleedingIndex === 17,
  `placa ${perioDetail.body.plaqueIndex}% sangrado ${perioDetail.body.bleedingIndex}%`,
);

const perioList = await call(t, `/patients/${odontoId}/periodontal`);
check(
  "el resumen cuenta los sitios profundos",
  perioList.body?.[0]?.deepSites === 2,
  `${perioList.body?.[0]?.deepSites} sitios >=4mm`,
);

const perioUpdate = await call(t, `/patients/${odontoId}/periodontal/${perio.body.id}`, {
  method: "PUT",
  body: JSON.stringify({
    measurements: [measurement(16, [2, 2, 2, 2, 2, 2], [false, false, false, false, false, false])],
  }),
});
const perioAfter = await call(t, `/periodontal/${perio.body.id}`);
check(
  "actualizar reemplaza todas las mediciones",
  perioUpdate.status === 200 && perioAfter.body.measurements.length === 1,
);

const badPerio = await call(t, `/patients/${odontoId}/periodontal`, {
  method: "POST",
  body: JSON.stringify({ measurements: [{ toothNumber: 16, probingDepth: [1, 2, 3] }] }),
});
check("mediciones con menos de 6 sitios -> 400", badPerio.status === 400);

check(
  "DELETE periodontograma -> 204",
  (await call(t, `/periodontal/${perio.body.id}`, { method: "DELETE" })).status === 204,
);
check(
  "DELETE hallazgo -> 204",
  (await call(t, `/odontogram/findings/${caries.body.id}`, { method: "DELETE" })).status === 204,
);
await call(t, `/patients/${odontoId}`, { method: "DELETE" });

/* --- Plan de tratamiento y cuenta corriente ------------------------ */

const payer = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Cuenta",
    lastName: "Prueba",
    docType: "DNI",
    docNumber: String(Math.floor(10000000 + Math.random() * 80000000)),
  }),
});
const payerId = payer.body?.id;
check("paciente para la cuenta corriente", payer.status === 201);

const emptyAccount = await call(t, `/patients/${payerId}/account`);
check(
  "cuenta nueva en cero",
  emptyAccount.status === 200 && emptyAccount.body.balance === 0 && emptyAccount.body.movements.length === 0,
);

const plan = await call(t, `/patients/${payerId}/treatment-plans`, {
  method: "POST",
  body: JSON.stringify({ name: "Rehabilitacion sector posterior" }),
});
check("POST plan de tratamiento", plan.status === 201 && !!plan.body.id);

// Practica que necesita pieza: sin pieza tiene que rebotar.
const toothPractice = ctx.body.practices.find((p) => p.requiresTooth);
const plainPractice = ctx.body.practices.find((p) => !p.requiresTooth);

const missingTooth = await call(t, `/treatment-plans/${plan.body.id}/items`, {
  method: "POST",
  body: JSON.stringify({ practiceId: toothPractice.id, unitPrice: 1000, patientAmount: 1000 }),
});
check("practica que exige pieza sin pieza -> 400", missingTooth.status === 400);

const suggestion = await call(t, `/patients/${payerId}/price?practiceId=${plainPractice.id}`);
check(
  "precio sugerido del nomenclador",
  suggestion.status === 200 && suggestion.body.unitPrice > 0,
  `${suggestion.body?.unitPrice} (${suggestion.body?.source})`,
);

const item1 = await call(t, `/treatment-plans/${plan.body.id}/items`, {
  method: "POST",
  body: JSON.stringify({
    practiceId: toothPractice.id,
    toothNumber: 46,
    quantity: 1,
    unitPrice: 30000,
    coveredAmount: 10000,
    patientAmount: 20000,
  }),
});
check("POST practica con pieza", item1.status === 201);

const item2 = await call(t, `/treatment-plans/${plan.body.id}/items`, {
  method: "POST",
  body: JSON.stringify({
    practiceId: plainPractice.id,
    quantity: 2,
    unitPrice: 5000,
    coveredAmount: 0,
    patientAmount: 10000,
  }),
});
check("POST segunda practica", item2.status === 201);

const planDetail = await call(t, `/treatment-plans/${plan.body.id}`);
check(
  "los totales del plan suman bien",
  planDetail.body?.totalAmount === 40000 &&
    planDetail.body?.coveredAmount === 10000 &&
    planDetail.body?.patientAmount === 30000,
  `total ${planDetail.body?.totalAmount} / paciente ${planDetail.body?.patientAmount}`,
);

// Presupuestar sobre una pieza deja la marca en el odontograma.
const chartAfterPlan = await call(t, `/patients/${payerId}/odontogram`);
const planned = chartAfterPlan.body?.findings?.find((f) => f.toothNumber === 46);
check("presupuestar marca la pieza en el odontograma", !!planned && planned.state === "planificado");

const stillZero = await call(t, `/patients/${payerId}/account`);
check(
  "lo presupuestado no genera deuda todavia",
  stillZero.body.balance === 0 && stillZero.body.budgeted === 30000,
  `presupuestado ${stillZero.body?.budgeted}`,
);

const doneItem = await call(t, `/treatment-items/${item1.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ status: "realizado" }),
});
check("marcar la practica como realizada", doneItem.status === 200);

const chartAfterDone = await call(t, `/patients/${payerId}/odontogram`);
const performed = chartAfterDone.body?.findings?.find((f) => f.toothNumber === 46);
check("realizarla pasa la pieza a realizado en el odontograma", performed?.state === "realizado");

const withDebt = await call(t, `/patients/${payerId}/account`);
check(
  "la practica realizada genera la deuda",
  withDebt.body.charged === 20000 && withDebt.body.balance === 20000 && withDebt.body.budgeted === 10000,
  `debe ${withDebt.body?.balance}`,
);

const partial = await call(t, `/patients/${payerId}/payments`, {
  method: "POST",
  body: JSON.stringify({ amount: 8000, method: "efectivo" }),
});
check("POST cobro parcial", partial.status === 201);

const afterPartial = await call(t, `/patients/${payerId}/account`);
check(
  "el saldo baja con el cobro",
  afterPartial.body.paid === 8000 && afterPartial.body.balance === 12000,
  `pago 8000, debe ${afterPartial.body?.balance}`,
);

const refund = await call(t, `/patients/${payerId}/payments`, {
  method: "POST",
  body: JSON.stringify({ amount: 3000, method: "efectivo", isRefund: true }),
});
const afterRefund = await call(t, `/patients/${payerId}/account`);
check(
  "una devolucion vuelve a subir el saldo",
  refund.status === 201 && afterRefund.body.paid === 5000 && afterRefund.body.balance === 15000,
  `debe ${afterRefund.body?.balance}`,
);

check(
  "los movimientos listan cargos y pagos",
  afterRefund.body.movements.length === 3 &&
    afterRefund.body.movements.some((m) => m.kind === "cargo") &&
    afterRefund.body.movements.some((m) => m.kind === "pago"),
  `${afterRefund.body?.movements?.length} movimientos`,
);

const timelineMoney = await call(t, `/patients/${payerId}/timeline`);
check(
  "la evolucion incluye el cargo y los pagos con importe",
  timelineMoney.body.some((e) => e.kind === "cargo" && e.amount === 20000) &&
    timelineMoney.body.some((e) => e.kind === "pago"),
);

const cantDeleteDone = await call(t, `/treatment-items/${item1.body.id}`, { method: "DELETE" });
check("no se puede borrar una practica realizada -> 400", cantDeleteDone.status === 400);

const cantDeletePlan = await call(t, `/treatment-plans/${plan.body.id}`, { method: "DELETE" });
check("no se puede borrar un plan con practicas realizadas -> 400", cantDeletePlan.status === 400);

const accepted = await call(t, `/treatment-plans/${plan.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ status: "aceptado" }),
});
const acceptedPlan = await call(t, `/treatment-plans/${plan.body.id}`);
check(
  "aceptar el plan sella la fecha",
  accepted.status === 200 && acceptedPlan.body.acceptedAt !== null,
);

const otherClinicPlan = await call(otherClinic, `/treatment-plans/${plan.body.id}`);
check("otra clinica no ve el plan -> 404", otherClinicPlan.status === 404);

// Borrar una practica planificada tambien borra su marca del odontograma.
const removed = await call(t, `/treatment-items/${item2.body.id}`, { method: "DELETE" });
check("borrar una practica planificada -> 204", removed.status === 204);

await call(t, `/patients/${payerId}`, { method: "DELETE" });


/* --- Consentimiento informado -------------------------------------- */

const templates = await call(t, "/consent-templates");
check(
  "GET /consent-templates trae las plantillas del seed",
  templates.status === 200 && templates.body.length >= 5,
  `${templates.body?.length} plantillas`,
);

const general = templates.body.find((tpl) => tpl.code === "GENERAL");
check("la plantilla general arranca en version 1", general?.version === 1 && general?.isActive === true);

const recepcion = await token(user, "recepcion");
const tplForbidden = await call(recepcion, "/consent-templates", {
  method: "POST",
  body: JSON.stringify({ code: "NOPE", title: "No deberia", body: "x".repeat(40) }),
});
check("recepcion no crea plantillas -> 403", tplForbidden.status === 403);

const tplCreated = await call(t, "/consent-templates", {
  method: "POST",
  body: JSON.stringify({
    code: "prueba_api",
    title: "Plantilla de prueba",
    body: "Yo, {{paciente}}, documento {{documento}}, autorizo la practica indicada por {{profesional}}.",
    footer: "Lei y entendi lo que firmo.",
  }),
});
check(
  "POST /consent-templates normaliza el codigo a mayusculas",
  tplCreated.status === 201 && tplCreated.body.code === "PRUEBA_API",
  tplCreated.body?.code,
);

const tplDuplicate = await call(t, "/consent-templates", {
  method: "POST",
  body: JSON.stringify({ code: "PRUEBA_API", title: "Repetida", body: "x".repeat(40) }),
});
check("codigo de plantilla repetido -> 409", tplDuplicate.status === 409);

const tplTouched = await call(t, `/consent-templates/${tplCreated.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ isActive: true }),
});
check("editar solo el estado no sube la version", tplTouched.body?.version === 1, `v${tplTouched.body?.version}`);

const tplEdited = await call(t, `/consent-templates/${tplCreated.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ body: "Yo, {{paciente}}, presto mi consentimiento para el tratamiento propuesto." }),
});
check("cambiar el texto sube la version", tplEdited.body?.version === 2, `v${tplEdited.body?.version}`);

const signer = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Firma",
    lastName: "Prueba",
    docType: "DNI",
    docNumber: String(Math.floor(10000000 + Math.random() * 80000000)),
  }),
});
const signerId = signer.body?.id;
check("paciente para consentimientos", signer.status === 201);

const emptyConsent = await call(t, `/patients/${signerId}/consents`, {
  method: "POST",
  body: JSON.stringify({}),
});
check("consentimiento sin plantilla ni texto -> 400", emptyConsent.status === 400);

const consent = await call(t, `/patients/${signerId}/consents`, {
  method: "POST",
  body: JSON.stringify({ templateId: general.id }),
});
check(
  "POST consentimiento desde plantilla -> 201 pendiente",
  consent.status === 201 && consent.body.status === "pendiente",
  consent.body?.title,
);

check(
  "el texto resuelve las marcas del paciente",
  !consent.body.body.includes("{{") && consent.body.body.includes("Firma Prueba"),
);

check(
  "guarda con que version de la plantilla se emitio",
  consent.body.templateVersion === general.version && consent.body.templateCode === "GENERAL",
);

const pdfEarly = await fetch(`${BASE}/consents/${consent.body.id}/pdf`, {
  headers: { Authorization: `Bearer ${t}` },
});
check("PDF antes de firmar -> 404", pdfEarly.status === 404);

const strokes = [
  Array.from({ length: 40 }, (_, i) => ({ x: i / 60, y: 0.5 + Math.sin(i / 4) * 0.25 })),
  Array.from({ length: 12 }, (_, i) => ({ x: 0.7 + i / 60, y: 0.4 + i / 40 })),
];

const shortSignature = await call(t, `/consents/${consent.body.id}/sign`, {
  method: "POST",
  body: JSON.stringify({
    signerName: "Firma Prueba",
    signerDocument: "30111222",
    signerRelation: "paciente",
    signature: [[{ x: 0.1, y: 0.1 }]],
  }),
});
check("firma demasiado corta -> 400", shortSignature.status === 400);

const signed = await call(t, `/consents/${consent.body.id}/sign`, {
  method: "POST",
  headers: { "x-client-ip": "192.0.2.44" },
  body: JSON.stringify({
    signerName: "Firma Prueba",
    signerDocument: "30111222",
    signerRelation: "paciente",
    signature: strokes,
  }),
});
check(
  "firmar deja fecha, IP y archivo",
  signed.status === 201 &&
    signed.body.status === "firmado" &&
    !!signed.body.signedAt &&
    signed.body.signedIp === "192.0.2.44" &&
    !!signed.body.fileId,
  signed.body?.signedIp,
);

check(
  "la firma queda guardada como trazos",
  Array.isArray(signed.body.signature) && signed.body.signature.length === 2,
);

const pdf = await fetch(`${BASE}/consents/${consent.body.id}/pdf`, {
  headers: { Authorization: `Bearer ${t}` },
});
const pdfBytes = Buffer.from(await pdf.arrayBuffer());
check(
  "GET /consents/:id/pdf devuelve un PDF",
  pdf.status === 200 &&
    pdf.headers.get("content-type") === "application/pdf" &&
    pdfBytes.subarray(0, 5).toString() === "%PDF-" &&
    pdfBytes.includes("%%EOF") &&
    pdfBytes.byteLength > 1500,
  `${pdfBytes.byteLength} bytes`,
);

const signTwice = await call(t, `/consents/${consent.body.id}/sign`, {
  method: "POST",
  body: JSON.stringify({
    signerName: "Firma Prueba",
    signerDocument: "30111222",
    signerRelation: "paciente",
    signature: strokes,
  }),
});
check("firmar dos veces -> 409", signTwice.status === 409);

const deleteSigned = await call(t, `/consents/${consent.body.id}`, { method: "DELETE" });
check("borrar un consentimiento firmado -> 409", deleteSigned.status === 409);

const consentTimeline = await call(t, `/patients/${signerId}/timeline`);
check(
  "la evolucion muestra el consentimiento una sola vez",
  consentTimeline.body.filter((e) => e.kind === "consentimiento").length === 1 &&
    !consentTimeline.body.some((e) => e.kind === "estudio"),
);

const consentFiles = await call(t, `/patient-files?patientId=${signerId}`);
check(
  "el PDF queda archivado en la historia del paciente",
  consentFiles.body.items.length === 1 && consentFiles.body.items[0].kind === "consentimiento",
);

const otherClinicConsent = await call(otherClinic, `/consents/${consent.body.id}`);
check("otra clinica no ve el consentimiento -> 404", otherClinicConsent.status === 404);

const revoked = await call(t, `/consents/${consent.body.id}/revoke`, {
  method: "POST",
  body: JSON.stringify({ reason: "El paciente cambio de opinion" }),
});
check(
  "anular deja el motivo y la fecha",
  revoked.status === 201 && revoked.body.status === "anulado" && !!revoked.body.revokedAt,
);

const pdfAfterRevoke = await fetch(`${BASE}/consents/${consent.body.id}/pdf`, {
  headers: { Authorization: `Bearer ${t}` },
});
check("el PDF de un consentimiento anulado sigue disponible", pdfAfterRevoke.status === 200);

const usedTemplate = await call(t, `/consent-templates/${general.id}`, { method: "DELETE" });
check("no se borra una plantilla ya usada -> 409", usedTemplate.status === 409);

const unusedTemplate = await call(t, `/consent-templates/${tplCreated.body.id}`, { method: "DELETE" });
check("una plantilla sin usar se borra -> 204", unusedTemplate.status === 204);

const draft = await call(t, `/patients/${signerId}/consents`, {
  method: "POST",
  body: JSON.stringify({ title: "Consentimiento a medida", body: "Texto propio para {{paciente}}. ".repeat(3) }),
});
check("consentimiento con texto propio -> 201", draft.status === 201 && draft.body.templateId === null);
check("borrar un consentimiento sin firmar -> 204", (await call(t, `/consents/${draft.body.id}`, { method: "DELETE" })).status === 204);

await call(t, `/patients/${signerId}`, { method: "DELETE" });


/* --- Nomenclador: practicas ---------------------------------------- */

const practiceList = await call(t, "/practices");
check(
  "GET /practices trae el nomenclador",
  practiceList.status === 200 && practiceList.body.length > 0,
  `${practiceList.body?.length} practicas`,
);

const practiceForbidden = await call(recepcion, "/practices", {
  method: "POST",
  body: JSON.stringify({ code: "NOPE", name: "No deberia" }),
});
check("recepcion no crea practicas -> 403", practiceForbidden.status === 403);

const newPractice = await call(t, "/practices", {
  method: "POST",
  body: JSON.stringify({
    code: "E2E.01",
    name: "Practica de prueba",
    category: "Pruebas",
    basePrice: "15.500,75",
    defaultDurationMin: 45,
    requiresSurfaces: true,
    requiresTooth: true,
  }),
});
check(
  "POST /practices interpreta el precio con formato local",
  newPractice.status === 201 && newPractice.body.basePrice === 15500.75,
  String(newPractice.body?.basePrice),
);

const duplicatedPractice = await call(t, "/practices", {
  method: "POST",
  body: JSON.stringify({ code: "E2E.01", name: "Repetida" }),
});
check("codigo de practica repetido -> 409", duplicatedPractice.status === 409);

const patchedPractice = await call(t, `/practices/${newPractice.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ basePrice: 20000 }),
});
check(
  "PATCH /practices cambia el arancel",
  patchedPractice.status === 200 && patchedPractice.body.basePrice === 20000,
);

const searched = await call(t, "/practices?q=E2E");
check("GET /practices?q= filtra", searched.body.length === 1 && searched.body[0].code === "E2E.01");

await call(t, `/practices/${newPractice.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ isActive: false }),
});
check("una practica inactiva no sale por defecto", (await call(t, "/practices?q=E2E")).body.length === 0);
check(
  "includeInactive la vuelve a mostrar",
  (await call(t, "/practices?q=E2E&includeInactive=true")).body.length === 1,
);

const usedPractice = practiceList.body.find((p) => p.usageCount > 0);
const cantDeleteUsed = await call(t, `/practices/${usedPractice.id}`, { method: "DELETE" });
check("no se borra una practica ya usada -> 409", cantDeleteUsed.status === 409, usedPractice?.name);

check(
  "una practica sin uso se borra -> 204",
  (await call(t, `/practices/${newPractice.body.id}`, { method: "DELETE" })).status === 204,
);

/* --- Importacion del nomenclador ------------------------------------ */

const importText = [
  "codigo;practica;categoria;precio;duracion;pieza",
  "IMP.01;Consulta importada;Importadas;12.000,50;20;no",
  "IMP.02;Obturacion importada;Importadas;$ 28.500;45;si",
  ";Fila sin codigo;Importadas;1000;30;no",
  "IMP.01;Codigo repetido;Importadas;500;30;no",
].join("\n");

const dry = await call(t, "/practices/import", {
  method: "POST",
  body: JSON.stringify({ text: importText, dryRun: true }),
});
check(
  "import dryRun previsualiza sin escribir",
  dry.status === 201 && dry.body.created === 2 && dry.body.problems.length === 2,
  `${dry.body?.created} nuevas, ${dry.body?.problems?.length} problemas`,
);
check("dryRun no toco la base", (await call(t, "/practices?q=IMP.")).body.length === 0);
check(
  "lee el precio con separador de miles y simbolo",
  dry.body.preview.find((r) => r.code === "IMP.01").basePrice === 12000.5 &&
    dry.body.preview.find((r) => r.code === "IMP.02").basePrice === 28500,
);
check(
  "el si/no de la planilla marca la pieza",
  dry.body.preview.find((r) => r.code === "IMP.02").requiresTooth === true &&
    dry.body.preview.find((r) => r.code === "IMP.01").requiresTooth === false,
);

const osImported = await call(t, "/practices/import", {
  method: "POST",
  body: JSON.stringify({ text: importText, dryRun: false }),
});
check("import real crea las practicas", osImported.body.created === 2);
check("las practicas importadas ya estan", (await call(t, "/practices?q=IMP.")).body.length === 2);

const reimport = await call(t, "/practices/import", {
  method: "POST",
  body: JSON.stringify({
    text: "IMP.01\tConsulta importada\t14000\tImportadas",
    dryRun: false,
  }),
});
check(
  "reimportar por tabulado y sin encabezado actualiza",
  reimport.body.updated === 1 && reimport.body.created === 0,
  `${reimport.body?.updated} actualizadas`,
);
check(
  "el precio quedo actualizado",
  (await call(t, "/practices?q=IMP.01")).body[0].basePrice === 14000,
);

const noUpdate = await call(t, "/practices/import", {
  method: "POST",
  body: JSON.stringify({
    text: "codigo,practica,precio\nIMP.01,Otro nombre,99999",
    dryRun: false,
    updateExisting: false,
  }),
});
check(
  "con updateExisting apagado no pisa lo que ya existe",
  noUpdate.body.updated === 0 && noUpdate.body.skipped === 1,
);

/* --- Obras sociales, planes y arancel pactado ----------------------- */

const insurerList = await call(t, "/insurers");
check(
  "GET /insurers trae las obras sociales con sus planes",
  insurerList.status === 200 && insurerList.body.length > 0 && insurerList.body[0].plans.length >= 0,
  `${insurerList.body?.length} obras sociales`,
);

const insurer = await call(t, "/insurers", {
  method: "POST",
  body: JSON.stringify({ name: "Obra Social E2E", code: "E2E", email: "mesa@e2e.test" }),
});
check("POST /insurers", insurer.status === 201 && insurer.body.plans.length === 0);

const badEmail = await call(t, "/insurers", {
  method: "POST",
  body: JSON.stringify({ name: "Mal mail", email: "no-es-un-mail" }),
});
check("email invalido -> 400 con fieldErrors", badEmail.status === 400 && !!badEmail.body?.fieldErrors);

const osPlan = await call(t, `/insurers/${insurer.body.id}/plans`, {
  method: "POST",
  body: JSON.stringify({ name: "Plan E2E", code: "E2E-1" }),
});
check("POST plan de la obra social", osPlan.status === 201 && osPlan.body.pricedCount === 0);

const osPrices = await call(t, `/insurance-plans/${osPlan.body.id}/prices`);
check(
  "el arancel del plan lista todas las practicas activas",
  osPrices.status === 200 &&
    osPrices.body.rows.length > 0 &&
    osPrices.body.rows.every((row) => row.coveredAmount === null),
  `${osPrices.body?.rows?.length} practicas sin pactar`,
);

const targetPractice = osPrices.body.rows.find((row) => row.basePrice > 0);
const osPriced = await call(t, `/insurance-plans/${osPlan.body.id}/prices`, {
  method: "PUT",
  body: JSON.stringify({
    practiceId: targetPractice.practiceId,
    coveredAmount: 8000,
    patientAmount: "2.500,50",
    requiresAuthorization: true,
  }),
});
const pricedRow = osPriced.body.rows.find((row) => row.practiceId === targetPractice.practiceId);
check(
  "PUT pacta el precio de una practica",
  osPriced.status === 200 &&
    pricedRow.coveredAmount === 8000 &&
    pricedRow.patientAmount === 2500.5 &&
    pricedRow.requiresAuthorization === true,
);

const osSuggestion = await call(
  t,
  `/patients/${patientId}/price?practiceId=${targetPractice.practiceId}&insurancePlanId=${osPlan.body.id}`,
);
check(
  "el presupuesto toma el precio pactado del plan",
  osSuggestion.body.source === "plan" &&
    osSuggestion.body.patientAmount === 2500.5 &&
    osSuggestion.body.requiresAuthorization === true,
  `${osSuggestion.body?.source} / paciente ${osSuggestion.body?.patientAmount}`,
);

const bulkMissing = await call(t, `/insurance-plans/${osPlan.body.id}/prices/bulk`, {
  method: "POST",
  body: JSON.stringify({ coveredPct: 70, onlyMissing: true }),
});
const untouched = bulkMissing.body.rows.find((row) => row.practiceId === targetPractice.practiceId);
check(
  "la carga masiva con onlyMissing no pisa lo cargado a mano",
  untouched.coveredAmount === 8000 && untouched.patientAmount === 2500.5,
);

const filled = bulkMissing.body.rows.find(
  (row) => row.practiceId !== targetPractice.practiceId && row.basePrice > 0,
);
check(
  "completa el resto con el porcentaje pedido",
  Math.abs(filled.coveredAmount - filled.basePrice * 0.7) < 0.02 &&
    Math.abs(filled.coveredAmount + filled.patientAmount - filled.basePrice) < 0.02,
  `${filled?.coveredAmount} + ${filled?.patientAmount} = ${filled?.basePrice}`,
);

const bulkAll = await call(t, `/insurance-plans/${osPlan.body.id}/prices/bulk`, {
  method: "POST",
  body: JSON.stringify({ coveredPct: 100, chargeRemainderToPatient: false, onlyMissing: false }),
});
check(
  "sin onlyMissing pisa todo y deja el coseguro en cero",
  bulkAll.body.rows.every((row) => row.patientAmount === 0) &&
    bulkAll.body.rows.every((row) => row.coveredAmount === row.basePrice),
);

const planAfterBulk = (await call(t, "/insurers")).body.find((i) => i.id === insurer.body.id);
check(
  "el plan informa cuantas practicas tiene pactadas",
  planAfterBulk.plans[0].pricedCount === bulkAll.body.rows.length,
  `${planAfterBulk?.plans?.[0]?.pricedCount} pactadas`,
);

check(
  "sacar el precio pactado -> 204",
  (await call(t, `/insurance-plans/${osPlan.body.id}/prices/${targetPractice.practiceId}`, {
    method: "DELETE",
  })).status === 204,
);
const afterClear = await call(t, `/insurance-plans/${osPlan.body.id}/prices`);
check(
  "sin precio pactado vuelve a valer el arancel propio",
  afterClear.body.rows.find((row) => row.practiceId === targetPractice.practiceId).coveredAmount === null,
);

const usedInsurer = insurerList.body.find((i) => i.patientsCount > 0);
check(
  "no se borra una obra social con pacientes -> 409",
  (await call(t, `/insurers/${usedInsurer.id}`, { method: "DELETE" })).status === 409,
  usedInsurer?.name,
);

check(
  "otra clinica no ve el plan -> 404 (nomenclador)",
  (await call(otherClinic, `/insurance-plans/${osPlan.body.id}/prices`)).status === 404,
);

check(
  "borrar el plan de prueba -> 204",
  (await call(t, `/insurance-plans/${osPlan.body.id}`, { method: "DELETE" })).status === 204,
);
check(
  "borrar la obra social de prueba -> 204",
  (await call(t, `/insurers/${insurer.body.id}`, { method: "DELETE" })).status === 204,
);

for (const row of (await call(t, "/practices?q=IMP.&includeInactive=true")).body) {
  await call(t, `/practices/${row.id}`, { method: "DELETE" });
}


/* --- Calendario de los profesionales -------------------------------- */

const calStatus = await call(t, "/calendar/status");
check(
  "GET /calendar/status informa el driver",
  calStatus.status === 200 && ["google", "simulado"].includes(calStatus.body.driver),
  `driver ${calStatus.body?.driver}, tokens ${calStatus.body?.canStoreTokens}`,
);
check("arranca sin calendarios conectados", calStatus.body.accounts.length === 0);

const calProfessional = ctx.body.professionals[0];
const calProfessional2 = ctx.body.professionals[1];

const googleSinToken = await call(t, "/calendar/accounts", {
  method: "POST",
  body: JSON.stringify({ professionalId: calProfessional.id, provider: "google" }),
});
check(
  "conectar Google sin refresh token -> 400",
  googleSinToken.status === 400,
  googleSinToken.body?.message?.slice(0, 60),
);

const account = await call(t, "/calendar/accounts", {
  method: "POST",
  body: JSON.stringify({
    professionalId: calProfessional.id,
    provider: "simulado",
    calendarId: "primary",
    accountEmail: "dra@simulado.local",
  }),
});
check(
  "conectar en modo simulado -> 201 listo para sincronizar",
  account.status === 201 && account.body.isReady === true && account.body.syncEnabled === true,
);
check(
  "el nombre del paciente no viaja por defecto",
  account.body.includePatientName === false,
);

// Conectar encola la agenda futura del profesional.
check("al conectar se encola la agenda futura", account.body.pending > 0, `${account.body?.pending} turnos`);

const tokenAccount = await call(t, "/calendar/accounts", {
  method: "POST",
  body: JSON.stringify({
    professionalId: calProfessional2.id,
    provider: "google",
    refreshToken: "refresh-de-prueba",
    accessToken: "access-de-prueba",
    expiresIn: 3600,
    accountEmail: "dr@ejemplo.test",
  }),
});
check("conectar con tokens -> 201", tokenAccount.status === 201 && tokenAccount.body.isReady === true);
check(
  "los tokens nunca salen por la API",
  !JSON.stringify(tokenAccount.body).includes("refresh-de-prueba") &&
    !JSON.stringify(tokenAccount.body).includes("access-de-prueba"),
);

const firstSync = await call(t, "/calendar/sync", { method: "POST" });
check(
  "POST /calendar/sync publica lo pendiente",
  firstSync.status === 201 && firstSync.body.ok > 0,
  `${firstSync.body?.ok} ok, ${firstSync.body?.failed} con error`,
);

const queueAfterSync = await call(t, "/calendar/queue");
const syncedRow = queueAfterSync.body.find((row) => row.status === "sincronizado");
check(
  "la cola queda sincronizada y con id externo",
  !!syncedRow && !!syncedRow.externalId && syncedRow.action === "actualizar",
  syncedRow?.externalId,
);

const accountsAfter = await call(t, "/calendar/accounts");
const mine = accountsAfter.body.find((a) => a.id === account.body.id);
check(
  "la cuenta informa cuantos turnos sincronizo",
  mine.synced > 0 && mine.pending === 0 && mine.lastSyncAt !== null,
  `${mine?.synced} sincronizados`,
);

/* --- Un turno nuevo entra solo a la cola ----------------------------- */

const calLocation = ctx.body.locations[0];
const calDate = new Date(Date.now() + 8 * 86_400_000).toISOString().slice(0, 10);

const calAppointment = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    patientId,
    professionalId: calProfessional.id,
    locationId: calLocation.id,
    date: calDate,
    time: "09:30",
    durationMin: 30,
    force: true,
  }),
});
check("turno de prueba creado", calAppointment.status === 201);

const queuedNew = (await call(t, "/calendar/queue")).body.find(
  (row) => row.appointmentId === calAppointment.body.id,
);
check(
  "agendar encola el alta del evento",
  queuedNew?.status === "pendiente" && queuedNew?.action === "crear",
  queuedNew?.action,
);

await call(t, "/calendar/sync", { method: "POST" });
const createdEvent = (await call(t, "/calendar/queue")).body.find(
  (row) => row.appointmentId === calAppointment.body.id,
);
check("y al sincronizar queda con evento externo", createdEvent.status === "sincronizado" && !!createdEvent.externalId);
const externalBefore = createdEvent.externalId;

// Mover el turno reusa el mismo evento en vez de crear otro.
await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    id: calAppointment.body.id,
    patientId,
    professionalId: calProfessional.id,
    locationId: calLocation.id,
    date: calDate,
    time: "11:00",
    durationMin: 30,
    force: true,
  }),
});
const movedQueued = (await call(t, "/calendar/queue")).body.find(
  (row) => row.appointmentId === calAppointment.body.id,
);
check(
  "mover el turno encola una actualizacion, no un alta",
  movedQueued.status === "pendiente" && movedQueued.action === "actualizar",
);

await call(t, "/calendar/sync", { method: "POST" });
const movedEvent = (await call(t, "/calendar/queue")).body.find(
  (row) => row.appointmentId === calAppointment.body.id,
);
check("y mantiene el mismo evento externo", movedEvent.externalId === externalBefore);

// Cancelar no borra el evento: lo marca cancelado.
await call(t, `/appointments/${calAppointment.body.id}/status`, {
  method: "PATCH",
  body: JSON.stringify({ status: "cancelado", reason: "prueba" }),
});
const cancelQueued = (await call(t, "/calendar/queue")).body.find(
  (row) => row.appointmentId === calAppointment.body.id,
);
check("cancelar el turno encola una actualizacion", cancelQueued.action === "actualizar" && cancelQueued.status === "pendiente");

await call(t, "/calendar/sync", { method: "POST" });

/* --- Borrar el turno saca el evento ---------------------------------- */

await call(t, `/appointments/${calAppointment.body.id}`, { method: "DELETE" });
const afterDeleteQueue = await call(t, "/calendar/queue");
const orphan = afterDeleteQueue.body.find((row) => row.externalId === externalBefore);
check(
  "borrar el turno encola el borrado del evento",
  orphan?.action === "borrar" && orphan?.status === "pendiente",
  orphan?.action,
);

await call(t, "/calendar/sync", { method: "POST" });
const cleaned = (await call(t, "/calendar/queue")).body.find((row) => row.id === orphan.id);
check(
  "y al sincronizar el evento externo se da de baja",
  cleaned.status === "cancelado" && cleaned.externalId === null,
);

/* --- Privacidad y pausa ---------------------------------------------- */

const withName = await call(t, `/calendar/accounts/${account.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ includePatientName: true }),
});
check(
  "activar el nombre del paciente reencola la agenda",
  withName.body.includePatientName === true && withName.body.pending > 0,
  `${withName.body?.pending} en cola`,
);

const paused = await call(t, `/calendar/accounts/${account.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ syncEnabled: false }),
});
check("se puede pausar la sincronizacion", paused.body.syncEnabled === false);

const pausedSync = await call(t, "/calendar/sync", { method: "POST" });
check(
  "en pausa no se publica nada de esa cuenta",
  pausedSync.body.processed === 0,
  `${pausedSync.body?.processed} procesados`,
);

await call(t, `/calendar/accounts/${account.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ syncEnabled: true }),
});
await call(t, "/calendar/sync", { method: "POST" });

/* --- Aislamiento y desconexion --------------------------------------- */

check(
  "otra clinica no ve los calendarios",
  (await call(otherClinic, "/calendar/accounts")).body.length === 0,
);
check(
  "otra clinica no puede tocar la conexion -> 404",
  (await call(otherClinic, `/calendar/accounts/${account.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ syncEnabled: false }),
  })).status === 404,
);

const disconnected = await call(t, `/calendar/accounts/${account.body.id}`, { method: "DELETE" });
check("desconectar -> 204", disconnected.status === 204);
check(
  "desconectar borra los eventos publicados",
  (await call(t, "/calendar/queue")).body
    .filter((row) => row.accountId === account.body.id)
    .every((row) => row.status === "cancelado" && row.externalId === null),
);
check(
  "y la cuenta ya no figura",
  (await call(t, "/calendar/accounts")).body.every((a) => a.id !== account.body.id),
);


/* --- Los tokens quedan cifrados en la base --------------------------- */

// Esta parte no pasa por HTTP a proposito: la promesa es sobre lo que hay
// guardado, asi que se mira la tabla directamente.
const { Client } = await import("pg");
const pg = new Client({ connectionString: env.DATABASE_URL });
await pg.connect();

const stored = await pg.query(
  "select refresh_token, access_token from calendar_accounts where id = $1",
  [tokenAccount.body.id],
);
const storedToken = stored.rows[0]?.refresh_token ?? "";
check(
  "el refresh token se guarda cifrado, no en claro",
  storedToken.startsWith("v1.") &&
    !storedToken.includes("refresh-de-prueba") &&
    !(stored.rows[0]?.access_token ?? "").includes("access-de-prueba"),
  storedToken.slice(0, 24) + "...",
);

/* --- Reintento de lo que quedo fallido ------------------------------- */

await pg.query(
  "update calendar_events set status = 'fallido', attempts = 5, last_error = 'prueba' where account_id = $1",
  [tokenAccount.body.id],
);
const failedBefore = (await call(t, "/calendar/accounts")).body.find(
  (a) => a.id === tokenAccount.body.id,
);

const retried = await call(t, "/calendar/retry", { method: "POST" });
const afterRetry = (await call(t, "/calendar/accounts")).body.find(
  (a) => a.id === tokenAccount.body.id,
);
check(
  "reintentar devuelve lo fallido a la cola",
  retried.status === 201 && retried.body.queued === failedBefore.failed && afterRetry.failed === 0,
  `${retried.body?.queued} reencolados`,
);

await pg.end();

await call(t, `/calendar/accounts/${tokenAccount.body.id}`, { method: "DELETE" });


/* --- Recordatorios que se envian solos ------------------------------- */

const remStatus = await call(t, "/reminders/status");
check(
  "GET /reminders/status informa el driver y la cola",
  remStatus.status === 200 && ["whatsapp", "simulado"].includes(remStatus.body.driver),
  `driver ${remStatus.body?.driver}, ${remStatus.body?.pending} en cola`,
);

const remTemplates = await call(t, "/reminders/templates");
check(
  "las plantillas del seed traen su plantilla de WhatsApp",
  remTemplates.body.length >= 2 && remTemplates.body.every((x) => !!x.providerTemplate),
  remTemplates.body?.[0]?.providerTemplate,
);

const remForbidden = await call(recepcion, "/reminders/templates", {
  method: "POST",
  body: JSON.stringify({ name: "No deberia", body: "x".repeat(20) }),
});
check("recepcion no crea plantillas de recordatorio -> 403", remForbidden.status === 403);

const remTemplate = await call(t, "/reminders/templates", {
  method: "POST",
  body: JSON.stringify({
    name: "Prueba e2e",
    channel: "whatsapp",
    offsetMinutes: 1440,
    body: "Hola {{paciente}}, te esperamos el {{fecha}} a las {{hora}}.",
    providerTemplate: "prueba_e2e",
    providerVariables: ["paciente", "fecha", "hora"],
  }),
});
check("POST plantilla de recordatorio -> 201", remTemplate.status === 201 && remTemplate.body.usageCount === 0);

const badOffset = await call(t, "/reminders/templates", {
  method: "POST",
  body: JSON.stringify({ name: "Mala", body: "x".repeat(20), offsetMinutes: 1 }),
});
check("un aviso a menos de 15 minutos -> 400", badOffset.status === 400);

/* --- Encolado automatico --------------------------------------------- */

const remPatient = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Aviso",
    lastName: "Prueba",
    docType: "DNI",
    docNumber: String(Math.floor(10000000 + Math.random() * 80000000)),
    mobile: "011 15 4444-5555",
  }),
});
const remPatientId = remPatient.body?.id;
check("paciente con celular para recordatorios", remPatient.status === 201);

// Varias comprobaciones de recordatorios miran la base directamente.
const { Client: RemClient } = await import("pg");
const remPg = new RemClient({ connectionString: env.DATABASE_URL });
await remPg.connect();

const remAppointment = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    patientId: remPatientId,
    professionalId: ctx.body.professionals[0].id,
    locationId: ctx.body.locations[0].id,
    date: new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10),
    time: "15:00",
    durationMin: 30,
    force: true,
  }),
});
check("turno futuro creado", remAppointment.status === 201);

const avisosDe = async (appointmentId) =>
  (
    await remPg.query(
      "select status, destination, body from reminders where appointment_id = $1",
      [appointmentId],
    )
  ).rows;

let remQueue = await avisosDe(remAppointment.body.id);
check(
  "agendar encola un recordatorio por plantilla activa",
  remQueue.length === remTemplates.body.filter((x) => x.isActive).length + 1,
  `${remQueue.length} encolados`,
);

check(
  "el celular se normaliza a formato internacional",
  remQueue.every((r) => r.destination === "5491144445555"),
  remQueue[0]?.destination,
);

check(
  "el mensaje sale con los datos del turno resueltos",
  remQueue.every((r) => !r.body.includes("{{")) && remQueue.some((r) => r.body.includes("Aviso")),
  remQueue[0]?.body?.slice(0, 60),
);

// Mover el turno reprograma el aviso en vez de duplicarlo.
await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    id: remAppointment.body.id,
    patientId: remPatientId,
    professionalId: ctx.body.professionals[0].id,
    locationId: ctx.body.locations[0].id,
    date: new Date(Date.now() + 11 * 86_400_000).toISOString().slice(0, 10),
    time: "16:00",
    durationMin: 30,
    force: true,
  }),
});
remQueue = await avisosDe(remAppointment.body.id);
const vigentes = remQueue.filter((r) => r.status === "pendiente").length;
const dadosDeBaja = remQueue.filter((r) => r.status === "cancelado").length;
check(
  "mover el turno da de baja los avisos viejos y encola los nuevos",
  vigentes > 0 && vigentes === dadosDeBaja,
  `${vigentes} vigentes y ${dadosDeBaja} dados de baja`,
);

// Un paciente sin celular no genera nada.
const noPhone = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Sin",
    lastName: "Telefono",
    docType: "DNI",
    docNumber: String(Math.floor(10000000 + Math.random() * 80000000)),
  }),
});
const noPhoneAppt = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    patientId: noPhone.body.id,
    professionalId: ctx.body.professionals[0].id,
    locationId: ctx.body.locations[0].id,
    date: new Date(Date.now() + 12 * 86_400_000).toISOString().slice(0, 10),
    time: "10:00",
    durationMin: 30,
    force: true,
  }),
});
check(
  "un paciente sin celular no encola nada",
  (await call(t, "/reminders?limit=200")).body.filter((r) => r.appointmentId === noPhoneAppt.body.id)
    .length === 0,
);
check(
  "y el estado avisa cuantos pacientes quedan sin aviso",
  (await call(t, "/reminders/status")).body.withoutPhone > 0,
);

// Cancelar el turno da de baja lo pendiente.
await call(t, `/appointments/${remAppointment.body.id}/status`, {
  method: "PATCH",
  body: JSON.stringify({ status: "cancelado", reason: "prueba" }),
});
check(
  "cancelar el turno da de baja los recordatorios",
  (await call(t, "/reminders?limit=200")).body
    .filter((r) => r.appointmentId === remAppointment.body.id)
    .every((r) => r.status !== "pendiente"),
);

/* --- Envio ------------------------------------------------------------ */

// Un turno con un aviso que ya vencio: el paciente es hoy en 30 minutos.
const soon = new Date(Date.now() + 30 * 60_000);
const soonAppt = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    patientId: remPatientId,
    professionalId: ctx.body.professionals[0].id,
    locationId: ctx.body.locations[0].id,
    date: soon.toISOString().slice(0, 10),
    time: soon.toTimeString().slice(0, 5),
    durationMin: 30,
    force: true,
  }),
});
check("turno inminente creado", soonAppt.status === 201);

const beforeSend = (await call(t, "/reminders?limit=200")).body.filter(
  (r) => r.appointmentId === soonAppt.body.id,
);
check(
  "un aviso cuya hora ya paso no se encola",
  beforeSend.length === 0,
  `${beforeSend.length} encolados para un turno en 30 minutos`,
);

// Un turno vivo, para que lo que se mande tenga a que responder.
const liveAppt = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    patientId: remPatientId,
    professionalId: ctx.body.professionals[0].id,
    locationId: ctx.body.locations[0].id,
    date: new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10),
    time: "09:00",
    durationMin: 30,
    force: true,
  }),
});
check("turno vivo para el envio", liveAppt.status === 201);

// Se adelantan a mano sus avisos para que el envio tenga algo que hacer.
await remPg.query(
  "update reminders set scheduled_for = now() - interval '5 minutes' where appointment_id = $1 and status = 'pendiente'",
  [liveAppt.body.id],
);

const sent = await call(t, "/reminders/send", { method: "POST" });
check(
  "POST /reminders/send manda lo que ya vencio",
  sent.status === 201 && sent.body.sent > 0 && sent.body.failed === 0,
  `${sent.body?.sent} enviados con driver ${sent.body?.driver}`,
);

// Se mira la base y no el listado: con muchas corridas encima, los avisos de
// este turno se caen del limite de la pantalla.
const { rows: afterSend } = await remPg.query(
  "select id, sent_at from reminders where appointment_id = $1 and status = 'enviado'",
  [liveAppt.body.id],
);
check(
  "quedan marcados como enviados y con fecha de envio",
  afterSend.length > 0 && afterSend.every((r) => r.sent_at !== null),
  `${afterSend.length} enviados`,
);

/* --- Webhook: estados y respuestas ------------------------------------ */

const { rows: msgRows } = await remPg.query(
  "select id, provider_message_id, appointment_id from reminders where appointment_id = $1 and status = 'enviado' order by sent_at desc, id desc limit 1",
  [liveAppt.body.id],
);
const sentReminder = msgRows[0];

const webhookNoSig = await fetch(`${BASE}/reminders/webhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ entry: [] }),
});
check("el webhook sin firma -> 403", webhookNoSig.status === 403);

const waSecret = env.WHATSAPP_APP_SECRET;
const { createHmac } = await import("node:crypto");
async function callWebhook(payload) {
  const raw = JSON.stringify(payload);
  const signature = "sha256=" + createHmac("sha256", waSecret).update(raw).digest("hex");
  const res = await fetch(`${BASE}/reminders/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-hub-signature-256": signature },
    body: raw,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const badSignature = await fetch(`${BASE}/reminders/webhook`, {
  method: "POST",
  headers: { "Content-Type": "application/json", "x-hub-signature-256": "sha256=" + "00".repeat(32) },
  body: JSON.stringify({ entry: [] }),
});
check("el webhook con firma que no cierra -> 403", badSignature.status === 403);

const delivered = await callWebhook({
  entry: [
    {
      changes: [
        {
          value: {
            statuses: [
              { id: sentReminder.provider_message_id, status: "delivered", timestamp: String(Math.floor(Date.now() / 1000)) },
            ],
          },
        },
      ],
    },
  ],
});
check(
  "el webhook marca el mensaje como entregado",
  delivered.status === 200 && delivered.body.statuses === 1,
);

const { rows: deliveredRows } = await remPg.query("select status, delivered_at from reminders where id = $1", [
  sentReminder.id,
]);
check(
  "y queda registrado en el recordatorio",
  deliveredRows[0].status === "entregado" && deliveredRows[0].delivered_at !== null,
);

// El paciente confirma respondiendo el mensaje.
const confirmed = await callWebhook({
  entry: [
    { changes: [{ value: { messages: [{ from: "5491144445555", text: { body: "Si, confirmo" } }] } }] },
  ],
});
check("el webhook entiende la respuesta del paciente", confirmed.body.replies === 1);

const { rows: apptRows } = await remPg.query("select status, confirmed_by_patient_at from appointments where id = $1", [
  sentReminder.appointment_id,
]);
check(
  "responder SI confirma el turno solo",
  apptRows[0].status === "confirmado" && apptRows[0].confirmed_by_patient_at !== null,
  apptRows[0]?.status,
);

const { rows: repliedRows } = await remPg.query("select status, reply from reminders where id = $1", [
  sentReminder.id,
]);
check(
  "y el recordatorio queda como respondido",
  repliedRows[0].status === "respondido" && repliedRows[0].reply === "confirma",
);

// Y ahora cancela.
await remPg.query("update reminders set sent_at = now() where id = $1", [sentReminder.id]);
const cancelledByPatient = await callWebhook({
  entry: [{ changes: [{ value: { messages: [{ from: "5491144445555", text: { body: "NO" } }] } }] }],
});
check("una respuesta NO tambien se entiende", cancelledByPatient.body.replies === 1);

const { rows: cancelledRows } = await remPg.query("select status, cancel_reason from appointments where id = $1", [
  sentReminder.appointment_id,
]);
check(
  "responder NO cancela el turno y deja el motivo",
  cancelledRows[0].status === "cancelado" && (cancelledRows[0].cancel_reason ?? "").includes("paciente"),
  cancelledRows[0]?.cancel_reason,
);

// Un mensaje que no se entiende no toca nada.
const gibberish = await callWebhook({
  entry: [{ changes: [{ value: { messages: [{ from: "5491144445555", text: { body: "gracias!" } }] } }] }],
});
check("un mensaje que no se entiende no mueve el turno", gibberish.body.replies === 0);

await remPg.end();

/* --- Mensaje de prueba y limpieza -------------------------------------- */

const testMessage = await call(t, "/reminders/test", {
  method: "POST",
  body: JSON.stringify({ destination: "+54 9 11 5555-6666", body: "Prueba desde el suite" }),
});
check(
  "POST /reminders/test manda un mensaje suelto",
  testMessage.status === 201 && !!testMessage.body.providerMessageId,
);

const badNumber = await call(t, "/reminders/test", {
  method: "POST",
  body: JSON.stringify({ destination: "123", body: "Prueba" }),
});
check("un numero que no se entiende -> 400", badNumber.status === 400);

check(
  "otra clinica no ve los recordatorios",
  (await call(otherClinic, "/reminders?limit=200")).body.length === 0,
);

// La plantilla creada arriba ya encolo mensajes: no se puede borrar.
check(
  "una plantilla que ya encolo mensajes no se borra -> 409",
  (await call(t, `/reminders/templates/${remTemplate.body.id}`, { method: "DELETE" })).status === 409,
);
check(
  "pero se puede desactivar",
  (await call(t, `/reminders/templates/${remTemplate.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive: false }),
  })).body.isActive === false,
);

const unusedReminderTemplate = await call(t, "/reminders/templates", {
  method: "POST",
  body: JSON.stringify({ name: "Nunca usada", body: "Hola {{paciente}}, esto no se usa.", isActive: false }),
});
check(
  "una plantilla sin usar se borra -> 204",
  (await call(t, `/reminders/templates/${unusedReminderTemplate.body.id}`, { method: "DELETE" })).status === 204,
);

await call(t, `/patients/${remPatientId}`, { method: "DELETE" });
await call(t, `/patients/${noPhone.body.id}`, { method: "DELETE" });


/* --- Imagenes y radiografias ----------------------------------------- */

const imgPatient = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Estudio",
    lastName: "Prueba",
    docType: "DNI",
    docNumber: String(Math.floor(10000000 + Math.random() * 80000000)),
  }),
});
const imgPatientId = imgPatient.body?.id;
check("paciente para los estudios", imgPatient.status === 201);

const emptyGallery = await call(t, `/patient-files?patientId=${imgPatientId}`);
check(
  "la galeria del paciente arranca vacia",
  emptyGallery.status === 200 && emptyGallery.body.items.length === 0 && emptyGallery.body.total === 0,
);

/** PNG minimo valido de 1x1, para no depender de archivos externos. */
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

async function uploadFile(patientId, { fileName = "rx.png", type = "image/png", body = PNG_1X1, thumb = true, fields = {} } = {}) {
  const form = new FormData();
  form.set("file", new Blob([body], { type }), fileName);
  if (thumb) form.set("thumbnail", new Blob([PNG_1X1], { type: "image/jpeg" }), "thumb.jpg");
  for (const [key, value] of Object.entries(fields)) form.set(key, value);

  const res = await fetch(`${BASE}/patients/${patientId}/files`, {
    method: "POST",
    headers: { Authorization: `Bearer ${t}` },
    body: form,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const uploaded = await uploadFile(imgPatientId, {
  fields: {
    kind: "rx_panoramica",
    title: "Panoramica inicial",
    description: "Control de rutina",
    toothNumbers: "16, 26, 999",
    takenAt: "2026-08-15",
  },
});
check(
  "POST subida de un estudio -> 201",
  uploaded.status === 201 && uploaded.body.kind === "rx_panoramica",
  uploaded.body?.title,
);
check(
  "guarda las piezas validas y descarta lo que no es una pieza",
  JSON.stringify(uploaded.body.toothNumbers) === JSON.stringify([16, 26]),
  JSON.stringify(uploaded.body?.toothNumbers),
);
check(
  "registra tamano, tipo y miniatura",
  uploaded.body.sizeBytes === PNG_1X1.length &&
    uploaded.body.mimeType === "image/png" &&
    uploaded.body.hasThumbnail === true &&
    uploaded.body.isImage === true,
);
check(
  "respeta la fecha del estudio",
  (uploaded.body.takenAt ?? "").startsWith("2026-08-15"),
  uploaded.body?.takenAt,
);

const content = await fetch(`${BASE}/patient-files/${uploaded.body.id}/content`, {
  headers: { Authorization: `Bearer ${t}` },
});
const contentBytes = Buffer.from(await content.arrayBuffer());
check(
  "GET del binario devuelve el archivo original",
  content.status === 200 &&
    content.headers.get("content-type") === "image/png" &&
    contentBytes.equals(PNG_1X1),
  `${contentBytes.byteLength} bytes`,
);

const thumbResponse = await fetch(`${BASE}/patient-files/${uploaded.body.id}/content?variant=thumbnail`, {
  headers: { Authorization: `Bearer ${t}` },
});
check(
  "y la miniatura sale como JPEG",
  thumbResponse.status === 200 && thumbResponse.headers.get("content-type") === "image/jpeg",
);

const download = await fetch(`${BASE}/patient-files/${uploaded.body.id}/content?download=true`, {
  headers: { Authorization: `Bearer ${t}` },
});
check(
  "con download=true se fuerza la descarga",
  (download.headers.get("content-disposition") ?? "").startsWith("attachment"),
  download.headers.get("content-disposition"),
);

const noAuth = await fetch(`${BASE}/patient-files/${uploaded.body.id}/content`);
check("el binario sin token -> 401", noAuth.status === 401);

const otherClinicFile = await fetch(`${BASE}/patient-files/${uploaded.body.id}/content`, {
  headers: { Authorization: `Bearer ${otherClinic}` },
});
check("otra clinica no baja el estudio -> 404", otherClinicFile.status === 404);

/* --- Validaciones ----------------------------------------------------- */

const badType = await uploadFile(imgPatientId, {
  fileName: "virus.exe",
  type: "application/x-msdownload",
});
check("un tipo de archivo que no aceptamos -> 400", badType.status === 400, badType.body?.message?.slice(0, 50));

const asConsent = await uploadFile(imgPatientId, { fields: { kind: "consentimiento" } });
check(
  "no se pueden subir consentimientos a mano -> 400",
  asConsent.status === 400,
  asConsent.body?.message?.slice(0, 60),
);

const noFile = await fetch(`${BASE}/patients/${imgPatientId}/files`, {
  method: "POST",
  headers: { Authorization: `Bearer ${t}` },
  body: (() => {
    const form = new FormData();
    form.set("kind", "otro");
    return form;
  })(),
});
check("sin archivo -> 400", noFile.status === 400);

/* --- Galeria y filtros ------------------------------------------------- */

await uploadFile(imgPatientId, {
  fields: { kind: "foto_intraoral", title: "Foto de control", takenAt: "2026-09-01" },
});
await uploadFile(imgPatientId, {
  fileName: "informe.pdf",
  type: "application/pdf",
  body: Buffer.from("%PDF-1.4\n%%EOF\n", "utf8"),
  thumb: false,
  fields: { kind: "documento", title: "Informe del laboratorio", takenAt: "2026-07-10" },
});

const gallery = await call(t, `/patient-files?patientId=${imgPatientId}`);
check("la galeria lista los tres estudios", gallery.body.items.length === 3 && gallery.body.total === 3);
check(
  "ordenados del mas nuevo al mas viejo",
  gallery.body.items[0].title === "Foto de control" &&
    gallery.body.items[2].title === "Informe del laboratorio",
  gallery.body.items.map((i) => i.title).join(" | "),
);
check(
  "el PDF se marca como no imagen y sin miniatura",
  gallery.body.items[2].isImage === false && gallery.body.items[2].hasThumbnail === false,
);
check(
  "el resumen por tipo arma los filtros",
  gallery.body.byKind.length === 3 && gallery.body.byKind.every((k) => k.total === 1),
  gallery.body.byKind.map((k) => `${k.kind}:${k.total}`).join(" "),
);

const byKind = await call(t, `/patient-files?patientId=${imgPatientId}&kind=documento`);
check("el filtro por tipo funciona", byKind.body.items.length === 1 && byKind.body.items[0].kind === "documento");

const byDate = await call(t, `/patient-files?patientId=${imgPatientId}&from=2026-08-01&to=2026-08-31`);
check(
  "el filtro por fecha usa la fecha del estudio",
  byDate.body.items.length === 1 && byDate.body.items[0].title === "Panoramica inicial",
  `${byDate.body?.items?.length} en agosto`,
);

/* --- Edicion y borrado -------------------------------------------------- */

const edited = await call(t, `/patient-files/${uploaded.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ title: "Panoramica corregida", kind: "rx_bitewing" }),
});
check(
  "PATCH edita el titulo y el tipo",
  edited.status === 200 && edited.body.title === "Panoramica corregida" && edited.body.kind === "rx_bitewing",
);

const consentTemplateForFiles = (await call(t, "/consent-templates")).body[0];
const consentForFiles = await call(t, `/patients/${imgPatientId}/consents`, {
  method: "POST",
  body: JSON.stringify({ templateId: consentTemplateForFiles.id }),
});
await call(t, `/consents/${consentForFiles.body.id}/sign`, {
  method: "POST",
  body: JSON.stringify({
    signerName: "Estudio Prueba",
    signerDocument: "30111222",
    signerRelation: "paciente",
    signature: [Array.from({ length: 20 }, (_, i) => ({ x: i / 30, y: 0.5 }))],
  }),
});
const withConsent = await call(t, `/patient-files?patientId=${imgPatientId}`);
const consentFile = withConsent.body.items.find((i) => i.kind === "consentimiento");
check("el consentimiento firmado aparece en la galeria", !!consentFile);
check(
  "un consentimiento firmado no se borra desde la galeria -> 409",
  (await call(t, `/patient-files/${consentFile.id}`, { method: "DELETE" })).status === 409,
);
check(
  "ni se puede editar -> 409",
  (await call(t, `/patient-files/${consentFile.id}`, {
    method: "PATCH",
    body: JSON.stringify({ title: "Otro" }),
  })).status === 409,
);

check(
  "un estudio se borra -> 204",
  (await call(t, `/patient-files/${uploaded.body.id}`, { method: "DELETE" })).status === 204,
);
check(
  "y el binario deja de estar disponible -> 404",
  (await fetch(`${BASE}/patient-files/${uploaded.body.id}/content`, {
    headers: { Authorization: `Bearer ${t}` },
  })).status === 404,
);

check(
  "recepcion no borra estudios -> 403",
  (await call(recepcion, `/patient-files/${gallery.body.items[0].id}`, { method: "DELETE" })).status === 403,
);

await call(t, `/patients/${imgPatientId}`, { method: "DELETE" });


/* --- Sedes, sillones y profesionales --------------------------------- */

const orgSettings = await call(t, "/org/settings");
check(
  "GET /org/settings trae consultorio, sedes y profesionales",
  orgSettings.status === 200 &&
    orgSettings.body.locations.length > 0 &&
    orgSettings.body.professionals.length > 0,
  `${orgSettings.body?.locations?.length} sedes, ${orgSettings.body?.professionals?.length} profesionales`,
);
check(
  "la agenda trae sus preferencias",
  typeof orgSettings.body.clinic.agendaStartHour === "number" &&
    orgSettings.body.clinic.agendaEndHour > orgSettings.body.clinic.agendaStartHour,
  `${orgSettings.body?.clinic?.agendaStartHour}h a ${orgSettings.body?.clinic?.agendaEndHour}h`,
);
check(
  "recepcion no entra a la configuracion -> 403",
  (await call(recepcion, "/org/settings")).status === 403,
);

/* --- Datos del consultorio -------------------------------------------- */

const badHours = await call(t, "/org/clinic", {
  method: "PUT",
  body: JSON.stringify({
    name: orgSettings.body.clinic.name,
    timezone: orgSettings.body.clinic.timezone,
    defaultSlotMinutes: 30,
    agendaStartHour: 20,
    agendaEndHour: 8,
  }),
});
check("cerrar antes de abrir -> 409", badHours.status === 409, badHours.body?.message?.slice(0, 50));

const savedClinic = await call(t, "/org/clinic", {
  method: "PUT",
  body: JSON.stringify({
    name: orgSettings.body.clinic.name,
    taxId: "30-71234567-8",
    phone: "+54 11 4444-5555",
    timezone: orgSettings.body.clinic.timezone,
    defaultSlotMinutes: 45,
    agendaStartHour: 9,
    agendaEndHour: 21,
    remindersEnabled: true,
  }),
});
check(
  "PUT /org/clinic guarda las preferencias de agenda",
  savedClinic.status === 200 &&
    savedClinic.body.defaultSlotMinutes === 45 &&
    savedClinic.body.agendaStartHour === 9,
);

/* --- Sedes -------------------------------------------------------------- */

const badColor = await call(t, "/locations", {
  method: "POST",
  body: JSON.stringify({ name: "Sede mal", color: "azul" }),
});
check("un color que no es #rrggbb -> 400", badColor.status === 400 && !!badColor.body?.fieldErrors);

const orgLocation = await call(t, "/locations", {
  method: "POST",
  body: JSON.stringify({
    name: "Sede E2E",
    address: "Av. Siempreviva 742",
    city: "Springfield",
    color: "#22c55e",
  }),
});
check(
  "POST /locations -> 201 sin turnos ni sillones",
  orgLocation.status === 201 &&
    orgLocation.body.appointmentsCount === 0 &&
    orgLocation.body.chairs.length === 0,
);

const editedLocation = await call(t, `/locations/${orgLocation.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ phone: "+54 11 9999-0000", isActive: false }),
});
check(
  "PATCH /locations edita y desactiva",
  editedLocation.body.phone === "+54 11 9999-0000" && editedLocation.body.isActive === false,
);

const usedLocation = orgSettings.body.locations.find((l) => l.appointmentsCount > 0);
check(
  "una sede con turnos no se borra -> 409",
  (await call(t, `/locations/${usedLocation.id}`, { method: "DELETE" })).status === 409,
  usedLocation?.name,
);

/* --- Sillones ------------------------------------------------------------ */

const orgChair = await call(t, `/locations/${orgLocation.body.id}/chairs`, {
  method: "POST",
  body: JSON.stringify({ name: "Sillon E2E", sortOrder: 3, color: "#f59e0b" }),
});
check("POST sillon de la sede -> 201", orgChair.status === 201 && orgChair.body.sortOrder === 3);

const editedChair = await call(t, `/chairs/${orgChair.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ name: "Sillon E2E bis", sortOrder: 1 }),
});
check("PATCH sillon", editedChair.body.name === "Sillon E2E bis" && editedChair.body.sortOrder === 1);

const usedChair = orgSettings.body.locations
  .flatMap((l) => l.chairs)
  .find((c) => c.appointmentsCount > 0);
check(
  "un sillon con turnos no se borra -> 409",
  (await call(t, `/chairs/${usedChair.id}`, { method: "DELETE" })).status === 409,
  usedChair?.name,
);
check(
  "un sillon sin turnos se borra -> 204",
  (await call(t, `/chairs/${orgChair.body.id}`, { method: "DELETE" })).status === 204,
);

/* --- Profesionales -------------------------------------------------------- */

const orgProfessional = await call(t, "/professionals", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Nueva",
    lastName: "Profesional",
    licenseNumber: "MN 99999",
    specialty: "Endodoncia",
    commissionPct: 40,
    color: "#a855f7",
    locationIds: [orgLocation.body.id],
  }),
});
check(
  "POST /professionals -> 201 con su sede asignada",
  orgProfessional.status === 201 &&
    orgProfessional.body.locationIds.length === 1 &&
    orgProfessional.body.commissionPct === 40,
);
check("el profesional nuevo arranca sin usuario", orgProfessional.body.hasUser === false);

const contextAfter = await call(t, "/clinic/context");
const inContext = contextAfter.body.professionals.find((p) => p.id === orgProfessional.body.id);
check(
  "el contexto de la app informa en que sedes atiende",
  !!inContext && inContext.locationIds.length === 1,
  JSON.stringify(inContext?.locationIds),
);

const clearedLocations = await call(t, `/professionals/${orgProfessional.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ locationIds: [] }),
});
check(
  "sin sedes asignadas atiende en todas",
  clearedLocations.body.locationIds.length === 0,
);

const badLocation = await call(t, `/professionals/${orgProfessional.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ locationIds: ["00000000-0000-4000-8000-000000000000"] }),
});
check("asignar una sede inexistente -> 404", badLocation.status === 404);

const usedProfessional = orgSettings.body.professionals.find((p) => p.appointmentsCount > 0);
check(
  "un profesional con turnos no se borra -> 409",
  (await call(t, `/professionals/${usedProfessional.id}`, { method: "DELETE" })).status === 409,
  `${usedProfessional?.lastName}`,
);
check(
  "un profesional sin turnos se borra -> 204",
  (await call(t, `/professionals/${orgProfessional.body.id}`, { method: "DELETE" })).status === 204,
);

/* --- Aislamiento ---------------------------------------------------------- */

check(
  "otra clinica no ve las sedes",
  (await call(otherClinic, "/locations")).body.length === 0,
);
check(
  "otra clinica no edita una sede ajena -> 404",
  (await call(otherClinic, `/locations/${orgLocation.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ name: "Robada" }),
  })).status === 404,
);

check(
  "una sede sin turnos se borra -> 204",
  (await call(t, `/locations/${orgLocation.body.id}`, { method: "DELETE" })).status === 204,
);


/* ================================================================== */
/* Usuarios y permisos                                                 */
/* ================================================================== */

const usersPage = await call(t, "/users");
check("GET /users", usersPage.status === 200 && usersPage.body.users.length > 0,
  `${usersPage.body?.users?.length} usuarios`);
check(
  "el usuario propio viene marcado",
  usersPage.body.users.some((u) => u.isYou && u.email === user.email),
);
check("recepcion no administra usuarios -> 403", (await call(recepcion, "/users")).status === 403);

const stamp = Date.now();
const nuevoUsuario = await call(t, "/users", {
  method: "POST",
  body: JSON.stringify({
    name: "Recepcion de Prueba",
    email: `recepcion.${stamp}@odonto.local`,
    password: "clave-de-prueba",
    role: "recepcion",
  }),
});
check("POST /users -> 201", nuevoUsuario.status === 201, nuevoUsuario.body?.email);
check("el usuario nuevo nunca entro", nuevoUsuario.body?.lastLoginAt === null);
check("y por eso todavia se puede borrar", nuevoUsuario.body?.deleteBlockedReason === null);

check(
  "el email no se repite -> 409",
  (await call(t, "/users", {
    method: "POST",
    body: JSON.stringify({
      name: "Otra Persona",
      email: `recepcion.${stamp}@odonto.local`,
      password: "clave-de-prueba",
      role: "recepcion",
    }),
  })).status === 409,
);

check(
  "una contrasena corta -> 400",
  (await call(t, "/users", {
    method: "POST",
    body: JSON.stringify({
      name: "Clave Corta",
      email: `corta.${stamp}@odonto.local`,
      password: "1234",
      role: "recepcion",
    }),
  })).status === 400,
);

/* --- Nadie reparte un rol mas alto que el propio --------------------- */

const segundoAdmin = await call(t, "/users", {
  method: "POST",
  body: JSON.stringify({
    name: "Admin Suplente",
    email: `admin.${stamp}@odonto.local`,
    password: "clave-de-prueba",
    role: "admin",
  }),
});
check("un segundo administrador -> 201", segundoAdmin.status === 201);

const adminToken = await token(
  { ...user, id: segundoAdmin.body.id, email: segundoAdmin.body.email, professionalId: null },
  "admin",
);
check(
  "un admin no crea un dueño -> 403",
  (await call(adminToken, "/users", {
    method: "POST",
    body: JSON.stringify({
      name: "Dueño Fabricado",
      email: `dueno.${stamp}@odonto.local`,
      password: "clave-de-prueba",
      role: "owner",
    }),
  })).status === 403,
);
check(
  "ni asciende a nadie a dueño -> 403",
  (await call(adminToken, `/users/${nuevoUsuario.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ role: "owner" }),
  })).status === 403,
);
check(
  "un admin no toca la cuenta del dueño -> 403",
  (await call(adminToken, `/users/${user.id}`, {
    method: "PATCH",
    body: JSON.stringify({ name: "Renombrado" }),
  })).status === 403,
);

/* --- El consultorio nunca se queda sin administrador ------------------ */

check(
  "el dueño no se desactiva a si mismo -> 409",
  (await call(t, `/users/${user.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive: false }),
  })).status === 409,
);
check(
  "ni se baja el rol a si mismo -> 409",
  (await call(t, `/users/${user.id}`, {
    method: "PATCH",
    body: JSON.stringify({ role: "recepcion" }),
  })).status === 409,
);

check(
  "con dos administradores, uno si se puede desactivar",
  (await call(t, `/users/${segundoAdmin.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive: false }),
  })).body?.isActive === false,
);

/* --- Vinculo con un profesional --------------------------------------- */

const libre = usersPage.body.linkableProfessionals[0];
check("hay profesionales sin cuenta para vincular", !!libre, libre?.name);

const vinculado = await call(t, `/users/${nuevoUsuario.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ professionalId: libre.id }),
});
check("vincular al profesional", vinculado.body?.professionalId === libre.id, vinculado.body?.professionalName);
check(
  "un usuario vinculado ya no se borra",
  vinculado.body?.deleteBlockedReason !== null,
  vinculado.body?.deleteBlockedReason,
);
check(
  "el profesional vinculado sale de la lista de libres",
  (await call(t, "/users")).body.linkableProfessionals.every((p) => p.id !== libre.id),
);
check(
  "el mismo profesional no se le da a dos personas -> 409",
  (await call(t, `/users/${segundoAdmin.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ professionalId: libre.id }),
  })).status === 409,
);
check(
  "un profesional inexistente -> 404",
  (await call(t, `/users/${nuevoUsuario.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ professionalId: "00000000-0000-4000-8000-000000000000" }),
  })).status === 404,
);

const desvinculado = await call(t, `/users/${nuevoUsuario.body.id}`, {
  method: "PATCH",
  body: JSON.stringify({ professionalId: null }),
});
check("desvincular", desvinculado.body?.professionalId === null);

/* --- Contrasenas -------------------------------------------------------- */

const loginNuevo = async (password) => {
  const res = await fetch(`${BASE}/auth/verify-credentials`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-service-key": env.SERVICE_JWT_SECRET },
    body: JSON.stringify({ email: `recepcion.${stamp}@odonto.local`, password }),
  });
  return res.status;
};

check("el usuario nuevo entra con su contrasena", (await loginNuevo("clave-de-prueba")) === 200);
check(
  "un administrador le pone una contrasena nueva -> 204",
  (await call(t, `/users/${nuevoUsuario.body.id}/password`, {
    method: "PUT",
    body: JSON.stringify({ password: "otra-clave-nueva" }),
  })).status === 204,
);
check("la vieja deja de servir -> 401", (await loginNuevo("clave-de-prueba")) === 401);
check("y entra con la nueva", (await loginNuevo("otra-clave-nueva")) === 200);

check(
  "un usuario desactivado no entra -> 401",
  (await call(t, `/users/${nuevoUsuario.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive: false }),
  })).status === 200 && (await loginNuevo("otra-clave-nueva")) === 401,
);
check(
  "y vuelve a entrar al reactivarlo",
  (await call(t, `/users/${nuevoUsuario.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ isActive: true }),
  })).status === 200 && (await loginNuevo("otra-clave-nueva")) === 200,
);

/* Cambio de la propia contrasena: cualquiera, sabiendo la actual. */
const suToken = await token({
  id: nuevoUsuario.body.id,
  email: nuevoUsuario.body.email,
  role: "recepcion",
  clinicId: user.clinicId,
  professionalId: null,
});
check(
  "con la actual equivocada -> 401",
  (await call(suToken, "/me/password", {
    method: "PUT",
    body: JSON.stringify({ currentPassword: "no-es-esta", newPassword: "la-que-quiero" }),
  })).status === 401,
);
check(
  "la misma de siempre -> 400",
  (await call(suToken, "/me/password", {
    method: "PUT",
    body: JSON.stringify({ currentPassword: "otra-clave-nueva", newPassword: "otra-clave-nueva" }),
  })).status === 400,
);
check(
  "cambia la propia -> 204",
  (await call(suToken, "/me/password", {
    method: "PUT",
    body: JSON.stringify({ currentPassword: "otra-clave-nueva", newPassword: "la-que-elegi-yo" }),
  })).status === 204,
);
check("y entra con esa", (await loginNuevo("la-que-elegi-yo")) === 200);

/* --- Borrado ------------------------------------------------------------ */

check(
  "quien ya entro no se borra -> 409",
  (await call(t, `/users/${nuevoUsuario.body.id}`, { method: "DELETE" })).status === 409,
);
check(
  "nadie borra su propia cuenta -> 409",
  (await call(t, `/users/${user.id}`, { method: "DELETE" })).status === 409,
);
check(
  "el que nunca entro si se borra -> 204",
  (await call(t, `/users/${segundoAdmin.body.id}`, { method: "DELETE" })).status === 204,
);

/* --- Aislamiento -------------------------------------------------------- */

check("otra clinica no ve estos usuarios", (await call(otherClinic, "/users")).body.users.length === 0);
check(
  "otra clinica no edita un usuario ajeno -> 404",
  (await call(otherClinic, `/users/${nuevoUsuario.body.id}`, {
    method: "PATCH",
    body: JSON.stringify({ name: "Robado" }),
  })).status === 404,
);


/* ================================================================== */
/* Horarios de atencion y bloqueos                                     */
/* ================================================================== */

const schedulePage = await call(t, "/schedule");
check("GET /schedule", schedulePage.status === 200 && schedulePage.body.professionals.length > 0,
  `${schedulePage.body?.professionals?.length} profesionales`);
check("recepcion no configura horarios -> 403", (await call(recepcion, "/schedule")).status === 403);
check("pero si puede ver los bloqueos", (await call(recepcion, "/schedule-blocks")).status === 200);

// Un profesional propio para no ensuciar la agenda del resto de las pruebas.
const schedProf = await call(t, "/professionals", {
  method: "POST",
  body: JSON.stringify({ firstName: "Horario", lastName: `Prueba${stamp}`, locationIds: [loc.id] }),
});
check("profesional de prueba para horarios -> 201", schedProf.status === 201);

/* --- Cargar la semana --------------------------------------------------- */

const lunesAViernes = [1, 2, 3, 4, 5].map((weekday) => ({
  locationId: loc.id,
  weekday,
  startTime: "09:00",
  endTime: "13:00",
  isActive: true,
}));

const savedHours = await call(t, `/professionals/${schedProf.body.id}/working-hours`, {
  method: "PUT",
  body: JSON.stringify({ hours: lunesAViernes }),
});
check("PUT working-hours guarda la semana", savedHours.status === 200 && savedHours.body.hours.length === 5,
  `${savedHours.body?.hours?.length} tramos`);
check(
  "y vuelven sin segundos",
  savedHours.body.hours.every((h) => /^\d{2}:\d{2}$/.test(h.startTime)),
  savedHours.body?.hours?.[0]?.startTime,
);

check(
  "la hora de fin antes que la de inicio -> 400",
  (await call(t, `/professionals/${schedProf.body.id}/working-hours`, {
    method: "PUT",
    body: JSON.stringify({ hours: [{ locationId: loc.id, weekday: 1, startTime: "15:00", endTime: "09:00" }] }),
  })).status === 400,
);

check(
  "dos tramos del mismo dia que se pisan -> 409",
  (await call(t, `/professionals/${schedProf.body.id}/working-hours`, {
    method: "PUT",
    body: JSON.stringify({
      hours: [
        { locationId: loc.id, weekday: 1, startTime: "09:00", endTime: "13:00" },
        { locationId: loc.id, weekday: 1, startTime: "12:00", endTime: "16:00" },
      ],
    }),
  })).status === 409,
);

check(
  "una sede que no existe -> 404",
  (await call(t, `/professionals/${schedProf.body.id}/working-hours`, {
    method: "PUT",
    body: JSON.stringify({
      hours: [{ locationId: "00000000-0000-4000-8000-000000000000", weekday: 1, startTime: "09:00", endTime: "13:00" }],
    }),
  })).status === 404,
);

/* --- Agendar contra ese horario ----------------------------------------- */

// Un lunes y un domingo bien lejos, para no cruzarse con los otros turnos.
// Cada corrida cae en una semana distinta: el sillon es el mismo y los turnos
// de las corridas anteriores quedan en la base.
const semanaLibre = 60 + (Number(stamp) % 280);
const proximoDia = (weekday) => {
  const date = new Date();
  date.setDate(date.getDate() + semanaLibre);
  while (date.getDay() !== weekday) date.setDate(date.getDate() + 1);
  return date.toISOString().slice(0, 10);
};
const lunes = proximoDia(1);
const domingo = proximoDia(0);

const turnoBase = {
  patientId,
  professionalId: schedProf.body.id,
  locationId: loc.id,
  // Sin sillon: el profesional es nuevo en cada corrida, asi que nada puede
  // chocar con los turnos que dejaron las corridas anteriores.
  durationMin: 30,
  status: "programado",
};

const HORAS_LIBRES = ["09:05", "09:35", "10:05", "10:35", "11:05", "11:35", "12:05"];
async function agendarEnAlgunHueco(body, horas = HORAS_LIBRES) {
  let ultimo = { status: 0, body: null, hora: null };
  for (const hora of horas) {
    const res = await call(t, "/appointments", {
      method: "POST",
      body: JSON.stringify({ ...body, time: hora }),
    });
    ultimo = { ...res, hora };
    if (res.status === 201) break;
  }
  return ultimo;
}

const enHorario = await agendarEnAlgunHueco({ ...turnoBase, date: lunes });
check("un turno adentro del horario -> 201", enHorario.status === 201, `${lunes} ${enHorario.hora}`);

const fueraDeHora = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({ ...turnoBase, date: lunes, time: "20:00" }),
});
check(
  "fuera del horario -> 409 AppointmentOutsideHours",
  fueraDeHora.status === 409 && fueraDeHora.body?.error === "AppointmentOutsideHours",
  fueraDeHora.body?.message,
);

const aCaballo = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({ ...turnoBase, date: lunes, time: "12:45" }),
});
check(
  "un turno que se pasa del cierre tampoco entra -> 409",
  aCaballo.status === 409 && aCaballo.body?.error === "AppointmentOutsideHours",
);

const enDomingo = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({ ...turnoBase, date: domingo, time: "10:00" }),
});
check(
  "un dia que no atiende -> 409 con el dia en el mensaje",
  enDomingo.status === 409 && /domingo/i.test(enDomingo.body?.message ?? ""),
  enDomingo.body?.message,
);

const forzadoFuera = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({ ...turnoBase, date: domingo, time: "10:00", force: true }),
});
check("con force se agenda igual -> 201", forzadoFuera.status === 201);

const sinHorario = await call(t, "/professionals", {
  method: "POST",
  body: JSON.stringify({ firstName: "Sin", lastName: `Horario${stamp}`, locationIds: [loc.id] }),
});
check(
  "un profesional sin horario cargado no se valida",
  (await call(t, "/appointments", {
    method: "POST",
    body: JSON.stringify({
      ...turnoBase,
      professionalId: sinHorario.body.id,
      date: domingo,
      time: "21:00",
    }),
  })).status === 201,
);

/* --- Bloqueos ------------------------------------------------------------ */

const bloqueo = await call(t, "/schedule-blocks", {
  method: "POST",
  body: JSON.stringify({
    reason: "Vacaciones de prueba",
    professionalId: schedProf.body.id,
    locationId: loc.id,
    startsAt: `${lunes}T00:00:00`,
    endsAt: `${lunes}T23:59:00`,
  }),
});
check("POST /schedule-blocks -> 201", bloqueo.status === 201, bloqueo.body?.reason);
check(
  "el bloqueo cuenta los turnos que ya estaban adentro",
  bloqueo.body?.appointmentsInRange === 1,
  `${bloqueo.body?.appointmentsInRange} turnos`,
);
check("y viene marcado como vigente", bloqueo.body?.isPast === false);

const sobreBloqueo = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({ ...turnoBase, date: lunes, time: "11:00" }),
});
check(
  "agendar sobre un bloqueo -> 409 AppointmentBlocked",
  sobreBloqueo.status === 409 && sobreBloqueo.body?.error === "AppointmentBlocked",
  sobreBloqueo.body?.message,
);

check(
  "el bloqueo pesa mas que el horario",
  /vacaciones de prueba/i.test(sobreBloqueo.body?.message ?? ""),
);

const forzadoSobreBloqueo = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({ ...turnoBase, date: lunes, time: "11:00", force: true }),
});
check("con force entra igual -> 201", forzadoSobreBloqueo.status === 201);

const otroProfesional = await agendarEnAlgunHueco({
  ...turnoBase,
  professionalId: prof.id,
  date: lunes,
});
check("el bloqueo de un profesional no toca a los demas", otroProfesional.status === 201, otroProfesional.hora);

const bloqueoDeSede = await call(t, "/schedule-blocks", {
  method: "POST",
  body: JSON.stringify({
    reason: "Feriado de prueba",
    startsAt: `${domingo}T00:00:00`,
    endsAt: `${domingo}T23:59:00`,
  }),
});
check("un bloqueo sin sede ni profesional -> 201", bloqueoDeSede.status === 201);
check(
  "tapa a cualquier profesional",
  (await call(t, "/appointments", {
    method: "POST",
    body: JSON.stringify({ ...turnoBase, professionalId: prof.id, date: domingo, time: "10:30" }),
  })).body?.error === "AppointmentBlocked",
);

check(
  "el fin antes que el inicio -> 400",
  (await call(t, "/schedule-blocks", {
    method: "POST",
    body: JSON.stringify({
      reason: "Al reves",
      startsAt: `${domingo}T18:00:00`,
      endsAt: `${domingo}T09:00:00`,
    }),
  })).status === 400,
);

const bloqueoEditado = await call(t, `/schedule-blocks/${bloqueo.body.id}`, {
  method: "PUT",
  body: JSON.stringify({
    reason: "Congreso",
    professionalId: schedProf.body.id,
    locationId: loc.id,
    startsAt: `${lunes}T00:00:00`,
    endsAt: `${lunes}T23:59:00`,
  }),
});
check("PUT /schedule-blocks/:id", bloqueoEditado.body?.reason === "Congreso");

/* --- Aislamiento y limpieza ---------------------------------------------- */

check("otra clinica no ve los bloqueos", (await call(otherClinic, "/schedule-blocks")).body.length === 0);
check(
  "otra clinica no borra un bloqueo ajeno -> 404",
  (await call(otherClinic, `/schedule-blocks/${bloqueo.body.id}`, { method: "DELETE" })).status === 404,
);

check(
  "DELETE /schedule-blocks/:id -> 204",
  (await call(t, `/schedule-blocks/${bloqueo.body.id}`, { method: "DELETE" })).status === 204,
);
const despuesDelBloqueo = await agendarEnAlgunHueco({ ...turnoBase, date: lunes });
check("sin el bloqueo, el horario vuelve a mandar", despuesDelBloqueo.status === 201, despuesDelBloqueo.hora);

await call(t, `/schedule-blocks/${bloqueoDeSede.body.id}`, { method: "DELETE" });
check(
  "sacar el horario deja de validar",
  (await call(t, `/professionals/${schedProf.body.id}/working-hours`, {
    method: "PUT",
    body: JSON.stringify({ hours: [] }),
  })).body.hours.length === 0,
);
check(
  "y entonces se agenda a cualquier hora",
  (await call(t, "/appointments", {
    method: "POST",
    body: JSON.stringify({ ...turnoBase, date: domingo, time: "22:00" }),
  })).status === 201,
);


/* ================================================================== */
/* Caja diaria y cierre por sede                                       */
/* ================================================================== */

const hoyTexto = new Date().toISOString().slice(0, 10);

const cajaVacia = await call(t, `/cash/day?date=${hoyTexto}&locationId=${loc.id}`);
check("GET /cash/day", cajaVacia.status === 200, `${cajaVacia.body?.movements?.length} movimientos`);
check("trae las sedes para el selector", cajaVacia.body.locations.length > 0);
check("y arranca sin cierre", cajaVacia.body.closure === null);

const antes = {
  collected: cajaVacia.body.collected,
  cash: cajaVacia.body.cash,
};

/* --- Los cobros entran en la caja ---------------------------------------- */

const cobroEfectivo = await call(t, `/patients/${patientId}/payments`, {
  method: "POST",
  body: JSON.stringify({
    amount: 15000,
    method: "efectivo",
    paidOn: hoyTexto,
    locationId: loc.id,
    reference: `caja-${stamp}`,
  }),
});
check("un cobro en efectivo -> 201", cobroEfectivo.status === 201);

await call(t, `/patients/${patientId}/payments`, {
  method: "POST",
  body: JSON.stringify({
    amount: 9000,
    method: "transferencia",
    paidOn: hoyTexto,
    locationId: loc.id,
  }),
});

const devolucion = await call(t, `/patients/${patientId}/payments`, {
  method: "POST",
  body: JSON.stringify({
    amount: 2000,
    method: "efectivo",
    paidOn: hoyTexto,
    locationId: loc.id,
    isRefund: true,
  }),
});
check("una devolucion en efectivo -> 201", devolucion.status === 201);

const caja = await call(t, `/cash/day?date=${hoyTexto}&locationId=${loc.id}`);
check(
  "los cobros del dia suman",
  caja.body.collected === antes.collected + 24000,
  `${caja.body?.collected}`,
);
check("las devoluciones se cuentan aparte", caja.body.refunded >= 2000, `${caja.body?.refunded}`);
check(
  "el neto es cobros menos devoluciones",
  caja.body.net === caja.body.collected - caja.body.refunded,
  `${caja.body?.net}`,
);
check(
  "el efectivo esperado resta la devolucion",
  caja.body.cash === antes.cash + 13000,
  `${caja.body?.cash}`,
);

const porMedio = Object.fromEntries(caja.body.byMethod.map((m) => [m.method, m.amount]));
check("el desglose separa efectivo de transferencia", porMedio.transferencia >= 9000, JSON.stringify(porMedio));

const movimiento = caja.body.movements.find((m) => m.reference === `caja-${stamp}`);
check("el movimiento dice quien lo cargo", !!movimiento?.createdByName, movimiento?.createdByName);
check("y en que sede entro", movimiento?.locationId === loc.id, movimiento?.locationName);

/* --- Aislamiento por sede ------------------------------------------------ */

const otraSede = ctx.body.locations.find((l) => l.id !== loc.id);
if (otraSede) {
  const cajaOtra = await call(t, `/cash/day?date=${hoyTexto}&locationId=${otraSede.id}`);
  check(
    "la caja de otra sede no ve estos cobros",
    !cajaOtra.body.movements.some((m) => m.reference === `caja-${stamp}`),
    otraSede.name,
  );
}

const cajaTodas = await call(t, `/cash/day?date=${hoyTexto}`);
check(
  "sin sede se ve todo junto",
  cajaTodas.body.collected >= caja.body.collected && cajaTodas.body.locationId === null,
);

/* --- Cierre --------------------------------------------------------------- */

check(
  "no se cierra un dia que no paso -> 400",
  (await call(t, "/cash/closures", {
    method: "POST",
    body: JSON.stringify({
      locationId: loc.id,
      date: "2099-01-01",
      countedCash: 0,
    }),
  })).status === 400,
);

const cierre = await call(t, "/cash/closures", {
  method: "POST",
  body: JSON.stringify({
    locationId: loc.id,
    date: hoyTexto,
    countedCash: caja.body.cash - 500,
    notes: "Faltaron 500 del vuelto",
  }),
});
check("POST /cash/closures -> 201", cierre.status === 201);
check(
  "el esperado lo calcula el servidor, no el navegador",
  cierre.body.expectedCash === caja.body.cash,
  `${cierre.body?.expectedCash}`,
);
check("la diferencia queda registrada", cierre.body.difference === -500, `${cierre.body?.difference}`);
check("y guarda quien cerro", !!cierre.body.closedByName, cierre.body?.closedByName);
check(
  "congela los totales por medio de pago",
  !!cierre.body.totals && cierre.body.totals.efectivo === caja.body.cash,
  JSON.stringify(cierre.body?.totals),
);

check(
  "no se cierra dos veces -> 409",
  (await call(t, "/cash/closures", {
    method: "POST",
    body: JSON.stringify({ locationId: loc.id, date: hoyTexto, countedCash: 0 }),
  })).status === 409,
);

const cajaCerrada = await call(t, `/cash/day?date=${hoyTexto}&locationId=${loc.id}`);
check("el dia ya muestra su cierre", cajaCerrada.body.closure?.id === cierre.body.id);
check("y aparece entre los ultimos cierres", cajaCerrada.body.recentClosures.length > 0);

check(
  "recepcion puede cerrar la caja",
  (await call(recepcion, `/cash/day?date=${hoyTexto}&locationId=${loc.id}`)).status === 200,
);
check(
  "pero no reabrir -> 403",
  (await call(recepcion, `/cash/closures/${cierre.body.id}`, { method: "DELETE" })).status === 403,
);

check("otra clinica no ve esta caja", (await call(otherClinic, `/cash/day?date=${hoyTexto}`)).body.movements.length === 0);
check(
  "otra clinica no reabre un cierre ajeno -> 400",
  (await call(otherClinic, `/cash/closures/${cierre.body.id}`, { method: "DELETE" })).status === 400,
);

check(
  "reabrir -> 204",
  (await call(t, `/cash/closures/${cierre.body.id}`, { method: "DELETE" })).status === 204,
);
check(
  "y el dia vuelve a quedar abierto",
  (await call(t, `/cash/day?date=${hoyTexto}&locationId=${loc.id}`)).body.closure === null,
);


/* ================================================================== */
/* Asistente de WhatsApp                                               */
/* ================================================================== */

const botStatus = await call(t, "/bot/status");
check("GET /bot/status", botStatus.status === 200, `driver ${botStatus.body?.driver} / intencion ${botStatus.body?.intentDriver}`);
check("arranca con el clasificador por reglas", botStatus.body.intentDriver === "reglas");

const decir = async (phone, texto) =>
  call(t, "/bot/simulate", { method: "POST", body: JSON.stringify({ phone, text: texto }) });

/* --- Un numero desconocido: alta y turno ------------------------------- */

const nuevoTel = `54911${String(stamp).slice(-8)}`;

const saludo = await decir(nuevoTel, "hola");
check("saluda y ofrece el menu", saludo.status === 201 && /1\. Sacar un turno/.test(saludo.body.replies.join("\n")),
  saludo.body?.replies?.[0]?.slice(0, 40));

const pideTurno = await decir(nuevoTel, "necesito un turno");
check(
  "a un numero desconocido le pide los datos",
  /nombre y apellido/i.test(pideTurno.body.replies.join(" ")),
  pideTurno.body?.replies?.[0],
);

check(
  "insiste si mandan solo el nombre",
  /nombre y apellido/i.test((await decir(nuevoTel, "Ana")).body.replies.join(" ")),
);

const conNombre = await decir(nuevoTel, "Ana Gomez");
check("pide el DNI despues del nombre", /DNI/i.test(conNombre.body.replies.join(" ")), conNombre.body?.replies?.[0]);

check(
  "rechaza un DNI que no es un DNI",
  /no me cierra/i.test((await decir(nuevoTel, "123")).body.replies.join(" ")),
);

const conDni = await decir(nuevoTel, String(30000000 + (Number(stamp) % 9000000)));
const textoAlta = conDni.body.replies.join("\n");
check("lo registra y sigue con el turno", /registrado/i.test(textoAlta), textoAlta.slice(0, 60));
check("y le ofrece las practicas", /1\./.test(textoAlta));

const conPractica = await decir(nuevoTel, "1");
const textoHorarios = conPractica.body.replies.join("\n");
check("ofrece horarios reales", /\d\. \w+ \d+ de \w+ a las \d{2}:\d{2}/.test(textoHorarios), textoHorarios.slice(0, 80));

const eligeHorario = await decir(nuevoTel, "1");
check(
  "pide confirmacion antes de agendar",
  /confirmar/i.test(eligeHorario.body.replies.join(" ")),
  eligeHorario.body?.replies?.[0]?.slice(0, 80),
);

const confirma = await decir(nuevoTel, "si");
check("agenda el turno", /Te espero/i.test(confirma.body.replies.join(" ")), confirma.body?.replies?.[0]);

/* El turno tiene que existir de verdad en la agenda. */
const pacienteNuevo = (await call(t, "/patients/search?q=Gomez")).body.find(
  (p) => p.firstName === "Ana" && p.lastName === "Gomez",
);
check("el paciente quedo creado", !!pacienteNuevo, pacienteNuevo?.docNumber);

const susTurnos = await decir(nuevoTel, "3");
check(
  "consultar mis turnos muestra el que acaba de sacar",
  /proximos turnos/i.test(susTurnos.body.replies.join(" ")),
  susTurnos.body?.replies?.[0]?.replace(/\n/g, " ").slice(0, 80),
);

/* --- El bot no inventa: el turno no se pisa con otro -------------------- */

const huecosAntes = (await call(t, "/slots?limit=5")).body;
check("GET /slots devuelve huecos", huecosAntes.length > 0, `${huecosAntes.length} huecos`);

const primerHueco = huecosAntes[0];
const tomadoAMano = await call(t, "/appointments", {
  method: "POST",
  body: JSON.stringify({
    patientId,
    professionalId: primerHueco.professionalId,
    locationId: primerHueco.locationId,
    chairId: primerHueco.chairId,
    date: primerHueco.startsAt.slice(0, 10),
    time: new Date(primerHueco.startsAt).toTimeString().slice(0, 5),
    durationMin: 30,
    status: "programado",
  }),
});
check("un hueco ofrecido se puede agendar tal cual", tomadoAMano.status === 201, primerHueco.startsAt);

const huecosDespues = (await call(t, "/slots?limit=5")).body;
check(
  "y deja de ofrecerse apenas se toma",
  !huecosDespues.some(
    (hueco) =>
      hueco.startsAt === primerHueco.startsAt &&
      hueco.professionalId === primerHueco.professionalId,
  ),
);

/* --- Reprogramar --------------------------------------------------------- */

const reprograma = await decir(nuevoTel, "2");
check(
  "reprogramar lista los turnos propios",
  /cual queres mover/i.test(reprograma.body.replies.join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "")),
  reprograma.body?.replies?.[0]?.replace(/\n/g, " ").slice(0, 60),
);

const eligeCual = await decir(nuevoTel, "1");
check("y ofrece horarios nuevos", /\d\. \w+ \d+ de \w+/.test(eligeCual.body.replies.join("\n")));

const nuevoHorario = await decir(nuevoTel, "1");
check("pide confirmar el cambio", /confirmar/i.test(nuevoHorario.body.replies.join(" ")));

const confirmaCambio = await decir(nuevoTel, "si");
check("reprograma", /Te espero/i.test(confirmaCambio.body.replies.join(" ")));

const turnosDespues = await decir(nuevoTel, "3");
const lineas = (turnosDespues.body.replies.join("\n").match(/·/g) ?? []).length;
check("queda un solo turno despues de mover", lineas === 1, `${lineas} turnos`);

/* --- Derivar a una persona ----------------------------------------------- */

const derivar = await decir(nuevoTel, "quiero hablar con alguien");
check("deriva al consultorio", /le aviso al consultorio/i.test(derivar.body.replies.join(" ")));

const derivada = (await call(t, "/bot/status")).body.conversations.find((c) => c.phone === nuevoTel);
check("la charla queda tomada por una persona", derivada?.handoff === true && derivada?.state === "derivado");

const calladoDespues = await decir(nuevoTel, "hola?");
check("y el bot se calla", calladoDespues.body.replies.length === 0);

check(
  "recepcion no puede devolversela al bot -> 403",
  (await call(recepcion, `/bot/conversations/${derivada.id}/handoff`, {
    method: "PUT",
    body: JSON.stringify({ handoff: false }),
  })).status === 403,
);

check(
  "pero si puede contestar a mano -> 204",
  (await call(recepcion, `/bot/conversations/${derivada.id}/reply`, {
    method: "POST",
    body: JSON.stringify({ text: "Hola Ana, te llamamos en un rato." }),
  })).status === 204,
);

check(
  "un admin se la devuelve al bot -> 204",
  (await call(t, `/bot/conversations/${derivada.id}/handoff`, {
    method: "PUT",
    body: JSON.stringify({ handoff: false }),
  })).status === 204,
);
check(
  "y el bot vuelve a contestar",
  (await decir(nuevoTel, "hola")).body.replies.length > 0,
);

/* --- Lo que el bot nunca hace -------------------------------------------- */

const curioso = await decir(nuevoTel, "cuanto debo?");
check(
  "no contesta por la deuda del paciente",
  !/\$/.test(curioso.body.replies.join(" ")),
  curioso.body?.replies?.[0]?.slice(0, 50),
);

/* --- Un paciente que el consultorio ya tiene cargado ---------------------- */

// Una ficha propia y activa: la de "Api Prueba" queda archivada mas arriba, y
// una archivada no se reabre por WhatsApp (a proposito).
const dniConocido = String(40000000 + (Number(stamp) % 9000000));
const yaCargado = await call(t, "/patients", {
  method: "POST",
  body: JSON.stringify({
    firstName: "Carmen",
    lastName: `Vieja${stamp}`,
    docType: "DNI",
    docNumber: dniConocido,
  }),
});
check("un paciente ya cargado en el consultorio", yaCargado.status === 201);

const conocidoTel = `54911${String(Number(stamp) + 59).slice(-8)}`;
await decir(conocidoTel, "quiero un turno");
await decir(conocidoTel, `Carmen Vieja${stamp}`);
const reconocido = await decir(conocidoTel, dniConocido);
check(
  "a un paciente que ya existe lo reconoce en vez de fallar",
  /ya te encontre/i.test(reconocido.body.replies.join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "")),
  reconocido.body?.replies?.[0],
);

const reconocida = (await call(t, "/bot/status")).body.conversations.find(
  (c) => c.phone === conocidoTel,
);
check(
  "y la charla queda atada a esa ficha",
  reconocida?.patientId === yaCargado.body.id,
  reconocida?.patientName,
);

/* Con el DNI de otro no se entra: el documento solo no es una identidad. */
const impostorTel = `54911${String(Number(stamp) + 71).slice(-8)}`;
await decir(impostorTel, "quiero un turno");
await decir(impostorTel, "Carlos Impostor");
const impostor = await decir(impostorTel, dniConocido);
check(
  "con el DNI de otro no abre su ficha",
  /no pude confirmar/i.test(impostor.body.replies.join(" ")),
  impostor.body?.replies?.[0]?.slice(0, 50),
);

const charlaImpostor = (await call(t, "/bot/status")).body.conversations.find(
  (c) => c.phone === impostorTel,
);
check(
  "y esa charla la toma una persona, sin decirle si el DNI existe",
  charlaImpostor?.handoff === true && charlaImpostor?.patientId === null,
);

/* --- Nadie queda atrapado en el medio ------------------------------------ */

const trabadoTel = `54911${String(Number(stamp) + 21).slice(-8)}`;
await decir(trabadoTel, "hola");
await decir(trabadoTel, "necesito un turno");
await decir(trabadoTel, "Trabado Prueba");
await decir(trabadoTel, String(38000000 + (Number(stamp) % 900000)));
await decir(trabadoTel, "1");

const saludoEnElMedio = await decir(trabadoTel, "hola");
check(
  "un saludo en el medio no se toma como opcion",
  /Elegi/i.test(saludoEnElMedio.body.replies.join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "")),
);

const segundoFallo = await decir(trabadoTel, "gracias!");
check(
  "a la segunda vez que no entiende, vuelve al menu",
  /1\. Sacar un turno/.test(segundoFallo.body.replies.join("\n")),
  segundoFallo.body?.replies?.[0],
);

/* Pedir una persona tiene que funcionar desde cualquier lado. */
const escapeTel = `54911${String(Number(stamp) + 33).slice(-8)}`;
await decir(escapeTel, "quiero un turno");
await decir(escapeTel, "Escape Prueba");
await decir(escapeTel, String(37000000 + (Number(stamp) % 900000)));
await decir(escapeTel, "1");
const pideHumano = await decir(escapeTel, "quiero hablar con alguien");
check(
  "se puede pedir una persona en el medio del flujo",
  /le aviso al consultorio/i.test(pideHumano.body.replies.join(" ")),
);

const charlaDerivada = (await call(t, "/bot/status")).body.conversations.find(
  (c) => c.phone === escapeTel,
);
check("y la charla queda derivada", charlaDerivada?.handoff === true);

/* Una charla vieja arranca de cero: los huecos que ofrecimos ya no existen. */
const viejoTel = `54911${String(Number(stamp) + 47).slice(-8)}`;
await decir(viejoTel, "quiero un turno");
await decir(viejoTel, "Vieja Prueba");
await decir(viejoTel, String(36000000 + (Number(stamp) % 900000)));
await decir(viejoTel, "1");

// El cliente de los recordatorios ya se cerro: se abre uno propio.
const botPg = new RemClient({ connectionString: env.DATABASE_URL });
await botPg.connect();
await botPg.query(
  "update bot_conversations set last_inbound_at = now() - interval '4 hours' where phone = $1",
  [viejoTel],
);

const despuesDeHoras = await decir(viejoTel, "2");
await botPg.end();

check(
  "una charla vieja no retoma donde quedo",
  !/Tengo estos horarios/.test(despuesDeHoras.body.replies.join("\n")),
  despuesDeHoras.body?.replies?.[0]?.replace(/\n/g, " ").slice(0, 60),
);

/* --- La charla queda registrada ------------------------------------------ */

const conversacion = (await call(t, "/bot/status")).body.conversations.find((c) => c.phone === nuevoTel);
check("la conversacion guarda ida y vuelta", conversacion.messages.length > 10, `${conversacion?.messages?.length} mensajes`);
check("y se sabe de que paciente es", !!conversacion.patientName, conversacion?.patientName);
check(
  "otra clinica no ve las conversaciones",
  (await call(otherClinic, "/bot/status")).body.conversations.length === 0,
);

/* --- El webhook manda al bot lo que no es respuesta de recordatorio ------- */

const porWebhook = await callWebhook({
  entry: [
    {
      changes: [
        { value: { messages: [{ from: nuevoTel, text: { body: "3" } }] } },
      ],
    },
  ],
});
check("el webhook le pasa el mensaje al asistente", porWebhook.body?.bot === 1, JSON.stringify(porWebhook.body));

check("GET /patient-files", (await call(t, "/patient-files")).status === 200);
check("OpenAPI publicado", (await fetch(BASE.replace("/api/v1", "") + "/docs-json")).ok);

console.log(`\n${pass}/${pass + fail} checks OK`);
process.exit(fail ? 1 : 0);
