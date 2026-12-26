/**
 * Nutrition (M26) calls, matched to services/nutrition-core Api.java (/api/v1/nutrition) and the web screens in apps/web/components/nutrition.
 * Every command carries an Idempotency-Key (UUID, required by the server) and the row's expectedVersion. Keys are camelCase (Db row mapper).
 */
import { mx, seg } from '../medicuria/gateway';

export type Page<T> = { items: T[]; page: number; size: number; total: number };

/** GET nutrition/worklist row (WorklistService.list). */
export type WorkRow = {
  patientRef: string; patientLabel: string | null; wardCode: string | null; bedCode: string | null;
  orderId: string | null; orderStatus: string | null; dietCategory: string | null; texture: string | null;
  restrictions: string[] | null; excludedAllergens: string[] | null; mealTiming: string[] | null; specialInstructions: string | null;
  orderVersion: number | null; allergenCodes: string[] | null; allergyWords?: string[] | null; allergyWordsVersion?: number | null; noKnownAllergies: boolean | null;
  fastingReason: string | null; fastingUntil: string | null;
  mealId: string | null; mealStatus: string | null; mealType: string | null; mealDate: string | null; holdReason: string | null;
  hasException: boolean | null; exceptions: string[];
};

/** GET nutrition/orders/{id} (OrderService.get). */
export type Order = {
  id: string; patientRef: string; clinicalOrderRef: string; status: string; dietCategory: string; texture: string;
  restrictions: string[]; excludedAllergens: string[]; mealTiming: string[]; specialInstructions: string | null;
  effectiveFrom: string; effectiveTo: string | null; version: number; prescriberId?: string | null;
};

/** GET nutrition/worklist/{patient} (WorklistService.detail). */
export type PatientDetail = {
  orders: Order[];
  allergies: { allergenCodes: string[] | null; noKnownAllergies: boolean | null; sourceVersion: number; verifiedAt: string }[];
  /** Allergies without a code, in the words of the record. */
  allergiesInWords?: { allergyWords: string[]; sourceVersion: number; verifiedAt: string }[];
  fasting: { instructionRef: string; status: string; reasonCode: string | null; startsAt: string | null; endsAt: string | null }[];
  meals: { id: string; mealDate: string; mealType: string; status: string; holdReason: string | null; dietCategory: string | null; texture: string | null }[];
};

/** GET nutrition/trays row (DeliveryService.listTrays). */
export type Tray = {
  id: string; trayCode: string; status: string; version: number; patientRef: string; patientLabel: string | null;
  wardCode: string | null; bedCode: string | null; mealType: string | null; dietCategory: string | null; texture: string | null; mealStatus: string | null;
};

export const DIETS = ['REGULAR', 'DIABETIC', 'RENAL', 'CARDIAC', 'LOW_SODIUM', 'HIGH_PROTEIN', 'CLEAR_LIQUID', 'FULL_LIQUID', 'PUREED', 'NIL_BY_MOUTH'] as const;
export const TEXTURES = ['NORMAL', 'SOFT_BITE_SIZED', 'MINCED_MOIST', 'PUREED', 'LIQUIDISED', 'NONE'] as const;
export const MEALS = ['BREAKFAST', 'LUNCH', 'DINNER', 'SNACK'] as const;
export const IDENTITY_METHODS = ['WRISTBAND_SCAN', 'DUAL_VERBAL'] as const;

export const getWorklist = (ward?: string) => mx.get<Page<WorkRow>>('nutrition', 'nutrition/worklist', { ward, size: 100 });
export const getPatientDetail = (patient: string) => mx.get<PatientDetail>('nutrition', `nutrition/worklist/${seg(patient)}`);
export const getOrder = (id: string) => mx.get<Order>('nutrition', `nutrition/orders/${seg(id)}`);
export const getTrays = (status: string, ward?: string) => mx.get<Page<Tray>>('nutrition', 'nutrition/trays', { status, ward, size: 100 });

/** POST orders/{id}/amend: submits a superseding PRESCRIBED order; an independent person approves it (approve is refused to the same person). */
export const amendOrder = (o: Order, reason: string, change: { diet: string; texture: string; mealTiming: string[]; specialInstructions: string }, effectiveFrom: string, key: string) =>
  mx.command<Order>('nutrition', 'POST', `nutrition/orders/${seg(o.id)}/amend`, {
    expectedVersion: o.version, reason,
    content: {
      patientRef: o.patientRef, clinicalOrderRef: o.clinicalOrderRef, diet: change.diet, texture: change.texture,
      restrictions: o.restrictions ?? [], excludedAllergens: o.excludedAllergens ?? [],
      mealTiming: change.diet === 'NIL_BY_MOUTH' ? [] : change.mealTiming, specialInstructions: change.specialInstructions.trim(),
      effectiveFrom, effectiveTo: o.effectiveTo,
    },
  }, key);

/** POST trays/{id}/deliver: the server compares the scanned identity with the tray's patient and holds the meal on a mismatch. */
export const deliverTray = (t: Tray, scannedPatientRef: string, identityMethod: string, key: string) =>
  mx.command<Tray>('nutrition', 'POST', `nutrition/trays/${seg(t.id)}/deliver`, { expectedVersion: t.version, scannedPatientRef, identityMethod }, key);

/** Food, restriction and fasting codes the hospital's own lists use most, in words. The service sends codes only. */
const CODE_WORDS: Record<string, [string, string]> = {
  PEANUT: ['peanut', 'arachide'], PEANUTS: ['peanuts', 'arachides'], NUTS: ['nuts', 'fruits à coque'], TREE_NUTS: ['tree nuts', 'fruits à coque'], MILK: ['milk', 'lait'], DAIRY: ['dairy', 'produits laitiers'], LACTOSE: ['lactose', 'lactose'],
  EGG: ['egg', 'œuf'], EGGS: ['eggs', 'œufs'], FISH: ['fish', 'poisson'], SHELLFISH: ['shellfish', 'fruits de mer'], SEAFOOD: ['seafood', 'fruits de mer'], CRUSTACEANS: ['crustaceans', 'crustacés'], SOY: ['soy', 'soja'], SOYA: ['soya', 'soja'],
  WHEAT: ['wheat', 'blé'], GLUTEN: ['gluten', 'gluten'], SESAME: ['sesame', 'sésame'], PORK: ['pork', 'porc'], BEEF: ['beef', 'bœuf'], NO_PORK: ['no pork', 'sans porc'], HALAL: ['halal', 'halal'], VEGETARIAN: ['vegetarian', 'végétarien'], VEGAN: ['vegan', 'végétalien'],
  LOW_POTASSIUM: ['low potassium', 'pauvre en potassium'], HIGH_POTASSIUM: ['high potassium', 'riche en potassium'], LOW_PROTEIN: ['low protein', 'pauvre en protéines'], HIGH_PROTEIN: ['high protein', 'riche en protéines'], FLUID_RESTRICTED: ['little fluid', 'boissons limitées'], HIGH_FLUID: ['plenty of fluid', 'boissons abondantes'],
  SURGERY: ['operation', 'opération'], PRE_OP: ['before an operation', 'avant une opération'], LAB_TEST: ['laboratory test', 'analyse de laboratoire'], IMAGING: ['imaging', 'imagerie'],
};
/** A code in the reader's words. One that is not known keeps its own words, without underscores: an allergy is never left out. */
export const codeWords = (code: string, lang: 'en' | 'fr'): string => CODE_WORDS[code]?.[lang === 'fr' ? 1 : 0] ?? code.toLowerCase().replace(/_/g, ' ');

/** ISO time for effectiveFrom, taken at submit (never during render). */
export const nowIso = () => new Date().toISOString();
