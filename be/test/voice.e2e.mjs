// Prueba de punta a punta del asistente de voz contra la API y la base reales.
//   API_URL=http://localhost:4000/api/v1 SERVICE_JWT_SECRET=... node test/voice.e2e.mjs
import { SignJWT } from "jose";
import assert from "node:assert/strict";
import { execSync } from "node:child_process";

const API = process.env.API_URL ?? "http://localhost:4100/api/v1";
const SECRET = process.env.SERVICE_JWT_SECRET;
const PSQL = process.env.PSQL ?? "psql -h localhost -p 55432 -U odonto -d odonto -At";
const sql = (q) => execSync(`${PSQL} -c "${q.replace(/"/g, '\\"')}"`).toString().trim();

const [userId, clinicId] = sql("select id||'|'||clinic_id from users where email='admin@odonto.local'").split("|");
const patient = sql("select id||'|'||first_name||' '||last_name from patients where mobile is not null and is_active order by last_name limit 1").split("|");
const patientId = patient[0];
const patientName = patient[1];

async function token() {
  return new SignJWT({ email: "admin@odonto.local", role: "owner", clinicId, professionalId: null })
    .setProtectedHeader({ alg: "HS256" }).setSubject(userId).setIssuer("odonto-fe").setAudience("odonto-be")
    .setIssuedAt().setExpirationTime("60s").sign(new TextEncoder().encode(SECRET));
}

let state = { patientId: null, pending: null, options: null };
async function say(text, { auto = false } = {}) {
  const res = await fetch(`${API}/voice/command`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" },
    body: JSON.stringify({ text, patientId: state.patientId, pending: state.pending, options: state.options?.map((o) => o.command) ?? null, autoConfirm: auto }),
  });
  const body = await res.json();
  assert.equal(res.status, 200, `${text}: ${JSON.stringify(body)}`);
  state = { patientId: body.patientId, pending: body.pending, options: body.options };
  console.log(`  > "${text}"\n    [${body.outcome}] ${body.reply}`);
  return body;
}

let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log(`ok   ${name}`); } catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
}

// Estado limpio para repetir la prueba.
sql(`delete from tooth_findings where patient_id='${patientId}'`);
sql(`delete from treatment_plans where patient_id='${patientId}'`);

await check("sin paciente no escribe nada", async () => {
  const r = await say("extracción de pieza 18");
  assert.equal(r.outcome, "error");
});

await check("abrir paciente por nombre", async () => {
  const r = await say(`atendemos a ${patientName}`);
  assert.equal(r.outcome, "done");
  assert.equal(r.scene.patient.id, patientId);
  assert.equal(r.scene.view, "odontograma");
});

await check("extraccion pide confirmacion y no guarda hasta el si", async () => {
  const r = await say("extracción de pieza 18");
  assert.equal(r.outcome, "confirm");
  assert.equal(sql(`select count(*) from tooth_findings where patient_id='${patientId}'`), "0");
  const ok = await say("sí");
  assert.equal(ok.outcome, "done");
  assert.equal(ok.scene.status, "saved");
  assert.deepEqual(ok.scene.highlight, [18]);
  assert.equal(sql(`select finding||'/'||state from tooth_findings where patient_id='${patientId}' and tooth_number=18`), "extraccion/planificado");
});

await check("decirlo dos veces no duplica", async () => {
  await say("extracción de pieza 18");
  const r = await say("sí");
  assert.match(r.reply, /ya estaba cargado/i);
  assert.equal(sql(`select count(*) from tooth_findings where patient_id='${patientId}' and tooth_number=18`), "1");
});

await check("cancelar no guarda", async () => {
  await say("caries en el 26");
  const r = await say("no");
  assert.equal(r.pending, null);
  assert.equal(sql(`select count(*) from tooth_findings where patient_id='${patientId}' and tooth_number=26`), "0");
});

await check("caries con caras", async () => {
  await say("caries en el 16 oclusal y distal");
  await say("dale");
  assert.equal(sql(`select array_to_string(surfaces,',') from tooth_findings where patient_id='${patientId}' and tooth_number=16`).split(",").sort().join(), "distal,oclusal");
});

await check("pieza en palabras", async () => {
  await say("conducto en la pieza cuatro seis", { auto: true });
  assert.equal(sql(`select finding from tooth_findings where patient_id='${patientId}' and tooth_number=46`), "conducto");
});

await check("leer cada pieza", async () => {
  const r = await say("leé cada pieza");
  assert.equal(r.speak.length, 3, `lineas: ${r.speak.length}`);
  assert.equal(r.speak[0].tooth, 16);
});

await check("agregar implante al presupuesto (con aclaracion si hace falta)", async () => {
  let r = await say("agregá un implante en la pieza 36 al presupuesto");
  if (r.outcome === "clarify") r = await say("el primero");
  assert.equal(r.outcome, "confirm");
  r = await say("sí");
  assert.equal(r.outcome, "done");
  assert.equal(r.scene.view, "presupuesto");
  assert.equal(r.scene.plan.items.length, 1);
});

await check("modificar el valor del implante", async () => {
  await say("modificame el valor del implante a novecientos cincuenta mil");
  const r = await say("sí");
  assert.equal(r.scene.plan.items[0].unitPrice, 950000);
  assert.equal(r.scene.plan.patientAmount, 950000);
});

await check("descuento del 10%", async () => {
  await say("aplicá un diez por ciento de descuento");
  const r = await say("sí");
  assert.equal(r.scene.plan.patientAmount, 855000);
  assert.equal(r.scene.plan.discountPercent, 10);
  assert.equal(r.scene.plan.items[0].unitPrice, 950000, "el precio de lista no cambia");
});

await check("un item nuevo hereda el descuento", async () => {
  await say("agregá extracción simple en la pieza 38 al presupuesto");
  let r = state.options ? await say("el primero") : { outcome: "confirm" };
  r = await say("sí");
  assert.equal(r.scene.plan.discountPercent, 10);
});

await check("quitar descuento", async () => {
  await say("quitá el descuento, descuento del 0%");
  const r = await say("sí");
  assert.equal(r.scene.plan.discountPercent, 0);
});

await check("enviar presupuesto por WhatsApp", async () => {
  const r = await say("enviá el presupuesto por WhatsApp");
  assert.equal(r.outcome, "confirm");
  const ok = await say("sí");
  assert.equal(ok.scene.view, "whatsapp");
  assert.equal(ok.scene.whatsapp.simulated, true);
  assert.equal(sql(`select status from treatment_plans where patient_id='${patientId}' limit 1`), "presentado");
});

await check("radiografia sin estudios cargados avisa", async () => {
  const r = await say("mostrá la radiografía");
  assert.ok(["error", "done"].includes(r.outcome));
});

await check("video explicativo", async () => {
  const r = await say("mostrale el video del implante al paciente");
  assert.equal(r.scene.view, "educacion");
  assert.equal(r.speak.length, 5);
});

let signUrl;
await check("consentimiento con QR", async () => {
  let r = await say("mandá el consentimiento del implante");
  if (r.outcome === "clarify") r = await say("el primero");
  assert.equal(r.outcome, "confirm");
  r = await say("sí");
  assert.equal(r.scene.view, "consentimiento");
  signUrl = r.scene.consent.signUrl;
  assert.match(signUrl, /^http:\/\/192\.168\.1\.50:3000\/firmar\/[A-Za-z0-9_-]{30,}$/);
  assert.equal(r.scene.consent.signed, false);
  assert.match(r.reply, /^Consentimiento listo/);
});

await check("el paciente abre el QR y ve solo el documento", async () => {
  const t = signUrl.split("/").pop();
  const res = await fetch(`${API}/public/consents/${t}`);
  assert.equal(res.status, 200);
  const doc = await res.json();
  assert.equal(doc.status, "pendiente");
  assert.ok(doc.body.length > 50);
  assert.deepEqual(Object.keys(doc).sort(), ["body", "clinicName", "expiresAt", "footer", "patientName", "professionalName", "status", "title"]);
  const bad = await fetch(`${API}/public/consents/token-que-no-existe-0000000000000000`);
  assert.equal(bad.status, 404);
});

await check("firma desde el celular, queda archivada y la TV se entera", async () => {
  const t = signUrl.split("/").pop();
  const stroke = Array.from({ length: 30 }, (_, i) => ({ x: i / 30, y: 0.5 + Math.sin(i / 3) * 0.2 }));
  const res = await fetch(`${API}/public/consents/${t}/sign`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-client-ip": "10.0.0.7" },
    body: JSON.stringify({ signerName: "Paciente de Prueba", signerDocument: "30111222", signerRelation: "paciente", signature: [stroke] }),
  });
  assert.equal(res.status, 200, await res.clone().text());
  const scene = await (await fetch(`${API}/voice/screen`, { headers: { Authorization: `Bearer ${await token()}` } })).json();
  assert.equal(scene.consent.signed, true);
  assert.match(scene.message, /firmó/);
  assert.equal(sql(`select status||'/'||signed_ip||'/'||(file_id is not null) from consents where patient_id='${patientId}' order by created_at desc limit 1`), "firmado/10.0.0.7/true");
});

await check("el enlace sirve una sola vez", async () => {
  const t = signUrl.split("/").pop();
  const res = await fetch(`${API}/public/consents/${t}`);
  assert.equal(res.status, 404);
  assert.equal(sql(`select count(*) from consents where sign_token_hash is not null and patient_id='${patientId}'`), "0");
});

await check("lo que no entiende no toca nada", async () => {
  const before = sql(`select count(*) from tooth_findings where patient_id='${patientId}'`);
  const r = await say("hoy hace mucho calor");
  assert.equal(r.outcome, "ignored");
  assert.equal(sql(`select count(*) from tooth_findings where patient_id='${patientId}'`), before);
});

console.log(failed === 0 ? "\nTodo bien." : `\n${failed} prueba(s) fallaron.`);
process.exit(failed === 0 ? 0 : 1);
