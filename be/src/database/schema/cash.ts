import {
  date,
  index,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { clinics } from "./tenant";
import { locations } from "./org";
import { users } from "./auth";

/**
 * Cierre de caja de un dia y una sede. Guarda lo que el sistema esperaba en
 * efectivo, lo que la persona conto de verdad y la diferencia, para que quede
 * asentado quien cerro y con cuanto.
 *
 * El cierre es siempre por sede: "la caja del consultorio" no existe cuando hay
 * dos mostradores.
 */
export const cashClosures = pgTable(
  "cash_closures",
  {
    id: uuid().primaryKey().defaultRandom(),
    clinicId: uuid()
      .notNull()
      .references(() => clinics.id, { onDelete: "cascade" }),
    locationId: uuid()
      .notNull()
      .references(() => locations.id, { onDelete: "cascade" }),
    closedOn: date().notNull(),
    /** Efectivo que deberia haber segun los cobros cargados. */
    expectedCash: numeric({ precision: 12, scale: 2 }).notNull(),
    /** Lo que se conto al cerrar. */
    countedCash: numeric({ precision: 12, scale: 2 }).notNull(),
    /** Contado menos esperado: positivo sobra, negativo falta. */
    difference: numeric({ precision: 12, scale: 2 }).notNull(),
    /** Total del dia por medio de pago, congelado al momento del cierre. */
    totals: jsonb().$type<Record<string, number>>(),
    notes: text(),
    closedBy: uuid().references(() => users.id, { onDelete: "set null" }),
    closedAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("cash_closures_unique").on(t.clinicId, t.locationId, t.closedOn),
    index("cash_closures_clinic_date_idx").on(t.clinicId, t.closedOn),
  ],
);

export type CashClosure = typeof cashClosures.$inferSelect;
