import "./load-env";
import bcrypt from "bcryptjs";
import { getScriptDb } from "./client";
import {
  appointments,
  chairs,
  clinicalNotes,
  clinics,
  consentTemplates,
  insurancePlans,
  insurers,
  locations,
  medicalAlerts,
  medicalRecords,
  patientCoverages,
  patients,
  practices,
  professionalLocations,
  professionals,
  reminderTemplates,
  toothFindings,
  treatmentItems,
  users,
  workingHours,
} from "./schema/index";
import { PERMANENT_TEETH } from "../constants/teeth";
import { DEFAULT_CONSENT_TEMPLATES } from "../modules/consents/default-templates";

/* ------------------------------------------------------------------ */
/* Utilidades                                                          */
/* ------------------------------------------------------------------ */

let seed = 42;
/** Random determinista para que el seed sea reproducible. */
function rand(): number {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
}
function pick<T>(items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)]!;
}
function randInt(min: number, max: number): number {
  return Math.floor(rand() * (max - min + 1)) + min;
}
function chance(p: number): boolean {
  return rand() < p;
}
function atTime(base: Date, hour: number, minute: number): Date {
  const d = new Date(base);
  d.setHours(hour, minute, 0, 0);
  return d;
}
function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}
function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

const NOMBRES_F = ["Maria", "Ana", "Lucia", "Sofia", "Valentina", "Camila", "Julieta", "Martina", "Florencia", "Carla", "Paula", "Rocio"];
const NOMBRES_M = ["Juan", "Martin", "Diego", "Nicolas", "Federico", "Santiago", "Matias", "Pablo", "Gonzalo", "Ezequiel", "Tomas", "Ignacio"];
const APELLIDOS = ["Gomez", "Fernandez", "Rodriguez", "Lopez", "Martinez", "Perez", "Garcia", "Sanchez", "Romero", "Alvarez", "Torres", "Ruiz", "Ramirez", "Flores", "Benitez", "Acosta", "Medina", "Herrera", "Aguirre", "Molina"];
const CIUDADES = ["Buenos Aires", "La Plata", "Quilmes", "Lanus", "Avellaneda", "San Isidro", "Tigre", "Moron"];
const CALLES = ["Av. Rivadavia", "Av. Corrientes", "San Martin", "Belgrano", "Mitre", "Sarmiento", "Alsina", "Moreno"];

/* ------------------------------------------------------------------ */
/* Seed                                                                */
/* ------------------------------------------------------------------ */

const { db, pool } = getScriptDb();

async function main() {
  // Correr el seed dos veces reventaba con un error de clave duplicada de
  // Postgres. Mejor avisar y salir: en produccion se ejecuta a mano y conviene
  // que no toque una base que ya tiene datos.
  const existing = await db.query.clinics.findFirst({ columns: { id: true, name: true } });
  if (existing) {
    console.log(`La base ya tiene datos ("${existing.name}"). No se sembro nada.`);
    console.log("Para empezar de cero: npm run db:reset && npm run db:migrate && npm run db:seed");
    await pool.end();
    return;
  }

  console.log("Sembrando datos de ejemplo...");

  /* --- Clinica ---------------------------------------------------- */
  const [clinic] = await db
    .insert(clinics)
    .values({
      name: "Consultorio Odontologico Sonrisa",
      slug: "sonrisa",
      taxId: "30-71234567-8",
      email: "hola@sonrisa.com.ar",
      phone: "+54 11 4444-5555",
      plan: "profesional",
      settings: {
        defaultSlotMinutes: 30,
        agendaStartHour: 8,
        agendaEndHour: 20,
        remindersEnabled: true,
        reminderOffsets: [2880, 180],
      },
    })
    .returning();

  const clinicId = clinic!.id;

  /* --- Sedes y sillones ------------------------------------------- */
  const insertedLocations = await db
    .insert(locations)
    .values([
      {
        clinicId,
        name: "Sede Centro",
        address: "Av. Corrientes 1234",
        city: "Buenos Aires",
        province: "CABA",
        phone: "+54 11 4444-5555",
        color: "#0ea5e9",
      },
      {
        clinicId,
        name: "Sede Norte",
        address: "Av. Maipu 890",
        city: "Vicente Lopez",
        province: "Buenos Aires",
        phone: "+54 11 4777-8888",
        color: "#8b5cf6",
      },
    ])
    .returning();

  const centro = insertedLocations[0]!;
  const norte = insertedLocations[1]!;

  const insertedChairs = await db
    .insert(chairs)
    .values([
      { locationId: centro.id, name: "Sillon 1", color: "#38bdf8", sortOrder: 1 },
      { locationId: centro.id, name: "Sillon 2", color: "#34d399", sortOrder: 2 },
      { locationId: centro.id, name: "Sillon 3", color: "#fbbf24", sortOrder: 3 },
      { locationId: norte.id, name: "Sillon A", color: "#a78bfa", sortOrder: 1 },
      { locationId: norte.id, name: "Sillon B", color: "#f472b6", sortOrder: 2 },
    ])
    .returning();

  const centroChairs = insertedChairs.filter((c) => c.locationId === centro.id);
  const norteChairs = insertedChairs.filter((c) => c.locationId === norte.id);

  /* --- Usuarios --------------------------------------------------- */
  const adminEmail = process.env.SEED_ADMIN_EMAIL ?? "admin@odonto.local";
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "admin1234";
  const hash = await bcrypt.hash(adminPassword, 10);

  const insertedUsers = await db
    .insert(users)
    .values([
      { clinicId, name: "Administracion", email: adminEmail, passwordHash: hash, role: "owner", emailVerified: new Date() },
      { clinicId, name: "Dra. Laura Benitez", email: "laura@sonrisa.com.ar", passwordHash: hash, role: "odontologo", emailVerified: new Date() },
      { clinicId, name: "Dr. Marcos Silva", email: "marcos@sonrisa.com.ar", passwordHash: hash, role: "odontologo", emailVerified: new Date() },
      { clinicId, name: "Recepcion Centro", email: "recepcion@sonrisa.com.ar", passwordHash: hash, role: "recepcion", emailVerified: new Date() },
    ])
    .returning();

  /* --- Profesionales ---------------------------------------------- */
  const insertedProfessionals = await db
    .insert(professionals)
    .values([
      {
        clinicId,
        userId: insertedUsers[1]!.id,
        firstName: "Laura",
        lastName: "Benitez",
        licenseNumber: "MN 45871",
        specialty: "Odontologia general y endodoncia",
        email: "laura@sonrisa.com.ar",
        color: "#6366f1",
        commissionPct: 45,
      },
      {
        clinicId,
        userId: insertedUsers[2]!.id,
        firstName: "Marcos",
        lastName: "Silva",
        licenseNumber: "MN 51203",
        specialty: "Implantologia y cirugia",
        email: "marcos@sonrisa.com.ar",
        color: "#f97316",
        commissionPct: 50,
      },
      {
        clinicId,
        firstName: "Sofia",
        lastName: "Duarte",
        licenseNumber: "MN 60112",
        specialty: "Ortodoncia",
        email: "sofia@sonrisa.com.ar",
        color: "#10b981",
        commissionPct: 40,
      },
      {
        clinicId,
        firstName: "Andres",
        lastName: "Pereyra",
        licenseNumber: "MN 48920",
        specialty: "Odontopediatria",
        email: "andres@sonrisa.com.ar",
        color: "#ec4899",
        commissionPct: 40,
      },
    ])
    .returning();

  await db.insert(professionalLocations).values([
    { professionalId: insertedProfessionals[0]!.id, locationId: centro.id },
    { professionalId: insertedProfessionals[0]!.id, locationId: norte.id },
    { professionalId: insertedProfessionals[1]!.id, locationId: centro.id },
    { professionalId: insertedProfessionals[2]!.id, locationId: norte.id },
    { professionalId: insertedProfessionals[3]!.id, locationId: centro.id },
  ]);

  const workingRows = [] as (typeof workingHours.$inferInsert)[];
  for (const prof of insertedProfessionals) {
    const locs = prof.id === insertedProfessionals[2]!.id ? [norte] : [centro];
    for (const loc of locs) {
      for (let weekday = 1; weekday <= 5; weekday++) {
        workingRows.push({
          professionalId: prof.id,
          locationId: loc.id,
          weekday,
          startTime: "09:00:00",
          endTime: "18:00:00",
        });
      }
    }
  }
  await db.insert(workingHours).values(workingRows);

  /* --- Practicas -------------------------------------------------- */
  const insertedPractices = await db
    .insert(practices)
    .values([
      { clinicId, code: "01.01", name: "Consulta y diagnostico", category: "Diagnostico", defaultDurationMin: 20, basePrice: "12000", color: "#0ea5e9" },
      { clinicId, code: "01.02", name: "Consulta de urgencia", category: "Diagnostico", defaultDurationMin: 30, basePrice: "18000", color: "#ef4444" },
      { clinicId, code: "02.01", name: "Tartrectomia (limpieza)", category: "Preventiva", defaultDurationMin: 40, basePrice: "22000", color: "#22c55e" },
      { clinicId, code: "02.02", name: "Aplicacion de fluor", category: "Preventiva", defaultDurationMin: 20, basePrice: "9000", color: "#22c55e" },
      { clinicId, code: "02.03", name: "Sellador de fosas y fisuras", category: "Preventiva", defaultDurationMin: 25, basePrice: "11000", requiresTooth: true, color: "#14b8a6" },
      { clinicId, code: "03.01", name: "Obturacion simple (1 cara)", category: "Operatoria", defaultDurationMin: 40, basePrice: "24000", requiresTooth: true, requiresSurfaces: true, color: "#3b82f6" },
      { clinicId, code: "03.02", name: "Obturacion compuesta (2 caras)", category: "Operatoria", defaultDurationMin: 50, basePrice: "31000", requiresTooth: true, requiresSurfaces: true, color: "#3b82f6" },
      { clinicId, code: "03.03", name: "Obturacion compleja (3+ caras)", category: "Operatoria", defaultDurationMin: 60, basePrice: "38000", requiresTooth: true, requiresSurfaces: true, color: "#3b82f6" },
      { clinicId, code: "04.01", name: "Tratamiento de conducto unirradicular", category: "Endodoncia", defaultDurationMin: 70, basePrice: "62000", requiresTooth: true, color: "#a855f7" },
      { clinicId, code: "04.02", name: "Tratamiento de conducto multirradicular", category: "Endodoncia", defaultDurationMin: 90, basePrice: "88000", requiresTooth: true, color: "#a855f7" },
      { clinicId, code: "05.01", name: "Extraccion simple", category: "Cirugia", defaultDurationMin: 40, basePrice: "28000", requiresTooth: true, color: "#f43f5e" },
      { clinicId, code: "05.02", name: "Extraccion quirurgica", category: "Cirugia", defaultDurationMin: 70, basePrice: "55000", requiresTooth: true, color: "#f43f5e" },
      { clinicId, code: "05.03", name: "Implante unitario", category: "Cirugia", defaultDurationMin: 90, basePrice: "420000", requiresTooth: true, color: "#f97316" },
      { clinicId, code: "06.01", name: "Corona de porcelana", category: "Protesis", defaultDurationMin: 60, basePrice: "180000", requiresTooth: true, color: "#eab308" },
      { clinicId, code: "06.02", name: "Perno muñon colado", category: "Protesis", defaultDurationMin: 50, basePrice: "75000", requiresTooth: true, color: "#eab308" },
      { clinicId, code: "07.01", name: "Consulta de ortodoncia", category: "Ortodoncia", defaultDurationMin: 30, basePrice: "20000", color: "#10b981" },
      { clinicId, code: "07.02", name: "Control de ortodoncia", category: "Ortodoncia", defaultDurationMin: 25, basePrice: "26000", color: "#10b981" },
      { clinicId, code: "08.01", name: "Blanqueamiento en consultorio", category: "Estetica", defaultDurationMin: 60, basePrice: "95000", color: "#06b6d4" },
      { clinicId, code: "09.01", name: "Radiografia periapical", category: "Diagnostico", defaultDurationMin: 15, basePrice: "8000", requiresTooth: true, color: "#64748b" },
      { clinicId, code: "09.02", name: "Radiografia panoramica", category: "Diagnostico", defaultDurationMin: 20, basePrice: "26000", color: "#64748b" },
    ])
    .returning();

  /* --- Obras sociales --------------------------------------------- */
  const insertedInsurers = await db
    .insert(insurers)
    .values([
      { clinicId, name: "Particular", code: "PART" },
      { clinicId, name: "OSDE", code: "OSDE", phone: "0810-555-6733" },
      { clinicId, name: "Swiss Medical", code: "SWM", phone: "0810-333-8876" },
      { clinicId, name: "IOMA", code: "IOMA", phone: "0800-222-4662" },
      { clinicId, name: "Galeno", code: "GAL", phone: "0810-333-4253" },
    ])
    .returning();

  const insertedPlans = await db
    .insert(insurancePlans)
    .values([
      { insurerId: insertedInsurers[1]!.id, name: "210", code: "OSDE-210" },
      { insurerId: insertedInsurers[1]!.id, name: "310", code: "OSDE-310" },
      { insurerId: insertedInsurers[2]!.id, name: "SMG02", code: "SWM-02" },
      { insurerId: insertedInsurers[3]!.id, name: "Plan Basico", code: "IOMA-B" },
      { insurerId: insertedInsurers[4]!.id, name: "Azul", code: "GAL-AZ" },
    ])
    .returning();

  /* --- Plantillas de recordatorio --------------------------------- */
  await db.insert(reminderTemplates).values([
    {
      clinicId,
      name: "Recordatorio 48 horas antes",
      channel: "whatsapp",
      offsetMinutes: 2880,
      body: "Hola {{paciente}}! Te recordamos tu turno en {{clinica}} el {{fecha}} a las {{hora}} con {{profesional}} ({{sede}}). Respondé SI para confirmar o NO para cancelar.",
      // Nombre de la plantilla aprobada en WhatsApp y el orden de sus variables.
      providerTemplate: "recordatorio_turno_48h",
      providerLanguage: "es_AR",
      providerVariables: ["paciente", "fecha", "hora", "profesional"],
    },
    {
      clinicId,
      name: "Recordatorio 3 horas antes",
      channel: "whatsapp",
      offsetMinutes: 180,
      body: "{{paciente}}, te esperamos hoy a las {{hora}} en {{sede}} ({{direccion}}). Cualquier cambio avisanos por este medio.",
      providerTemplate: "recordatorio_turno_hoy",
      providerLanguage: "es_AR",
      providerVariables: ["paciente", "hora", "sede"],
    },
  ]);

  /* --- Plantillas de consentimiento -------------------------------- */
  await db.insert(consentTemplates).values(
    DEFAULT_CONSENT_TEMPLATES.map((template) => ({ ...template, clinicId })),
  );

  /* --- Pacientes --------------------------------------------------- */
  const patientRows: (typeof patients.$inferInsert)[] = [];
  const total = 40;
  for (let i = 0; i < total; i++) {
    const female = chance(0.55);
    const firstName = female ? pick(NOMBRES_F) : pick(NOMBRES_M);
    const lastName = pick(APELLIDOS);
    const year = randInt(1955, 2016);
    patientRows.push({
      clinicId,
      recordNumber: String(1000 + i),
      firstName,
      lastName,
      docType: "DNI",
      docNumber: String(randInt(12_000_000, 48_000_000)),
      birthDate: `${year}-${String(randInt(1, 12)).padStart(2, "0")}-${String(randInt(1, 28)).padStart(2, "0")}`,
      gender: female ? "femenino" : "masculino",
      mobile: `+54 9 11 ${randInt(3000, 6999)}-${randInt(1000, 9999)}`,
      email: `${firstName.toLowerCase()}.${lastName.toLowerCase()}${i}@example.com`,
      address: `${pick(CALLES)} ${randInt(100, 4900)}`,
      city: pick(CIUDADES),
      province: "Buenos Aires",
      referredBy: pick(["Recomendacion", "Instagram", "Google", "Obra social", "Paciente antiguo", null]) as string | null,
      remindersOptIn: chance(0.9),
      createdBy: insertedUsers[0]!.id,
      createdAt: addDays(new Date(), -randInt(1, 540)),
    });
  }
  const insertedPatients = await db.insert(patients).values(patientRows).returning();

  await db.insert(medicalRecords).values(
    insertedPatients.map((p) => ({
      patientId: p.id,
      bloodType: pick(["0+", "A+", "B+", "AB+", "0-", "A-"]),
      allergies: chance(0.2) ? pick(["Penicilina", "Latex", "Ibuprofeno", "Anestesia con vasoconstrictor"]) : null,
      currentMedication: chance(0.25) ? pick(["Enalapril 10mg", "Levotiroxina 75mcg", "Metformina 850mg", "Aspirina 100mg"]) : null,
      conditions: {
        hipertension: chance(0.18),
        diabetes: chance(0.08),
        bruxismo: chance(0.22),
        tabaquismo: chance(0.15),
        anticoagulantes: chance(0.05),
      },
      updatedBy: insertedUsers[1]!.id,
    })),
  );

  const generalAlerts = [
    "Alergia a penicilina",
    "Toma anticoagulantes",
    "Hipertension no controlada",
    "Portador de marcapasos",
    "Alergia al latex",
  ];

  const alertRows = insertedPatients
    .filter(() => chance(0.18))
    .map((p) => {
      const born = p.birthDate ? new Date(p.birthDate) : null;
      const years = born ? new Date().getFullYear() - born.getFullYear() : 0;
      // El embarazo solo tiene sentido en un subconjunto de pacientes.
      const canBePregnant = p.gender === "femenino" && years >= 18 && years <= 45;
      const labels = canBePregnant ? [...generalAlerts, "Embarazo en curso"] : generalAlerts;

      return {
        patientId: p.id,
        severity: pick(["advertencia", "critica", "info"] as const),
        label: pick(labels),
        createdBy: insertedUsers[1]!.id,
      };
    });
  if (alertRows.length) await db.insert(medicalAlerts).values(alertRows);

  const planToInsurer = new Map(insertedPlans.map((pl) => [pl.id, pl.insurerId]));
  const coverageRows = insertedPatients
    .filter(() => chance(0.7))
    .map((p) => {
      const plan = pick(insertedPlans);
      return {
        patientId: p.id,
        insurerId: planToInsurer.get(plan.id)!,
        planId: plan.id,
        memberNumber: `${randInt(10000000, 99999999)}/${randInt(1, 9)}`,
        isPrimary: true,
      };
    });
  if (coverageRows.length) await db.insert(patientCoverages).values(coverageRows);

  /* --- Turnos ------------------------------------------------------ */
  const today = new Date();
  const appointmentRows: (typeof appointments.$inferInsert)[] = [];

  for (let dayOffset = -30; dayOffset <= 21; dayOffset++) {
    const day = addDays(today, dayOffset);
    const weekday = day.getDay();
    if (weekday === 0 || weekday === 6) continue;

    const perDay = randInt(6, 14);
    for (let i = 0; i < perDay; i++) {
      const location = chance(0.7) ? centro : norte;
      const chairPool = location.id === centro.id ? centroChairs : norteChairs;
      const professional =
        location.id === norte.id ? pick([insertedProfessionals[0]!, insertedProfessionals[2]!]) : pick([insertedProfessionals[0]!, insertedProfessionals[1]!, insertedProfessionals[3]!]);
      const practice = pick(insertedPractices);
      const patient = pick(insertedPatients);
      const hour = randInt(9, 18);
      const minute = pick([0, 30]);
      const startsAt = atTime(day, hour, minute);
      const duration = practice.defaultDurationMin;
      const endsAt = new Date(startsAt.getTime() + duration * 60_000);

      let status: (typeof appointments.$inferInsert)["status"] = "programado";
      if (dayOffset < 0) {
        status = chance(0.85) ? "completado" : chance(0.5) ? "ausente" : "cancelado";
      } else if (dayOffset === 0) {
        status = pick(["confirmado", "en_sala", "en_atencion", "completado"] as const);
      } else {
        status = chance(0.55) ? "confirmado" : "programado";
      }

      appointmentRows.push({
        clinicId,
        locationId: location.id,
        patientId: patient.id,
        professionalId: professional.id,
        chairId: pick(chairPool).id,
        practiceId: practice.id,
        startsAt,
        endsAt,
        durationMin: duration,
        status,
        reason: practice.name,
        isFirstVisit: chance(0.12),
        completedAt: status === "completado" ? endsAt : null,
        cancelledAt: status === "cancelado" ? addDays(startsAt, -1) : null,
        createdBy: insertedUsers[3]!.id,
      });
    }
  }

  const insertedAppointments = await db.insert(appointments).values(appointmentRows).returning();
  console.log(`  ${insertedAppointments.length} turnos generados`);

  /* --- Evolucion, hallazgos y produccion --------------------------- */
  const completed = insertedAppointments.filter((a) => a.status === "completado");

  const noteRows = completed.filter(() => chance(0.8)).map((a) => ({
    clinicId,
    patientId: a.patientId,
    appointmentId: a.id,
    professionalId: a.professionalId,
    locationId: a.locationId,
    noteDate: a.startsAt,
    title: a.reason,
    content: pick([
      "Se realiza la practica sin complicaciones. Paciente tolera bien la anestesia. Se indican pautas de higiene y control en 30 dias.",
      "Se completa el procedimiento planificado. Se controla oclusion y se pule la restauracion. Sin dolor al finalizar.",
      "Paciente refiere sensibilidad al frio en el sector. Se realiza el tratamiento y se indica pasta desensibilizante.",
      "Control post operatorio: cicatrizacion favorable, sin signos de infeccion. Se retiran puntos.",
      "Se toma impresion para el laboratorio. Proxima sesion: prueba de la estructura.",
    ]),
    createdBy: insertedUsers[1]!.id,
    createdAt: a.startsAt,
  }));
  if (noteRows.length) await db.insert(clinicalNotes).values(noteRows);

  const findingRows: (typeof toothFindings.$inferInsert)[] = [];
  for (const patient of insertedPatients) {
    const howMany = randInt(0, 7);
    for (let i = 0; i < howMany; i++) {
      const tooth = pick(PERMANENT_TEETH);
      const finding = pick(["caries", "restauracion", "corona", "sellador", "conducto", "extraccion", "ausente"] as const);
      const state = pick(["diagnosticado", "planificado", "realizado", "realizado"] as const);
      findingRows.push({
        clinicId,
        patientId: patient.id,
        toothNumber: tooth,
        surfaces: finding === "caries" || finding === "restauracion" ? [pick(["oclusal", "mesial", "distal", "vestibular"] as const)] : null,
        finding,
        state,
        material: finding === "restauracion" ? pick(["Composite", "Amalgama", "Ionomero"]) : null,
        professionalId: pick(insertedProfessionals).id,
        findingDate: isoDate(addDays(today, -randInt(1, 400))),
        performedAt: state === "realizado" ? addDays(today, -randInt(1, 400)) : null,
        createdBy: insertedUsers[1]!.id,
      });
    }
  }
  if (findingRows.length) await db.insert(toothFindings).values(findingRows);

  const itemRows = completed.map((a) => {
    const practice = insertedPractices.find((p) => p.id === a.practiceId)!;
    return {
      clinicId,
      patientId: a.patientId,
      practiceId: practice.id,
      professionalId: a.professionalId,
      locationId: a.locationId,
      appointmentId: a.id,
      toothNumber: practice.requiresTooth ? pick(PERMANENT_TEETH) : null,
      status: "realizado" as const,
      unitPrice: practice.basePrice,
      patientAmount: practice.basePrice,
      performedAt: a.startsAt,
    };
  });
  if (itemRows.length) await db.insert(treatmentItems).values(itemRows);

  console.log("");
  console.log("Datos de ejemplo cargados.");
  console.log(`  Clinica:      ${clinic!.name}`);
  console.log(`  Pacientes:    ${insertedPatients.length}`);
  console.log(`  Turnos:       ${insertedAppointments.length}`);
  console.log("");
  console.log("  Entra con:");
  console.log(`    email:      ${adminEmail}`);
  console.log(`    contrasena: ${adminPassword}`);
  console.log("");

  await pool.end();
}

main().catch(async (error) => {
  console.error("Error sembrando datos:", error);
  await pool.end().catch(() => {});
  process.exit(1);
});
