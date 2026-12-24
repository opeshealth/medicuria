/**
 * The papers of the doctor, theatre and maternity pages. Each one prints only what the hospital's services hold; what nobody has recorded is said
 * to be missing, or left as a line to fill in by hand. A paper never opens with a gap that could be read as "nothing found".
 */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { getEvents, type Unit } from '../../../transfusion/api';
import { en as BLOOD_EN, fr as BLOOD_FR } from '../../../transfusion/i18n';
import { getStaffDirectory } from '../../../ward/api';
import type { Bi } from '../../spec';
import { recordNo } from '../shared/common';
import { rememberRow } from '../rows';
import { consentForm } from '../ward/papers';
import type { Ctx, DocData, DocWire, FormWire, WireRow } from '../types';
import { hospitalToday, join, showDate, showDateTime } from '../util';
import { doc, findPatients, int, PATIENT, people, productName, quiet, rawOf, refuse, rows, say, sent, str, words, type Raw } from './common';

type Facts = NonNullable<DocData['facts']>;
const clinical = (path: string, query?: Record<string, string | number>) => mx.get<Raw>('clinical', path, query);
const list = (r: Raw) => rows(r.items);
/** Only "there is none" may be left out: a part that could not be read would look like nothing written. */
const ifAny = (p: Promise<Raw>) => p.catch((e: unknown) => { if (e instanceof ApiError && e.status === 404) return {} as Raw; throw e; });
const BLANK = '……………………………………';

/** Who the paper is about: name, record number, age and sex. */
async function about(ctx: Ctx, patientId: unknown, label: Bi = 'Patient|Patient'): Promise<Facts> {
  const id = str(patientId).toLowerCase(), p = (await people([id], ctx))(id);
  return [[label, p.name], ['Record number|N° de dossier', recordNo(id)], ['Age and sex|Âge et sexe', p.line]];
}
/** Names of colleagues; empty when the staff list may not be read. */
async function staffNames() {
  const all = await quiet(getStaffDirectory(), []);
  return (id: unknown) => all.find((x) => x.userRef?.toLowerCase() === str(id).toLowerCase())?.displayName ?? '';
}
const part = (ctx: Ctx, l: Bi, v: unknown): string[] => (str(v).trim() ? [`${say(l, ctx)}: ${str(v).trim()}`] : []);

/** A paper about one record that is chosen first: the form keeps the choice and opens the record's paper. */
export function choosePaper(screen: string, button: string, o: Pick<FormWire, 'fields' | 'title' | 'note'> & { row(picked: string, ctx: Ctx): Promise<WireRow> }): FormWire {
  return {
    fields: o.fields, title: o.title, note: o.note, submitLabel: 'Prepare the paper|Préparer le document',
    async submit({ values, ctx }) {
      const row = await o.row(values[0], ctx);
      rememberRow(row);
      return sent('The paper is ready. Continue to read and print it.|Le document est prêt. Continuez pour le lire et l’imprimer.', `/(staff)/desk/doc?screen=${encodeURIComponent(screen)}&a=${encodeURIComponent(button)}&of=record&row=${encodeURIComponent(row.id)}`);
    },
  };
}

// ---------------------------------------------------------------- death

const MANNER: Record<string, Bi> = { NATURAL: 'Natural|Naturelle', ACCIDENT: 'Accident|Accident', VIOLENCE: 'Violence|Violence', UNKNOWN: 'Not known|Inconnue' };
const deaths = () => clinical('clinical/death-confirmations').then(list);
export const deathPaper: DocWire & { when: (r: WireRow) => boolean } = {
  when: (row) => !!rawOf(row).confirmationId,
  ...doc(async (ctx, row) => {
    const r = rawOf(row), [facts, staff] = await Promise.all([about(ctx, r.patientId), staffNames()]);
    return {
      facts: [...facts, ['Date and time|Date et heure', showDateTime(str(r.confirmedAt), ctx.lang)], ['Confirmed by|Constaté par', staff(r.confirmedBy)], ['Manner of death|Circonstances', MANNER[str(r.manner)] ?? words(r.manner)],
        ['Corrected|Corrigé', r.corrected === true ? 'Yes|Oui' : '']],
      text: [...part(ctx, 'Immediate cause|Cause immédiate', r.causeDirect), ...part(ctx, 'Due to|Due à', r.causeDueTo), ...part(ctx, 'Underlying cause|Cause initiale', r.causeUnderlying), `${say('Doctor, signature and stamp|Médecin, signature et cachet', ctx)}: ${BLANK}`],
    };
  }),
};
export const chooseDeath = choosePaper('w-inpatients', 'Death record', {
  title: 'Death record|Constat de décès',
  fields: [{ l: 'Patient|Patient', ty: 'select', req: true, hint: 'Only deaths a doctor has confirmed.|Seulement les décès constatés par un médecin.', options: async (ctx) => {
    const all = await deaths(), who = await people(all.map((r) => r.patientId), ctx);
    if (!all.length) refuse(ctx, 'No confirmed death that you may read. Use “Confirm death” on the patient first.|Aucun décès constaté que vous pouvez lire. Utilisez d’abord « Constater le décès » sur le patient.');
    return all.map((r) => ({ value: str(r.confirmationId), label: join(who(r.patientId).name, showDate(str(r.confirmedAt), ctx.lang)) }));
  } }],
  async row(picked, ctx) {
    const r = (await deaths()).find((x) => str(x.confirmationId) === picked) ?? refuse(ctx, 'This record can no longer be read. Open the form again.|Ce constat ne peut plus être lu. Rouvrez le formulaire.');
    return { id: `death-${picked}`, title: (await people([r.patientId], ctx))(r.patientId).name, raw: r };
  },
});

// ---------------------------------------------------------------- going home

export const dischargeLetter = doc(async (ctx, row) => {
  const r = rawOf(row), patientId = str(r.patientId).toLowerCase(), visit = str(r.encounterId).toLowerCase();
  const stay = `clinical/adt/encounters/${seg(visit)}`;
  const [facts, found, written, outcome] = await Promise.all([
    about(ctx, patientId), clinical(`clinical/diagnoses/patients/${seg(patientId)}`).then((x) => rows(x.diagnoses ?? x.items)), ifAny(clinical(`${stay}/discharge-plan`)), ifAny(clinical(`${stay}/outcome`)),
  ]);
  const plan = (written.plan ?? {}) as Raw, home = str(plan.medicines) || str(plan.followUp) || str(outcome.reason);
  if (!home) refuse(ctx, 'Nothing is written yet about what the patient does at home. Open “Inpatients”, choose the patient, then “Discharge”.|Rien n’est encore écrit sur la conduite à domicile. Ouvrez « Hospitalisés », choisissez le patient, puis « Sortie ».');
  const here = found.filter((x) => str(x.encounterId).toLowerCase() === visit);
  return {
    facts: [...facts, ['In this bed since|Dans ce lit depuis', showDate(str(r.admittedAt), ctx.lang)], ['Discharge planned|Sortie prévue', showDate(str(plan.plannedDate), ctx.lang)], ['Going to|Destination', str(plan.goingTo) || str(outcome.destination)]],
    text: [
      `${say('Diagnosis|Diagnostic', ctx)}: ${here.map((x) => join(str(x.display), str(x.certainty) === 'SUSPECTED' ? say('suspected|suspecté', ctx) : '')).join('; ') || say('Not recorded in this visit|Non renseigné dans cette visite', ctx)}`,
      ...part(ctx, 'Summary|Résumé', outcome.reason), ...part(ctx, 'Medicines|Médicaments', plan.medicines), ...part(ctx, 'Follow-up|Contrôle', plan.followUp), ...part(ctx, 'Results still awaited|Résultats encore attendus', plan.awaitedResults),
    ],
  };
});

// ---------------------------------------------------------------- theatre

/** The ward's consent paper with the words of the drawing: to be read, ticked and signed by hand. The app does not say here that anybody agreed. */
export const consentPaper = doc(async (ctx, row) => ({
  ...(await consentForm.load(ctx, row)),
  text: [
    `${say('Explanation|Information', ctx)}: ${say('The act, its risks and the alternatives were explained to me.|L’acte, ses risques et les alternatives m’ont été expliqués.', ctx)}`,
    `${say('Decision|Décision', ctx)}: ${say('☐ I agree   ☐ I refuse|☐ J’accepte   ☐ Je refuse', ctx)}`,
  ],
}));

// ---------------------------------------------------------------- blood

export const transfusionPaper = doc(async (ctx, row) => {
  const u = rawOf(row) as unknown as Unit & { patientRef: string }, t = ctx.lang === 'fr' ? BLOOD_FR : BLOOD_EN, [facts, events, staff] = await Promise.all([about(ctx, u.patientRef), getEvents(u.unitId), staffNames()]);
  const start = events.find((e) => e.kind === 'START'), end = events.find((e) => e.kind === 'COMPLETE'), when = (e?: { recordedAt: string; actorId: string }) => (e ? join(showDateTime(e.recordedAt, ctx.lang), staff(e.actorId)) : BLANK);
  const line = (l: Bi, v: string): string[] => [say(l, ctx), v], reactions = events.filter((e) => e.kind === 'REACTION');
  return {
    facts,
    lines: [
      line('Blood group|Groupe sanguin', u.groupCode), line('Product|Produit', productName(u.productCode, ctx)), line('Unit number|N° de poche', u.unitRef), line('Bedside checks done|Vérifications au lit faites', String(u.reservation?.bedsideChecksPassed ?? '')), line('Start|Début', when(start)),
      ...events.filter((e) => e.kind === 'OBSERVATION').map((e) => line('Observations|Constantes', join(showDateTime(e.recordedAt, ctx.lang), t.checkpoints[e.observationCode ?? ''] ?? e.observationCode, e.observationRef, staff(e.actorId)))),
      line('End|Fin', end ? join(when(end), end.volumeMl != null && `${end.volumeMl} ml`) : BLANK),
      ...(reactions.length ? reactions.map((e) => line('Reaction|Réaction', join(showDateTime(e.reactionOnsetAt ?? e.recordedAt, ctx.lang), t.severities[e.reactionSeverity ?? ''] ?? e.reactionSeverity, (e.reactionSigns ?? []).map((s) => t.signWords[s] ?? s).join(', '), e.note, e.transfusionStopped === true && say('transfusion stopped|transfusion arrêtée', ctx))))
        : [line('Reaction|Réaction', say('None reported so far|Aucune signalée à ce jour', ctx))]),
    ],
  };
});

// ---------------------------------------------------------------- children

const months = (born: string, on: string) => (Number(on.slice(0, 4)) - Number(born.slice(0, 4))) * 12 + Number(on.slice(5, 7)) - Number(born.slice(5, 7)) - (on.slice(8, 10) < born.slice(8, 10) ? 1 : 0);
/** The age on a day; empty when the date of birth is not known. */
export function ageOn(born: string, on: string, ctx: Ctx): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(born) || on.slice(0, 10) < born.slice(0, 10)) return '';
  const n = months(born, on);
  return n < 24 ? `${n} ${say('months|mois', ctx)}` : `${Math.floor(n / 12)} ${say('years|ans', ctx)}`;
}
const childPath = (row: WireRow | null) => `clinical/maternity/children/${seg(str(rawOf(row).patientId).toLowerCase())}`;
/** A record written by mistake stays in the file and is never printed as true. */
const kept = (all: Raw[], day: string) => all.filter((x) => !x.errorReason).sort((a, b) => str(a[day]).localeCompare(str(b[day])));
const SIGNS = (ctx: Ctx) => [`${say('Paediatrician|Pédiatre', ctx)}: ${BLANK}`, `${say('Parent or guardian|Parent ou tuteur', ctx)}: ${BLANK}`];
export const growthPaper = doc(async (ctx, row) => {
  const id = str(rawOf(row).patientId).toLowerCase(), [facts, r, p] = await Promise.all([about(ctx, id, 'Child|Enfant'), clinical(`${childPath(row)}/measurements`), quiet(clinical(`clinical/patients/names?ids=${id}`), {} as Raw)]);
  const born = str(list(p)[0]?.dateOfBirth), all = kept(list(r), 'measuredOn'), unit = (v: unknown, u: string) => (str(v) ? `${str(v)} ${u}` : '');
  return {
    facts: [...facts, ['Date of birth|Date de naissance', showDate(born, ctx.lang)]], head: ['Date|Date', 'Age|Âge', 'Weight|Poids', 'Height|Taille', 'Head|Tête'],
    lines: all.map((x) => [showDate(str(x.measuredOn), ctx.lang), ageOn(born, str(x.measuredOn), ctx), unit(x.weightKg, 'kg'), unit(x.heightCm, 'cm'), unit(x.headCm, 'cm')]),
    text: [
      ...(all.length ? [] : [say('No measure is recorded for this child yet.|Aucune mesure n’est encore enregistrée pour cet enfant.', ctx)]), ...(r.truncated === true ? [say('Older measures are not on this paper.|Des mesures plus anciennes ne figurent pas sur ce document.', ctx)] : []),
      ...all.filter((x) => str(x.note)).map((x) => `${showDate(str(x.measuredOn), ctx.lang)}: ${str(x.note)}`), ...SIGNS(ctx),
    ],
  };
});
const AT_BIRTH: Record<string, string> = { BCG: 'BCG', POLIO_0: 'Polio', HEPATITIS_B: 'Hepatitis B|Hépatite B' };
export const vaccinePaper = doc(async (ctx, row) => {
  const [facts, r] = await Promise.all([about(ctx, rawOf(row).patientId, 'Child|Enfant'), clinical(`${childPath(row)}/vaccines`)]), all = kept(list(r), 'givenOn');
  return {
    facts, head: ['Vaccine|Vaccin', 'Dose|Dose', 'Date|Date', 'Next|Prochain'],
    lines: [
      ...rows(r.atBirth).map((x) => [say(AT_BIRTH[str(x.care)] ?? words(x.care), ctx), say('At birth|À la naissance', ctx), showDate(str(x.doneAt), ctx.lang), '']),
      ...all.map((x) => [join(str(x.vaccine), x.givenElsewhere === true && say('given elsewhere|fait ailleurs', ctx)), String(int(x.doseNumber)), showDate(str(x.givenOn), ctx.lang), showDate(str(x.nextDueOn), ctx.lang)]),
    ],
    text: [
      ...(all.length || rows(r.atBirth).length ? [] : [say('No vaccine is recorded for this child here yet.|Aucun vaccin n’est encore enregistré ici pour cet enfant.', ctx)]),
      ...all.filter((x) => str(x.reaction)).map((x) => `${say('Reaction|Réaction', ctx)}, ${str(x.vaccine)} ${showDate(str(x.givenOn), ctx.lang)}: ${str(x.reaction)}`), ...SIGNS(ctx),
    ],
  };
});
const aChild = (button: string, title: Bi) => choosePaper('w-ped-growth', button, {
  title, fields: [{ ...PATIENT, l: 'Child|Enfant' }], row: async (id, ctx) => ({ id: `child-${id}`, title: (await people([id], ctx))(id).name, raw: { patientId: id } }),
});
export const chooseGrowth = aChild('Growth record', 'Print growth record|Fiche de croissance');
export const chooseVaccines = aChild('Vaccination card', 'Print vaccination card|Carnet de vaccination');

/** Children whose next vaccine is due, one line each; anybody else is found by name. */
export async function vaccinesDue(ctx: Ctx): Promise<WireRow[]> {
  const r = await clinical('clinical/maternity/vaccines-due'), byChild = new Map<string, Raw[]>();
  for (const x of list(r)) { const id = str(x.patientId).toLowerCase(); byChild.set(id, [...(byChild.get(id) ?? []), x]); }
  const who = await people([...byChild.keys()], ctx), late = (x: Raw) => str(x.nextDueOn).slice(0, 10) < hospitalToday();
  const out = [...byChild].map(([id, due]): WireRow => ({
    id: `child-${id}`, title: who(id).name, sub: join(who(id).age, due.map((x) => str(x.vaccine)).join(', ')), status: due.some(late) ? { label: 'Late|En retard', tone: 'bad' } : { label: 'Due|À faire', tone: 'warn' },
    facts: [['Age and sex|Âge et sexe', who(id).line], ...due.map((x): [Bi, string] => [str(x.vaccine), showDate(str(x.nextDueOn), ctx.lang)])], raw: { patientId: id },
  }));
  return r.truncated === true ? [{ id: 'more', notice: true, title: say('Not every child is shown: the list stops at 200 vaccines due.|Tous les enfants ne sont pas affichés : la liste s’arrête à 200 vaccins à faire.', ctx) }, ...out] : out;
}
export const findChildren = async (ctx: Ctx, text: string): Promise<WireRow[]> => (await findPatients(ctx, text)).map((o) => ({ id: `child-${o.value}`, title: o.label, raw: { patientId: o.value } }));

// ---------------------------------------------------------------- ultrasound

/** The newest validated ultrasound of this woman. A corrected report prints as corrected: the service lists every version. */
export const ultrasoundPaper = doc(async (ctx, row) => {
  const id = str(rawOf(row).patientId).toLowerCase(), asked = list(await clinical('clinical/orders/search', { kind: 'imaging', patient: id, limit: 50 }));
  for (const o of asked.sort((a, b) => str(b.orderedAt).localeCompare(str(a.orderedAt)))) {
    if (['CANCELLED', 'DECLINED', 'REQUESTED'].includes(str(o.status))) continue;
    const d = await clinical(`imaging/requests/${seg(str(o.orderId))}`);
    if (str(d.modalityCode) !== 'US') continue;
    const x = rows(d.reports).filter((v) => str(v.verifiedAt)).sort((a, b) => int(b.versionNo) - int(a.versionNo))[0];
    if (!x) continue;
    return {
      facts: [...(await about(ctx, id)), ['Examination|Examen', str(d.procedureDisplay)], ['Validated|Validé le', showDateTime(str(x.verifiedAt), ctx.lang)], ['Version|Version', int(x.versionNo) > 1 ? int(x.versionNo) : '']],
      text: [...part(ctx, 'Findings|Constatations', x.findings), ...part(ctx, 'Conclusion|Conclusion', x.impression), ...part(ctx, 'Compared with|Comparé avec', x.comparison)],
    };
  }
  return refuse(ctx, 'No validated ultrasound report for this patient. Ask imaging if one was done.|Aucun compte rendu d’échographie validé pour cette patiente. Demandez à l’imagerie si elle a été faite.');
});
