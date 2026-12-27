/** Registering a patient (POST clinical/patients) and what goes with it: phone, other name, address, insurance card. Same rules as the web form. */
import { mx } from '../../../medicuria/gateway';
import type { Ctx, FormWire, Option, Values, WireField } from '../types';
import { hospitalToday, isoDate, join, num, showDate, stepKey } from '../util';
import { noOf, once, patientPath, people, pick, plain, recordNo, receptionChoices, refuse, RIGHT, search } from './common';
import { arriveAndIdentify, pointOptions, ticketNo, type Placed } from './queue';

const DOCS: Record<string, string> = {
  'National ID card': 'NATIONAL_ID', Passport: 'PASSPORT', 'Birth certificate': 'BIRTH_CERTIFICATE', 'Driving licence': 'DRIVING_LICENCE', 'Residence permit': 'RESIDENCE_PERMIT', 'No document presented': 'NONE',
};
const hasNumber = (v: string | undefined) => !!v && v !== 'No document presented';
export const SEX: WireField = { l: 'Sex|Sexe', ty: 'select', req: true, o: ['Female|Féminin', 'Male|Masculin'] };
/** The types whose issuer the hospital asks for, as its own list last said. */
let askIssuer: ReadonlySet<string> = new Set();
const BUILT_IN = ['National ID card|Carte nationale d’identité', 'Passport|Passeport', 'Birth certificate|Acte de naissance', 'Driving licence|Permis de conduire', 'Residence permit|Titre de séjour', 'No document presented|Aucun document présenté'];
type Code = { codeKind: string; code: string; labelEn: string; labelFr: string; issuerRequired?: boolean; status: string };
/** The documents this hospital accepts (its patient document codes); the built-in list when they cannot be read or none is set. */
async function documentTypes(ctx: Ctx): Promise<Option[]> {
  const builtIn = BUILT_IN.map((x) => { const [en, fr] = x.split('|'); return { value: en, label: pick(ctx, en, fr) }; });
  let codes: Code[] = [];
  try { codes = ((await mx.get<{ items?: Code[] }>('clinical', 'clinical/patients/attribute-codes')).items ?? []).filter((c) => c.codeKind === 'IDENTIFIER_SYSTEM' && c.status === 'ACTIVE'); } catch { /* not read: the built-in list */ }
  if (!codes.length) { askIssuer = new Set(); return builtIn; }
  // A type the app knows keeps its word as value, so a form paused before the list was read still fits.
  const word = (code: string) => Object.keys(DOCS).find((k) => DOCS[k] === code) ?? code;
  askIssuer = new Set(codes.filter((c) => c.issuerRequired).map((c) => word(c.code)));
  return [...codes.map((c) => ({ value: word(c.code), label: pick(ctx, c.labelEn, c.labelFr) || c.code })), builtIn[builtIn.length - 1]];
}
const DOC: WireField = { l: 'Identity document|Pièce d’identité', ty: 'select', req: true, options: documentTypes };
const issuerFor = (at: number): WireField => ({ l: 'Issued by|Délivrée par', ty: 'text', req: true, when: (v) => askIssuer.has(v[at] ?? '') });
const SAME_NAME: WireField = { l: 'I checked: this is not someone who already has a record under this name|J’ai vérifié : ce n’est pas une personne qui a déjà un dossier à ce nom', ty: 'checkbox' };

export type NewPatient = {
  family: string; given: string; dob?: string; age?: string; sex: string; language?: string; document: string; documentNumber?: string; documentIssuer?: string; checkedNames: boolean;
  phone?: string; alias?: string; town?: string; kinPhone?: string; insurer?: string; member?: string;
};
const refuseBirth = (p: Pick<NewPatient, 'dob' | 'age'>) => {
  const dob = isoDate(p.dob ?? ''), age = num(p.age ?? '');
  return [
    ...(p.dob && dob && dob > hospitalToday() ? ['The date of birth is in the future.|La date de naissance est dans le futur.'] : []),
    ...(p.dob && p.age ? ['Give the date of birth or the age, not both.|Donnez la date de naissance ou l’âge, pas les deux.'] : []),
    ...(p.age && (age === null || !Number.isInteger(age) || age < 0 || age > 130) ? ['The age is a whole number from 0 to 130.|L’âge est un nombre entier de 0 à 130.'] : []),
  ];
};

/**
 * Creates the record. A record with the same name (and date of birth) stops it until the person has looked: two records for one patient are
 * hard to undo. The registry refuses a record made without that check, so a look-up that fails stops it too. The look-up is kept with the key, so sending again after a lost answer does not find the record it has just made.
 */
export async function createPatient(ctx: Ctx, p: NewPatient, key: string): Promise<{ patientId: string; number: string; notSaved: string[] }> {
  const legalName = `${p.family.trim()} ${p.given.trim()}`.replace(/\s+/g, ' '), dateOfBirth = isoDate(p.dob ?? '') ?? undefined, age = num(p.age ?? '');
  if (!p.checkedNames) {
    const same = await once(`${key}:same:${legalName}:${dateOfBirth ?? ''}`, async () => {
      const ids = await search({ legalName, ...(dateOfBirth ? { dateOfBirth } : {}) });
      const names = await people(ids.slice(0, 5));
      return ids.slice(0, 5).map((id) => join(noOf(names, id), showDate(names.get(id)?.dateOfBirth, ctx.lang)));
    });
    if (same.length) throw refuse(ctx, `There is already a record under this name: ${same.join('; ')}. Look at it first. If it is someone else, tick the box and send again.`,
      `Un dossier existe déjà à ce nom : ${same.join(' ; ')}. Regardez-le d’abord. S’il s’agit d’une autre personne, cochez la case et renvoyez.`);
  }
  const made = await mx.command<{ patientId: string; patientNumber?: string | null }>('clinical', 'POST', 'clinical/patients', {
    commandId: key, legalName, ...(dateOfBirth ? { dateOfBirth } : {}), ...(!dateOfBirth && age !== null ? { estimatedAgeYears: age } : {}),
    birthInformation: dateOfBirth ? 'KNOWN' : age !== null ? 'ESTIMATED_AGE' : 'UNKNOWN', language: p.language === 'English' ? 'en' : p.language === 'French' ? 'fr' : ctx.lang,
    administrativeSex: p.sex === 'Male' ? 'male' : 'female', identityDocumentType: DOCS[p.document] ?? p.document,
    ...(hasNumber(p.document) ? { identityDocumentNumber: (p.documentNumber ?? '').trim(), ...(p.documentIssuer?.trim() ? { identityDocumentIssuer: p.documentIssuer.trim() } : {}) } : {}), duplicateReviewCleared: true, // reached only when the look-up above found nobody, or the person has looked and ticked the box
  }, key).catch(plain(ctx));
  // The record exists from here on: a detail that is not confirmed is named in the answer, never a reason to register the person twice.
  const t = (s?: string) => (s ?? '').trim();
  const extras: [string, Record<string, string>, boolean][] = [
    [pick(ctx, 'telephone', 'téléphone'), { kind: 'CONTACT', code: 'PHONE', value: t(p.phone) }, !!t(p.phone)],
    [pick(ctx, 'other name', 'autre nom'), { kind: 'ALIAS', value: t(p.alias) }, !!t(p.alias)],
    [pick(ctx, 'town or quarter', 'ville ou quartier'), { kind: 'ADDRESS', locality: t(p.town) }, !!t(p.town)],
    [pick(ctx, 'next of kin phone', 'téléphone du proche'), { kind: 'CONTACT', code: 'NEXT_OF_KIN_PHONE', value: t(p.kinPhone) }, !!t(p.kinPhone)],
    [pick(ctx, 'insurance card', 'carte d’assurance'), { kind: 'IDENTIFIER', code: 'INSURANCE_CARD', ...(t(p.insurer) ? { issuer: t(p.insurer) } : {}), value: t(p.member) }, !!t(p.member)],
  ];
  const notSaved: string[] = [];
  for (const [i, [label, body, given]] of extras.entries()) {
    if (!given) continue;
    const command = stepKey(key, i + 1);
    try { await mx.command('clinical', 'POST', patientPath(made.patientId, '/attributes'), { commandId: command, ...body }, command); } catch { notSaved.push(label); }
  }
  return { patientId: made.patientId, number: recordNo(made.patientId, made.patientNumber), notSaved };
}
export const notSavedWords = (x: string[]) => (x.length ? { en: ` Not confirmed: ${x.join(', ')}. Check it in the patient’s record.`, fr: ` Non confirmé : ${x.join(', ')}. Vérifiez dans le dossier du patient.` } : { en: '', fr: '' });

const fields: WireField[] = [
  { l: 'Family name|Nom', ty: 'text', req: true },
  { l: 'First name|Prénom', ty: 'text', req: true },
  { l: 'Date of birth|Date de naissance', ty: 'date' },
  { l: 'Age in years, if the date is not known|Âge en années, si la date est inconnue', ty: 'number', when: (v) => !v[2] },
  SEX,
  { l: 'Telephone|Téléphone', ty: 'tel' },
  DOC,
  { l: 'Document number|Numéro de la pièce', ty: 'text', req: true, when: (v) => hasNumber(v[6]) },
  { l: 'Also known as|Aussi connu sous', ty: 'text' },
  { l: 'Preferred language|Langue préférée', ty: 'select', o: ['French|Français', 'English|Anglais'] },
  { l: 'Town or quarter|Ville ou quartier', ty: 'text' },
  { l: 'Next of kin phone|Téléphone du proche', ty: 'tel' },
  { l: 'Insurer|Assureur', ty: 'text' },
  { l: 'Insurance member number|Numéro d’adhérent', ty: 'text' },
  { l: 'Visit type|Type de visite', ty: 'select', req: true, o: ['Consultation|Consultation', 'Emergency|Urgence', 'No visit today|Pas de visite aujourd’hui'] },
  { l: 'Service|Service', ty: 'select', req: true, options: pointOptions, when: (v) => v[14] === 'Consultation' || v[14] === 'Emergency' },
  { l: 'What is wrong|Motif', ty: 'textarea', req: true, when: (v) => v[14] === 'Emergency', hint: 'The person is seen first, and pays later where the hospital allows it.|La personne est vue d’abord, et paie plus tard si l’hôpital le permet.' },
  SAME_NAME,
  issuerFor(6),
];
const from = (v: Values): NewPatient => ({
  family: v[0], given: v[1], dob: v[2], age: v[2] ? '' : v[3], sex: v[4], phone: v[5], document: v[6], documentNumber: v[7], alias: v[8], language: v[9], town: v[10], kinPhone: v[11], insurer: v[12], member: v[13], checkedNames: v[17] === 'yes', documentIssuer: v[18],
});
/** The drawn "Register" form: the record, then today's ticket when there is a visit. */
export const registerForm: FormWire = {
  needs: RIGHT.register,
  fields,
  // The hospital's own choices stand ready: the first language, and "No document presented" where the document is optional.
  async initial() {
    const { language, documentOptional } = await receptionChoices();
    return { ...(language ? { 9: language } : {}), ...(documentOptional ? { 6: 'No document presented' } : {}) };
  },
  note: 'The name of a relative, the photo, the Health ID and the agreements are added on the hospital computer.|Le nom d’un proche, la photo, l’identifiant santé et les accords s’ajoutent sur l’ordinateur de l’hôpital.',
  check: (v) => [...refuseBirth(from(v)), ...(v[12] && !v[13] ? ['Give the member number with the insurer.|Donnez le numéro d’adhérent avec l’assureur.'] : [])],
  async submit({ values: v, key, ctx }) {
    const p = from(v), { patientId, number: no, notSaved } = await createPatient(ctx, p, key), left = notSavedWords(notSaved);
    if (v[14] === 'No visit today') return { kind: 'sent', message: `Registered. Record number ${no}.${left.en}|Enregistré. Numéro de dossier ${no}.${left.fr}` };
    // The record is made: if the ticket is refused, say so and let reception add the person from Arrivals.
    let placed: Placed;
    try {
      placed = await arriveAndIdentify(ctx, { patientId, pointId: v[15], name: `${p.family.trim()} ${p.given.trim()}`, phone: p.phone, emergency: v[14] === 'Emergency' ? v[16] : null }, stepKey(key, 6), stepKey(key, 7));
    } catch {
      return { kind: 'sent', message: `Registered. Record number ${no}. The ticket is not confirmed: look in Arrivals, and add the person if they are not there.${left.en}|Enregistré. Numéro de dossier ${no}. Le ticket n’est pas confirmé : regardez dans Arrivées et ajoutez la personne si elle n’y est pas.${left.fr}` };
    }
    return { kind: 'sent', message: `Registered. Record number ${no}. Ticket ${ticketNo(placed.queueNumber)}. ${placed.en}${left.en}|Enregistré. Numéro de dossier ${no}. Ticket ${ticketNo(placed.queueNumber)}. ${placed.fr}${left.fr}` };
  },
};

/** For someone already waiting at the desk: only what the record needs; the ticket they hold is kept. */
export const newRecordFields: WireField[] = [
  { l: 'Family name|Nom', ty: 'text', req: true },
  { l: 'First name|Prénom', ty: 'text', req: true },
  SEX,
  { l: 'Date of birth|Date de naissance', ty: 'date' },
  { l: 'Age in years, if the date is not known|Âge en années, si la date est inconnue', ty: 'number', when: (v) => !v[3] },
  { l: 'Telephone|Téléphone', ty: 'tel' },
  DOC,
  { l: 'Document number|Numéro de la pièce', ty: 'text', req: true, when: (v) => hasNumber(v[6]) },
  { l: 'Emergency: what is wrong|Urgence : motif', ty: 'textarea', hint: 'Only for an emergency: the person is seen first, and pays later where the hospital allows it.|Seulement en urgence : la personne est vue d’abord, et paie plus tard si l’hôpital le permet.' },
  SAME_NAME,
  issuerFor(6),
];
export const newRecordFrom = (v: Values): NewPatient => ({ family: v[0], given: v[1], sex: v[2], dob: v[3], age: v[3] ? '' : v[4], phone: v[5], document: v[6], documentNumber: v[7], checkedNames: v[9] === 'yes', documentIssuer: v[10] });
export const birthProblems = refuseBirth;
