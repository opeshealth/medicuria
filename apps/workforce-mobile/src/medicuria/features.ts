/**
 * Phone features whose Medicuria server path is not wired yet (the handler ends in notYet()). Their buttons stay hidden until a later
 * batch connects the real call and turns the flag on. Never turn one on while its handler still throws NotInMedicuria.
 */
export const FEATURE_READY = {
  /** g6 collectSample: specimen collection with identity check and label read-back. */
  labCollect: false,
  /** g6 enterResult: per-analyte result entry. */
  labResultEntry: false,
  /** src/lab: accept order, bedside collection (identity check + label read-back), receipt by a second person, rejection with recollection (LabHttpHandler). */
  labBenchSpecimens: true,
  /** src/lab: result entry per analyte of the order's panel, and supersede of an unverified result. */
  labBenchResults: true,
  /** src/lab: open critical results and the lab's contact attempts (acknowledgement stays the clinician's). */
  labCritical: true,
  /** pharmacy/DispenseFlow: reserve, release request, preparation, release decision, handover with recipient check; was g6 dispense: preparation checks and recipient verification. */
  pharmacyDispense: true,
  /** pharmacy/api batch quarantine, recall and quarantine release (each button also needs its grant). */
  pharmacyBatchHold: true,
  /** g6 lowStock from the operations-core stores reorder report (m22:read). */
  pharmacyLowStock: true,
  /** g7 waiveInvoice / deferInvoice / insurance claim from the cashier desk. */
  cashierWaive: false,
  cashierDefer: false,
  cashierInsurance: false,
  /** cashier desk (src/cashier): own drawer open/hand-over, receipt view/print, discount request, bill lookup, cover split, daily report. */
  cashierShift: true,
  cashierReceipt: true,
  cashierDiscount: true,
  cashierLookup: true,
  cashierCoverage: true,
  cashierDailyReport: true,
  /** g8 adminApi formulary editing (pharmacy-stock Add/Edit medicine). */
  formularyEdit: false,
  /** g8 adminApi ward/bed set-up and bed status changes (wards.tsx). */
  wardSetup: false,
  bedHousekeeping: false,
  /** g9 setDuty: switching yourself on/off duty (Medicuria records attendance at the gate instead). */
  dutyToggle: false,
  /** nurse-rooms overview card. */
  roomOverview: false,
  /** g8 getNote / saveNote: consultation note draft on the encounter (clinical-core longitudinal commands). */
  consultNote: true,
  /** g8 searchIcd + diagnosis recording (content terminology concepts, clinical-core encounter diagnoses). */
  consultDiagnosis: true,
  /** g8 getWards + complete: admit request or discharge, then the queue entry is completed. */
  consultDisposition: true,
  /** g8 getChart: read-only visit history with diagnoses. */
  patientChart: true,
  /** g8 reviewIntake: correcting the patient's intake answers. No Medicuria server path; no screen offers it while false. */
  intakeReview: false,
  /** g5 triage nurse: arrivals list, walk-in arrival + identify, patient search, emergency intake, assessment (first look, begin, observations, sign), handover request. */
  triageArrivals: true,
  walkInArrival: true,
  emergencyIntake: true,
  triageAssessment: true,
  triageHandover: true,
  /** ward/api observation entry (M06 encounter observation commands; NEWS2 shown as a client preview). */
  wardObservations: true,
  /** ward/api MAR actions: bedside check, witness, administration, not-given outcomes (M09). */
  wardMar: true,
  /** ward/api per-patient SBAR handover to a named receiving nurse (M10). */
  wardHandoverSubmit: true,
  /** src/imaging: imaging board (worklists), booking, acquisition, PACS viewer launch, report draft/edit/submit, verify/return, screening review (ImagingHttpHandler). */
  imagingBoard: true,
} as const;

export type Feature = keyof typeof FEATURE_READY;
export const featureReady = (f: Feature): boolean => FEATURE_READY[f];
