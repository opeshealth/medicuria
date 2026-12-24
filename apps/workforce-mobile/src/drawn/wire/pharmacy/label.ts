/**
 * The medicine label and the patient's page of the pharmacy. The directions are the doctor's own (GET clinical medication/orders/{id}, medication:read).
 * A label with a missing, unknown or old direction is dangerous: every part must be there, in words, and belong to the very version, medicine and
 * patient of the medicine in hand. Otherwise there is no label at all, and the person reads what to do instead. Nothing is worked out or guessed here.
 */
import { mx } from '../../../medicuria/gateway';
import { allergyName, allergySummary } from '../../../allergy/api';
import { dangerWord, routeWord } from '../../../pharmacy/words';
import type { Ctx, DocData, DocWire, Lang } from '../types';
import { hospitalToday, join, showDate, showSex } from '../util';
import { people } from '../money/kit';
import { amount, medicines, nameOfMedicine, namer, rawOf, read, readOne, refuse, rowsOf, s, say, seg, type Rec } from './kit';

/** Times and amounts as on the hospital's printed prescription (apps/web/lib/consultation/prescription-paper.mjs). A code that is not here is never printed. */
const TIMES: Record<string, [en: string, fr: string]> = {
  OD: ['once a day', '1 fois par jour'], ONCE_DAILY: ['once a day', '1 fois par jour'], BD: ['twice a day', '2 fois par jour'], BID: ['twice a day', '2 fois par jour'], TWICE_DAILY: ['twice a day', '2 fois par jour'],
  TDS: ['three times a day', '3 fois par jour'], TID: ['three times a day', '3 fois par jour'], THREE_TIMES_DAILY: ['three times a day', '3 fois par jour'],
  QDS: ['four times a day', '4 fois par jour'], QID: ['four times a day', '4 fois par jour'], FOUR_TIMES_DAILY: ['four times a day', '4 fois par jour'],
  EVERY_4_HOURS: ['every 4 hours', 'toutes les 4 heures'], EVERY_6_HOURS: ['every 6 hours', 'toutes les 6 heures'], EVERY_8_HOURS: ['every 8 hours', 'toutes les 8 heures'], EVERY_12_HOURS: ['every 12 hours', 'toutes les 12 heures'],
  AT_NIGHT: ['at night', 'le soir au coucher'], WEEKLY: ['once a week', '1 fois par semaine'], PRN: ['as needed', 'si besoin'], STAT: ['at once, a single dose', 'immédiatement, dose unique'], ONCE: ['a single dose', 'dose unique'],
};
/** A single dose has no number of days. */
const SINGLE = ['STAT', 'ONCE'];
const same = (w: string): [string, string, string, string] => [w, w, w, w];
/** One and many in English, then in French. */
const DOSES: Record<string, [string, string, string, string]> = {
  MG: same('mg'), G: same('g'), ML: same('ml'), MCG: ['microgram', 'micrograms', 'microgramme', 'microgrammes'], UNIT: ['unit', 'units', 'unité', 'unités'], TABLET: ['tablet', 'tablets', 'comprimé', 'comprimés'],
  CAPSULE: ['capsule', 'capsules', 'gélule', 'gélules'], VIAL: ['vial', 'vials', 'flacon', 'flacons'], AMPOULE: ['ampoule', 'ampoules', 'ampoule', 'ampoules'], SACHET: ['sachet', 'sachets', 'sachet', 'sachets'], DROP: ['drop', 'drops', 'goutte', 'gouttes'],
};
const DAYS: Record<string, [string, string, string, string]> = {
  HOUR: ['hour', 'hours', 'heure', 'heures'], H: ['hour', 'hours', 'heure', 'heures'], DAY: ['day', 'days', 'jour', 'jours'], D: ['day', 'days', 'jour', 'jours'],
  WEEK: ['week', 'weeks', 'semaine', 'semaines'], WK: ['week', 'weeks', 'semaine', 'semaines'], MONTH: ['month', 'months', 'mois', 'mois'], MO: ['month', 'months', 'mois', 'mois'],
};
/** Routes the prescriber still has to make precise: not a direction for a patient. */
const UNCLEAR = /^(TO_CONFIRM|PARENTERAL|OPHTHALMIC_OTIC)$/;
const own = <T>(o: Record<string, T>, k: string): T | null => (Object.hasOwn(o, k) ? o[k] : null);
const code = (v: unknown) => s(v).trim().toUpperCase();
/** "500 mg", "7 jours"; empty when the amount or its unit is missing or unknown. */
function measured(q: unknown, units: typeof DOSES, lang: Lang): string {
  const { value, unitCode } = (q ?? {}) as Rec, v = s(value).trim(), w = own(units, code(unitCode)), x = Number(v), fr = lang === 'fr';
  return w && /^\d+(\.\d+)?$/.test(v) && x > 0 ? `${fr ? v.replace('.', ',') : v} ${w[fr ? (x >= 2 ? 3 : 2) : x === 1 ? 0 : 1]}` : '';
}
/** "500 mg, by mouth, three times a day, for 7 days". Null when any part is missing or not known in words. */
export function directions(d: Rec, lang: Lang): string | null {
  const fr = lang === 'fr', every = code((d.frequency as Rec | null)?.code), times = own(TIMES, every), raw = s((d.route as Rec | null)?.code).trim(), way = routeWord(raw, lang);
  const dose = measured(d.dose, DOSES, lang), days = measured(d.duration, DAYS, lang);
  // An amount of days that is written but not understood is never left out in silence, also for a single dose.
  if (!dose || !times || !raw || way === raw || UNCLEAR.test(code(raw).replace(/[\s-]+/g, '_')) || typeof d.asNeeded !== 'boolean' || (!days && (d.duration || !SINGLE.includes(every)))) return null;
  return [dose, way, times[fr ? 1 : 0] + (d.asNeeded && every !== 'PRN' ? (fr ? ' si besoin' : ' as needed') : ''), days && `${fr ? 'pendant' : 'for'} ${days}`].filter(Boolean).join(', ');
}
const low = (v: unknown) => s(v).toLowerCase();
/** The doctor's own order, only while it is signed, for this patient and in this version. Null: it is another one now. */
export async function signedOrder(orderRef: unknown, patientRef: unknown, version: unknown): Promise<Rec | null> {
  const d = await mx.get<Rec>('clinical', `medication/orders/${seg(low(orderRef))}`);
  return d.status === 'AUTHORIZED' && !!low(patientRef) && low(d.orderId) === low(orderRef) && low(d.patientId) === low(patientRef) && Number(version) > 0 && Number(d.version) === Number(version) ? d : null;
}

const GIVEN = ['HANDED_OVER', 'RECONCILED'], IN_HAND = ['RESERVED', 'RELEASE_REQUESTED', 'PREPARED', 'AUTHORIZED', ...GIVEN];
const COMPUTER = ['Ask the doctor, or print the label on the pharmacy computer.', 'Demandez au médecin, ou imprimez l’étiquette sur l’ordinateur de la pharmacie.'];

export const MEDICINE_LABEL: DocWire = {
  kind: 'doc',
  load: async (ctx, row): Promise<DocData> => {
    const r = rawOf(row), id = s(r.latestDispenseId ?? r.dispenseId);
    if (!id) return refuse(ctx, 'Prepare the medicine first: the label carries its batch.', 'Préparez d’abord le médicament : l’étiquette porte son lot.');
    const x = await readOne(`dispenses/${seg(id)}`), given = GIVEN.includes(s(x.status));
    if (rowsOf(x.givenInError).length) return refuse(ctx, 'This medicine was given in error. No label is made.', 'Ce médicament a été remis par erreur. Aucune étiquette n’est faite.');
    if (x.stopRequested !== false || r.stopRequested === true) return refuse(ctx, 'The doctor asked to stop this medicine. No label is made.', 'Le médecin a demandé l’arrêt de ce médicament. Aucune étiquette n’est faite.');
    if (rowsOf(x.holds).some((h) => h.status === 'ACTIVE')) return refuse(ctx, 'This prescription is on hold. No label is made.', 'Cette ordonnance est en attente. Aucune étiquette n’est faite.');
    if (!IN_HAND.includes(s(x.status))) return refuse(ctx, 'This medicine is not prepared, or it was refused at the check. Prepare it again first.', 'Ce médicament n’est pas préparé, ou il a été refusé au contrôle. Préparez-le de nouveau d’abord.');
    if (x.substitutionId) return refuse(ctx, 'Another medicine replaces the one prescribed: the doctor’s directions may not fit it. Make the label on the pharmacy computer.', 'Un autre médicament remplace celui prescrit : la posologie du médecin peut ne pas lui convenir. Faites l’étiquette sur l’ordinateur de la pharmacie.');
    const [d, book, who, stock] = await Promise.all([signedOrder(x.orderRef, x.patientRef, x.orderVersion), medicines(), people([x.patientRef]), given ? [] : read('stock')]);
    if (!d) return refuse(ctx, `The prescription changed or is no longer in force. ${COMPUTER[0]}`, `L’ordonnance a changé ou n’est plus en vigueur. ${COMPUTER[1]}`);
    const m = book.by.get(s(x.productCode).toUpperCase()), prescribed = book.by.get(s(d.formularyEntryId).toUpperCase());
    if (!m || m.id !== prescribed?.id) return refuse(ctx, 'The medicine prepared cannot be matched with the one prescribed. Make the label on the pharmacy computer.', 'Le médicament préparé ne peut pas être rapproché de celui prescrit. Faites l’étiquette sur l’ordinateur de la pharmacie.');
    const here = directions(d, ctx.lang), other: Lang = ctx.lang === 'fr' ? 'en' : 'fr', there = directions(d, other);
    if (!here || !there) return refuse(ctx, `The prescription does not say everything the label needs: how much, by which way, how often and for how long. ${COMPUTER[0]}`, `L’ordonnance ne dit pas tout ce qu’il faut pour l’étiquette : combien, par quelle voie, combien de fois et pendant combien de temps. ${COMPUTER[1]}`);
    const p = who.get(low(x.patientRef)), day = s(x.expiryDate).slice(0, 10), batch = s(x.batchNo).trim();
    if (!p?.name) return refuse(ctx, 'The patient’s name could not be read. Try again.', 'Le nom du patient n’a pas pu être lu. Réessayez.');
    if (!batch || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return refuse(ctx, 'The batch or its expiry is not recorded. Make the label on the pharmacy computer.', 'Le lot ou sa péremption n’est pas enregistré. Faites l’étiquette sur l’ordinateur de la pharmacie.');
    if (!given && (day <= hospitalToday() || stock.some((b) => low(b.batchId) === low(x.batchId) && b.status !== 'ACTIVE'))) return refuse(ctx, 'This batch has expired or is set aside. Prepare another one.', 'Ce lot est périmé ou isolé. Préparez-en un autre.');
    return {
      facts: [['Medicine|Médicament', nameOfMedicine(m, ctx)], ['Patient|Patient', join(p.name, p.no)], ['Take|Prendre', here], ['Quantity|Quantité', amount(x.quantity, x.unit, ctx)], ['Lot and expiry|Lot et péremption', `${batch} · ${showDate(day, ctx.lang)}`], ['Prescription|Ordonnance', s(x.prescriptionNumber)]],
      // The patient may read the other language.
      text: [`${other === 'fr' ? 'Prendre :' : 'Take:'} ${there}`, ...(given ? [] : [say(ctx, 'NOT YET HANDED OVER', 'PAS ENCORE REMIS')])],
    };
  },
};

/** The directions for the preview of a prescription; empty when they cannot be read or are not complete: the signed prescription then says them. */
export const directionsOf = async (r: Rec, ctx: Ctx): Promise<string> => {
  try { const d = await signedOrder(r.orderRef, r.patientRef, r.orderVersion); return (d && directions(d, ctx.lang)) || ''; } catch { return ''; }
};

const NOBODY = /^NO_KNOWN/;
/** What the pharmacy may read about one patient: who they are, their allergies and the prescriptions this pharmacy received. */
export const PATIENT_PROFILE: DocWire = {
  kind: 'doc',
  load: async (ctx, row): Promise<DocData> => {
    const id = low(rawOf(row).patientRef);
    if (!id) return refuse(ctx, 'No patient is linked to this line.', 'Aucun patient n’est lié à cette ligne.');
    const [who, a, queue, med] = await Promise.all([people([id]), allergySummary(id).catch(() => null), read('queue'), namer(ctx)]), p = who.get(id);
    const list = !a ? say(ctx, 'Could not be read. Ask the patient and the doctor before giving anything.', 'Lecture impossible. Demandez au patient et au médecin avant de remettre quoi que ce soit.')
      : a.entries.length ? a.entries.map((e) => `${allergyName(e)}${e.criticality ? ` (${dangerWord(e.criticality, ctx.lang)})` : ''}`).join('; ')
        : NOBODY.test(s(a.assessmentState)) ? say(ctx, 'No known allergy', 'Aucune allergie connue') : say(ctx, 'Not asked yet: ask the patient', 'Pas encore demandé : demandez au patient');
    return {
      facts: [['Patient|Patient', p?.name || row?.title], ['Patient number|Numéro du patient', p?.no], ['Date of birth|Date de naissance', showDate(p?.born, ctx.lang)], ['Sex|Sexe', p?.sex ? showSex(p.sex, ctx.lang) : 'Not recorded|Non renseigné'], ['Allergies|Allergies', list]],
      head: ['Medicine|Médicament', 'Quantity|Quantité', 'Received|Reçue le', 'Given|Remis'],
      lines: queue.filter((o) => low(o.patientRef) === id).map((o) => [med(o.productCode), amount(o.quantity, o.unit, ctx), showDate(s(o.receivedAt), ctx.lang), Number(o.suppliedQuantity) > 0 ? amount(o.suppliedQuantity, o.unit, ctx) : say(ctx, 'No', 'Non')]),
      text: [say(ctx, 'Only the prescriptions on the pharmacy’s list are shown. Ask the patient about other medicines.', 'Seules les ordonnances de la liste de la pharmacie sont montrées. Demandez au patient ses autres médicaments.')],
    };
  },
};
