export type TodaySummaryDto = {
  total: number;
  confirmados: number;
  completados: number;
  ausentes: number;
  cancelados: number;
  enSala: number;
};

export type MonthMetricsDto = {
  production: number;
  practicesDone: number;
  newPatients: number;
  appointments: number;
  completed: number;
  noShowRate: number;
};

export type ProductionByProfessionalDto = {
  id: string;
  name: string;
  color: string;
  practices: number;
  amount: number;
};

export type TopPracticeDto = {
  name: string;
  category: string;
  total: number;
  amount: number;
};

export type MonthlyActivityDto = {
  period: string;
  completed: number;
  missed: number;
  newPatients: number;
};

export type RecurrenceDto = {
  unicos: number;
  recurrentes: number;
  fieles: number;
};

export type TodayAgendaItemDto = {
  id: string;
  startsAt: string;
  status: string;
  patientName: string;
  patientId: string;
  practice: string;
  professional: string;
  color: string;
  chair: string | null;
};
