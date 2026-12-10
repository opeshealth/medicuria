/**
 * Phone features whose Medicuria server path is not wired yet (the handler ends in notYet()). Their buttons stay hidden until a later
 * batch connects the real call and turns the flag on. Never turn one on while its handler still throws NotInMedicuria.
 */
export const FEATURE_READY = {
  /** g6 collectSample: specimen collection with identity check and label read-back. */
  labCollect: false,
  /** g6 enterResult: per-analyte result entry. */
  labResultEntry: false,
  /** g6 dispense: dispensing with preparation checks and recipient verification. */
  pharmacyDispense: false,
  /** g7 waiveInvoice / deferInvoice / insurance claim from the cashier desk. */
  cashierWaive: false,
  cashierDefer: false,
  cashierInsurance: false,
  /** g8 adminApi formulary editing (pharmacy-stock Add/Edit medicine). */
  formularyEdit: false,
  /** g8 adminApi ward/bed set-up and bed status changes (wards.tsx). */
  wardSetup: false,
  bedHousekeeping: false,
  /** g9 setDuty: switching yourself on/off duty (Medicuria records attendance at the gate instead). */
  dutyToggle: false,
  /** nurse-rooms overview card. */
  roomOverview: false,
} as const;

export type Feature = keyof typeof FEATURE_READY;
export const featureReady = (f: Feature): boolean => FEATURE_READY[f];
