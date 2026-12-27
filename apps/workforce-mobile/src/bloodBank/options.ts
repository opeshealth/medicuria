/**
 * What this hospital's blood bank offers (M15 settings, the same answer the web forms use): the products of a request, its largest number of units,
 * how many days a blood sample may be used, and the screening tests every unit needs. A server that does not answer gives the starting values.
 */
import { mx } from '../medicuria/gateway';

export type Named = { code: string; en: string; fr: string };
export type BloodOffer = { products: Named[]; maxUnits: number; sampleValidityDays: number; /** After those days: warn and go on with a reason, or refuse. */ sampleAfterValidity: 'WARN' | 'REFUSE' };
export const START: BloodOffer = {
  products: [{ code: 'PACKED_RED_CELLS', en: 'Red cells', fr: 'Globules rouges' }, { code: 'WHOLE_BLOOD', en: 'Whole blood', fr: 'Sang total' }, { code: 'PLATELETS', en: 'Platelets', fr: 'Plaquettes' }, { code: 'PLASMA', en: 'Plasma', fr: 'Plasma' }],
  maxUnits: 20, sampleValidityDays: 3, sampleAfterValidity: 'WARN',
};
export const START_TESTS: Named[] = [{ code: 'HIV', en: 'HIV', fr: 'VIH' }, { code: 'HBSAG', en: 'Hepatitis B', fr: 'Hépatite B' }, { code: 'HCV', en: 'Hepatitis C', fr: 'Hépatite C' }, { code: 'SYPHILIS', en: 'Syphilis', fr: 'Syphilis' }];

const named = (v: unknown): Named[] => (Array.isArray(v) ? v : []).filter((x): x is Named => !!x && typeof x.code === 'string' && !!x.code).map((x) => ({ code: x.code, en: x.en || x.code, fr: x.fr || x.en || x.code }));
const whole = (v: unknown, other: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 1 ? v : other);

/** The last answer, for the checks that run while a form is open. */
let last = START;
export const offerNow = (): BloodOffer => last;
export async function readOffer(): Promise<BloodOffer> {
  const a = await mx.get<Partial<BloodOffer>>('operations', 'operations/M15/requests/options').catch(() => null), products = named(a?.products);
  last = { products: products.length ? products : START.products, maxUnits: whole(a?.maxUnits, START.maxUnits), sampleValidityDays: whole(a?.sampleValidityDays, START.sampleValidityDays), sampleAfterValidity: a?.sampleAfterValidity === 'REFUSE' ? 'REFUSE' : 'WARN' };
  return last;
}
/** Is this end later than the hospital's days for a sample? The last day counts to its end, as in the service. */
export const pastValidity = (until: string | null, days = last.sampleValidityDays): boolean => !!until && Date.parse(until) > Date.now() + (days + 1) * 86_400_000;
/** Setting blood_screening_tests_required: the tests a unit needs before release. */
export async function readRequiredTests(): Promise<Named[]> {
  const a = await mx.get<{ settings?: { key: string; value: unknown }[] }>('operations', 'operations/M15/facility-settings').catch(() => null);
  const list = named(a?.settings?.find((x) => x.key === 'blood_screening_tests_required')?.value);
  return list.length ? list : START_TESTS;
}
