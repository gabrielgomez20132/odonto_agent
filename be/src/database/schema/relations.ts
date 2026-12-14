import { relations } from "drizzle-orm";
import { clinics } from "./tenant";
import { users } from "./auth";
import { chairs, locations, professionalLocations, professionals, scheduleBlocks, workingHours } from "./org";
import { insurancePlans, insurers, planPractices, practices } from "./catalog";
import { medicalAlerts, medicalRecords, patientCoverages, patients } from "./patients";
import { appointments, waitlistEntries } from "./appointments";
import {
  clinicalNotes,
  periodontalExams,
  periodontalMeasurements,
  toothFindings,
  toothStates,
} from "./clinical";
import { payments, treatmentItems, treatmentPlans } from "./treatments";
import { patientFiles } from "./media";
import { consentTemplates, consents } from "./consents";
import { calendarAccounts, calendarEvents } from "./calendar";
import { reminderTemplates, reminders } from "./reminders";

export const clinicsRelations = relations(clinics, ({ many }) => ({
  users: many(users),
  locations: many(locations),
  professionals: many(professionals),
  patients: many(patients),
  practices: many(practices),
  insurers: many(insurers),
  appointments: many(appointments),
  reminderTemplates: many(reminderTemplates),
}));

export const usersRelations = relations(users, ({ one }) => ({
  clinic: one(clinics, { fields: [users.clinicId], references: [clinics.id] }),
}));

export const locationsRelations = relations(locations, ({ one, many }) => ({
  clinic: one(clinics, { fields: [locations.clinicId], references: [clinics.id] }),
  chairs: many(chairs),
  appointments: many(appointments),
  professionalLocations: many(professionalLocations),
}));

export const chairsRelations = relations(chairs, ({ one, many }) => ({
  location: one(locations, { fields: [chairs.locationId], references: [locations.id] }),
  appointments: many(appointments),
}));

export const professionalsRelations = relations(professionals, ({ one, many }) => ({
  clinic: one(clinics, { fields: [professionals.clinicId], references: [clinics.id] }),
  user: one(users, { fields: [professionals.userId], references: [users.id] }),
  appointments: many(appointments),
  professionalLocations: many(professionalLocations),
  workingHours: many(workingHours),
  scheduleBlocks: many(scheduleBlocks),
  calendarAccounts: many(calendarAccounts),
}));

export const professionalLocationsRelations = relations(professionalLocations, ({ one }) => ({
  professional: one(professionals, {
    fields: [professionalLocations.professionalId],
    references: [professionals.id],
  }),
  location: one(locations, {
    fields: [professionalLocations.locationId],
    references: [locations.id],
  }),
}));

export const workingHoursRelations = relations(workingHours, ({ one }) => ({
  professional: one(professionals, {
    fields: [workingHours.professionalId],
    references: [professionals.id],
  }),
  location: one(locations, { fields: [workingHours.locationId], references: [locations.id] }),
}));

export const practicesRelations = relations(practices, ({ one, many }) => ({
  clinic: one(clinics, { fields: [practices.clinicId], references: [clinics.id] }),
  planPractices: many(planPractices),
  treatmentItems: many(treatmentItems),
}));

export const insurersRelations = relations(insurers, ({ one, many }) => ({
  clinic: one(clinics, { fields: [insurers.clinicId], references: [clinics.id] }),
  plans: many(insurancePlans),
}));

export const insurancePlansRelations = relations(insurancePlans, ({ one, many }) => ({
  insurer: one(insurers, { fields: [insurancePlans.insurerId], references: [insurers.id] }),
  planPractices: many(planPractices),
}));

export const planPracticesRelations = relations(planPractices, ({ one }) => ({
  plan: one(insurancePlans, { fields: [planPractices.planId], references: [insurancePlans.id] }),
  practice: one(practices, { fields: [planPractices.practiceId], references: [practices.id] }),
}));

export const patientsRelations = relations(patients, ({ one, many }) => ({
  clinic: one(clinics, { fields: [patients.clinicId], references: [clinics.id] }),
  medicalRecord: one(medicalRecords, {
    fields: [patients.id],
    references: [medicalRecords.patientId],
  }),
  coverages: many(patientCoverages),
  alerts: many(medicalAlerts),
  appointments: many(appointments),
  notes: many(clinicalNotes),
  toothStates: many(toothStates),
  toothFindings: many(toothFindings),
  periodontalExams: many(periodontalExams),
  files: many(patientFiles),
  treatmentPlans: many(treatmentPlans),
  treatmentItems: many(treatmentItems),
  payments: many(payments),
  consents: many(consents),
}));

export const patientCoveragesRelations = relations(patientCoverages, ({ one }) => ({
  patient: one(patients, { fields: [patientCoverages.patientId], references: [patients.id] }),
  insurer: one(insurers, { fields: [patientCoverages.insurerId], references: [insurers.id] }),
  plan: one(insurancePlans, {
    fields: [patientCoverages.planId],
    references: [insurancePlans.id],
  }),
}));

export const medicalRecordsRelations = relations(medicalRecords, ({ one }) => ({
  patient: one(patients, { fields: [medicalRecords.patientId], references: [patients.id] }),
}));

export const medicalAlertsRelations = relations(medicalAlerts, ({ one }) => ({
  patient: one(patients, { fields: [medicalAlerts.patientId], references: [patients.id] }),
}));

export const appointmentsRelations = relations(appointments, ({ one, many }) => ({
  clinic: one(clinics, { fields: [appointments.clinicId], references: [clinics.id] }),
  location: one(locations, { fields: [appointments.locationId], references: [locations.id] }),
  patient: one(patients, { fields: [appointments.patientId], references: [patients.id] }),
  professional: one(professionals, {
    fields: [appointments.professionalId],
    references: [professionals.id],
  }),
  chair: one(chairs, { fields: [appointments.chairId], references: [chairs.id] }),
  practice: one(practices, { fields: [appointments.practiceId], references: [practices.id] }),
  notes: many(clinicalNotes),
  reminders: many(reminders),
  files: many(patientFiles),
}));

export const waitlistRelations = relations(waitlistEntries, ({ one }) => ({
  patient: one(patients, { fields: [waitlistEntries.patientId], references: [patients.id] }),
  professional: one(professionals, {
    fields: [waitlistEntries.professionalId],
    references: [professionals.id],
  }),
  location: one(locations, { fields: [waitlistEntries.locationId], references: [locations.id] }),
}));

export const clinicalNotesRelations = relations(clinicalNotes, ({ one }) => ({
  patient: one(patients, { fields: [clinicalNotes.patientId], references: [patients.id] }),
  appointment: one(appointments, {
    fields: [clinicalNotes.appointmentId],
    references: [appointments.id],
  }),
  professional: one(professionals, {
    fields: [clinicalNotes.professionalId],
    references: [professionals.id],
  }),
  author: one(users, { fields: [clinicalNotes.createdBy], references: [users.id] }),
}));

export const toothStatesRelations = relations(toothStates, ({ one }) => ({
  patient: one(patients, { fields: [toothStates.patientId], references: [patients.id] }),
}));

export const toothFindingsRelations = relations(toothFindings, ({ one }) => ({
  patient: one(patients, { fields: [toothFindings.patientId], references: [patients.id] }),
  treatmentItem: one(treatmentItems, {
    fields: [toothFindings.treatmentItemId],
    references: [treatmentItems.id],
  }),
  practice: one(practices, { fields: [toothFindings.practiceId], references: [practices.id] }),
  professional: one(professionals, {
    fields: [toothFindings.professionalId],
    references: [professionals.id],
  }),
  appointment: one(appointments, {
    fields: [toothFindings.appointmentId],
    references: [appointments.id],
  }),
}));

export const periodontalExamsRelations = relations(periodontalExams, ({ one, many }) => ({
  patient: one(patients, { fields: [periodontalExams.patientId], references: [patients.id] }),
  professional: one(professionals, {
    fields: [periodontalExams.professionalId],
    references: [professionals.id],
  }),
  measurements: many(periodontalMeasurements),
}));

export const periodontalMeasurementsRelations = relations(periodontalMeasurements, ({ one }) => ({
  exam: one(periodontalExams, {
    fields: [periodontalMeasurements.examId],
    references: [periodontalExams.id],
  }),
}));

export const treatmentPlansRelations = relations(treatmentPlans, ({ one, many }) => ({
  patient: one(patients, { fields: [treatmentPlans.patientId], references: [patients.id] }),
  professional: one(professionals, {
    fields: [treatmentPlans.professionalId],
    references: [professionals.id],
  }),
  items: many(treatmentItems),
}));

export const treatmentItemsRelations = relations(treatmentItems, ({ one, many }) => ({
  findings: many(toothFindings),
  plan: one(treatmentPlans, { fields: [treatmentItems.planId], references: [treatmentPlans.id] }),
  patient: one(patients, { fields: [treatmentItems.patientId], references: [patients.id] }),
  practice: one(practices, { fields: [treatmentItems.practiceId], references: [practices.id] }),
  professional: one(professionals, {
    fields: [treatmentItems.professionalId],
    references: [professionals.id],
  }),
  appointment: one(appointments, {
    fields: [treatmentItems.appointmentId],
    references: [appointments.id],
  }),
}));

export const paymentsRelations = relations(payments, ({ one }) => ({
  patient: one(patients, { fields: [payments.patientId], references: [patients.id] }),
  location: one(locations, { fields: [payments.locationId], references: [locations.id] }),
}));

export const patientFilesRelations = relations(patientFiles, ({ one }) => ({
  patient: one(patients, { fields: [patientFiles.patientId], references: [patients.id] }),
  appointment: one(appointments, {
    fields: [patientFiles.appointmentId],
    references: [appointments.id],
  }),
  uploader: one(users, { fields: [patientFiles.uploadedBy], references: [users.id] }),
}));

export const consentTemplatesRelations = relations(consentTemplates, ({ one, many }) => ({
  clinic: one(clinics, { fields: [consentTemplates.clinicId], references: [clinics.id] }),
  consents: many(consents),
}));

export const consentsRelations = relations(consents, ({ one }) => ({
  clinic: one(clinics, { fields: [consents.clinicId], references: [clinics.id] }),
  patient: one(patients, { fields: [consents.patientId], references: [patients.id] }),
  template: one(consentTemplates, {
    fields: [consents.templateId],
    references: [consentTemplates.id],
  }),
  treatmentPlan: one(treatmentPlans, {
    fields: [consents.treatmentPlanId],
    references: [treatmentPlans.id],
  }),
  professional: one(professionals, {
    fields: [consents.professionalId],
    references: [professionals.id],
  }),
  file: one(patientFiles, { fields: [consents.fileId], references: [patientFiles.id] }),
  author: one(users, { fields: [consents.createdBy], references: [users.id] }),
}));

export const calendarAccountsRelations = relations(calendarAccounts, ({ one, many }) => ({
  clinic: one(clinics, { fields: [calendarAccounts.clinicId], references: [clinics.id] }),
  professional: one(professionals, {
    fields: [calendarAccounts.professionalId],
    references: [professionals.id],
  }),
  events: many(calendarEvents),
}));

export const calendarEventsRelations = relations(calendarEvents, ({ one }) => ({
  account: one(calendarAccounts, {
    fields: [calendarEvents.accountId],
    references: [calendarAccounts.id],
  }),
  appointment: one(appointments, {
    fields: [calendarEvents.appointmentId],
    references: [appointments.id],
  }),
}));

export const reminderTemplatesRelations = relations(reminderTemplates, ({ one, many }) => ({
  clinic: one(clinics, { fields: [reminderTemplates.clinicId], references: [clinics.id] }),
  reminders: many(reminders),
}));

export const remindersRelations = relations(reminders, ({ one }) => ({
  appointment: one(appointments, {
    fields: [reminders.appointmentId],
    references: [appointments.id],
  }),
  patient: one(patients, { fields: [reminders.patientId], references: [patients.id] }),
  template: one(reminderTemplates, {
    fields: [reminders.templateId],
    references: [reminderTemplates.id],
  }),
}));
