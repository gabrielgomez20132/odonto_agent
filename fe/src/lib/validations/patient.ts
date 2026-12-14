/**
 * El contrato de la API es la fuente de verdad de la validacion: el mismo
 * schema Zod valida el formulario en el navegador y el body en be/.
 */
export {
  docTypes,
  genders,
  patientSchema,
  medicalRecordSchema,
  clinicalNoteSchema,
  patientFiltersSchema,
  patientSearchSchema,
  type DocType,
  type Gender,
  type PatientInput,
  type PatientValues,
  type MedicalRecordValues,
  type ClinicalNoteValues,
  type PatientFilters,
} from "@odonto/be/contract";
