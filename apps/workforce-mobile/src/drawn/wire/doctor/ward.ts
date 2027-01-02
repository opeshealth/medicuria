/** Patients in beds: inpatients, ward round, beds, admissions, theatre, transfusion, diets and the medication round. */
import { takeCharge } from '../../../consult/charge';
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { DECEASED, listCases, needsNewTime, type CaseRow } from '../../../theatre/api';
import { act, listUnits, type Unit } from '../../../transfusion/api';
import { getWardPatients, getWorklist, type WardAdmission } from '../../../ward/api';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Option, ScreenMap, ScreenWire, Tone, WireRow } from '../types';
import { hospitalInstant, hospitalToday, isoDate, join, num, showDate, showDateTime, showTime, stepKey, typedDate } from '../util';
import { codeOf, doc, doctorTold, freeBeds, freeBedsOf, int, lines, missing, myVisits, onVisit, opens, paper, PATIENT, people, productName, profile, quiet, rawOf, refuse, rows, say, sent, status, str, told, visitPicked, VISIT, wardName, wardOptions, wards, words, writeNote, YES_NO, type Raw } from './common';
import { chooseDeath, consentPaper, deathPaper, dischargeLetter, transfusionPaper } from './papers';
import { beforeTheatre, operationRecord } from '../ward/papers';
import { sendToWard } from '../ward/toWard';
import { ISOLATION, isolationNote, noteIsolation } from '../../../bedMove/isolation';

type When = { when?: (row: WireRow) => boolean };
const ids = (row: WireRow | null) => { const r = rawOf(row); return { patientId: str(r.patientId).toLowerCase(), encounterId: str(r.encounterId).toLowerCase() }; };
const today = (iso: string) => !!iso && hospitalToday(new Date(iso)) === hospitalToday();
export { productName, quiet };

// ---------------------------------------------------------------- patients in beds

const roundsSeen = () => quiet(mx.get<{ items?: Raw[] }>('clinical', 'clinical/adt/doctor-rounds').then((r) => new Map(rows(r.items).map((x) => [str(x.encounterId).toLowerCase(), str(x.lastDoctorRoundAt)]))), new Map<string, string>());
async function inBeds(ctx: Ctx, keep: (a: WardAdmission) => boolean = () => true): Promise<WireRow[]> {
  const [stays, seen] = await Promise.all([getWardPatients(), roundsSeen()]), all = stays.filter(keep), who = await people(all.map((a) => a.patientId), ctx);
  return all.map((a): WireRow => {
    const last = seen.get(a.id) ?? '', done = today(last);
    return {
      id: a.id, title: who(a.patientId).name, sub: join(a.ward?.name, a.bed && `${say('Bed|Lit', ctx)} ${a.bed.label}`, who(a.patientId).line),
      status: done ? { label: 'Seen today|Vu aujourd’hui', tone: 'ok' } : { label: 'Not seen today|Pas vu aujourd’hui', tone: 'warn' },
      facts: [['Ward|Service', a.ward?.name], ['Bed|Lit', a.bed?.label], ['In this bed since|Dans ce lit depuis', showDateTime(a.admittedAt, ctx.lang)], ['Last doctor’s round|Dernier passage du médecin', showDateTime(last, ctx.lang)]],
      raw: { ...a, encounterId: a.id },
    };
  });
}
const bedList: ScreenWire['list'] = { load: (ctx) => inBeds(ctx), empty: 'No patient is in a bed you can see.|Aucun patient dans un lit que vous pouvez voir.' };
async function myRound(ctx: Ctx): Promise<WireRow[]> {
  // The doctor's own patients; somebody without any visit of their own, a nurse, walks the whole ward. Only patients in a bed are listed.
  const mine = new Set((await quiet(myVisits(), [])).map((x) => str(x.encounterId).toLowerCase()));
  const all = await inBeds(ctx, (a) => !mine.size || mine.has(a.id));
  return all.sort((a, b) => Number(a.status?.tone === 'ok') - Number(b.status?.tone === 'ok'));
}

async function round(ctx: Ctx, row: WireRow | null, text: string, key: string) {
  const { patientId, encounterId } = ids(row), noteId = await writeNote(ctx, patientId, encounterId, text, key), id = stepKey(key, 10);
  await told(ctx, () => mx.command('clinical', 'POST', `clinical/adt/encounters/${seg(encounterId)}/doctor-round`, { commandId: id, patientId, noteId }, id));
  return sent('Round recorded. The note is a draft in the visit: sign it there.|Passage enregistré. La note est un brouillon dans la visite : signez-la.');
}
const roundNote: FormWire = { submit: ({ values, row, key, ctx }) => round(ctx, row, values[0], key) };
const nurseNote: FormWire = {
  async submit({ values, row, key, ctx }) {
    const { patientId, encounterId } = ids(row);
    await writeNote(ctx, patientId, encounterId, values[0], key);
    return sent('Note written in the patient’s visit, as a draft. Sign it there.|Note écrite dans la visite du patient, en brouillon. Signez-la.');
  },
};
const recordRound: FormWire = {
  submit: ({ values, row, key, ctx }) => round(ctx, row, lines(ctx, [['Observations|Observations', values[0]], ['Plan and tasks|Conduite et tâches', values[1]]]), key),
};
const carePlan: FormWire = {
  check: (v) => ((isoDate(v[2]) ?? '') < hospitalToday() ? ['The review date must be today or later.|La réévaluation doit être aujourd’hui ou plus tard.'] : []),
  async submit({ values, row, key, ctx }) {
    const { patientId, encounterId } = ids(row), text = values[1].trim().slice(0, 500);
    await told(ctx, () => mx.command('clinical', 'POST', `clinical/nursing/encounters/${seg(encounterId)}/care-plans`, {
      commandId: key, patientId, content: { title: values[0].trim().slice(0, 200), goals: [{ description: text }], activities: [{ description: text }], reviewDate: isoDate(values[2]) },
    }, key));
    return sent('Care plan written.|Plan de soins écrit.');
  },
};

// ---------------------------------------------------------------- going home, dying, moving

const LEAVES: Record<string, string> = { Home: 'DISCHARGED', Transfer: 'TRANSFERRED_OUT' };
/** Codes that mean: the doctor's part is done and kept, the bed is freed by someone else. */
const NOT_YET_FREE = new Set(['maker_checker_required', 'second_person_required', 'permission_denied', 'forbidden', 'waiting_for_cashier', 'billing_not_answering']);
const discharge: FormWire = {
  fields: [
    { l: 'Destination|Destination', ty: 'select', req: true, o: ['Home|Domicile', 'Transfer|Transfert'] },
    { l: 'Other hospital|Autre hôpital', ty: 'text', req: true, when: (v) => v[0] === 'Transfer' },
    { l: 'Summary|Résumé', ty: 'textarea', req: true, hint: 'Diagnosis, treatment, and what the patient does at home.|Diagnostic, traitement et consignes à domicile.' },
  ],
  submitLabel: 'Sign the discharge|Signer la sortie',
  async submit({ values, row, key, ctx }) {
    const { patientId, encounterId } = ids(row), plan = values[2].trim();
    // Nothing is cut in silence: the plan keeps 4096 characters. The ward's line keeps 400; a longer one ends with […] and its whole text is in the plan.
    if (plan.length > 4096) refuse(ctx, `The summary is ${plan.length - 4096} characters too long. Shorten it. Nothing was saved.|Le résumé compte ${plan.length - 4096} caractères de trop. Raccourcissez-le. Rien n’a été enregistré.`);
    const line = (values[0] === 'Transfer' ? join(values[1], plan) : plan).replace(/\s+/g, ' ');
    await told(ctx, () => takeCharge(patientId, encounterId, ctx.userId));
    await onVisit(ctx, patientId, encounterId, (visit) => str(visit.stage) !== 'ACTIVE' && line.length > 400 ? refuse(ctx, 'The discharge was already planned: write at most 400 characters here, and the rest in a note of the visit. Nothing was saved.|La sortie était déjà préparée : écrivez ici 400 caractères au plus, et le reste dans une note de la visite. Rien n’a été enregistré.') : [
      ...(str(visit.stage) === 'ACTIVE' ? [['encounter.submit_discharge_plan', { plan }] as [string, Record<string, string>]] : []),
      ...(str(visit.stage) !== 'DISCHARGED' ? [['encounter.authorize_discharge', { authority: say('Treating doctor|Médecin traitant', ctx) }] as [string, Record<string, string>]] : []),
    ], key);
    const one = stepKey(key, 10), two = stepKey(key, 11);
    const reason = (line.length > 400 ? `${line.slice(0, 396)} […]` : line).padEnd(3, '.');
    const o = await told(ctx, () => mx.command<Raw>('clinical', 'POST', `clinical/adt/encounters/${seg(encounterId)}/outcome`, { commandId: one, patientId, outcome: LEAVES[values[0]], reason, ...(values[0] === 'Transfer' ? { destination: values[1].trim() } : {}) }, one));
    try { await mx.command('clinical', 'POST', `clinical/adt/outcomes/${seg(str(o.outcomeId))}/confirm`, { commandId: two }, two); } catch (e) {
      if (!(e instanceof ApiError) || (e.status !== 403 && !NOT_YET_FREE.has(codeOf(e)))) throw e;
      if (e.status === 403) return sent('Discharge signed. The bed is still taken: your account may not confirm the departure. Ask the ward.|Sortie signée. Le lit reste occupé : votre compte ne peut pas confirmer le départ. Demandez au service.');
      return sent('Discharge signed. The bed is not free yet: the cashier or the ward still has a step to do.|Sortie signée. Le lit n’est pas encore libre : la caisse ou le service a encore une étape à faire.');
    }
    return sent('Discharge signed and the bed is free.|Sortie signée, le lit est libre.');
  },
};
const confirmDeath: FormWire = {
  fields: [
    { l: 'I have checked who this is|J’ai vérifié l’identité', ty: 'checkbox', req: true }, { l: 'I have examined the body|J’ai examiné le corps', ty: 'checkbox', req: true },
    { l: 'There is no sign of life|Il n’y a aucun signe de vie', ty: 'checkbox', req: true }, { l: 'Cause of death|Cause du décès', ty: 'text', req: true },
    { l: 'Manner of death|Circonstances du décès', ty: 'select', req: true, o: ['Natural|Naturelle', 'Accident|Accident', 'Violence|Violence', 'Not known|Inconnue'] },
    { l: 'Person present with you|Personne présente avec vous', ty: 'text', req: true, hint: 'Name of the colleague at the bedside.|Nom du collègue au chevet.' },
    { l: 'The body goes to the mortuary|Le corps va à la morgue', ty: 'checkbox' },
  ],
  note: 'The time of death recorded is the moment you confirm.|L’heure enregistrée est celle de votre confirmation.', submitLabel: 'Confirm death|Confirmer le décès',
  async submit({ values, row, key, ctx }) {
    const { patientId, encounterId } = ids(row), manner = { Natural: 'NATURAL', Accident: 'ACCIDENT', Violence: 'VIOLENCE', 'Not known': 'UNKNOWN' }[values[4]];
    // The mortuary's own list holds only the bodies sent to it.
    const sentToMortuary = values[6] === 'yes';
    await told(ctx, () => mx.command('clinical', 'POST', 'clinical/death-confirmations', {
      commandId: key, patientId, encounterId, identityConfirmed: values[0] === 'yes', examined: values[1] === 'yes', noSignsOfLife: values[2] === 'yes', causeDirect: values[3].trim(), manner, witnessName: values[5].trim(), sentToMortuary,
    }, key));
    return sent(sentToMortuary ? 'Death confirmed. The patient is on the mortuary’s list.|Décès confirmé. Le patient est sur la liste de la morgue.' : 'Death confirmed. The mortuary has not been told.|Décès confirmé. La morgue n’a pas été prévenue.');
  },
};
/** Warnings shown a moment ago: the same choice sent again is the nurse's yes. */
const shown = new Map<string, number>();
/** Stops once with the warning; the second press within five minutes goes on. */
function askFirst(ctx: Ctx, choice: string, note: string | null): void {
  const at = shown.get(choice);
  shown.delete(choice);
  if (!note || (at && Date.now() - at < 300_000)) return;
  shown.set(choice, Date.now());
  const [en, fr] = note.split('|');
  refuse(ctx, `${en} Press the button again to go on.|${fr} Appuyez encore sur le bouton pour continuer.`);
}
const ISOLATION_FIELD = { l: 'Isolation for the patient|Isolement du patient', ty: 'select', options: async (ctx: Ctx) => Object.entries(ISOLATION).map(([value, label]) => ({ value, label: say(label as Bi, ctx) })) } as const;
/** Gives the bed after the isolation question, and notes the isolation on it. */
async function giveWithIsolation(ctx: Ctx, values: Record<number, string>, key: string, done: Bi) {
  const need = values[2] ?? '';
  askFirst(ctx, `${values[0]}|${values[1]}|${need}`, await isolationNote(values[1], { need }));
  await giveBed(ctx, values[0], values[1], key);
  return sent(await noteIsolation(values[1], need, stepKey(key, 30)) ? done : 'The patient is in this bed, but the isolation was not noted. Tell the ward.|Le patient est dans ce lit, mais l’isolement n’a pas été noté. Prévenez le service.');
}
const moveBed: FormWire = {
  fields: [
    { l: 'New bed|Nouveau lit', ty: 'select', req: true, options: freeBeds, hint: 'Only free beds are shown.|Seuls les lits libres sont affichés.' },
    { l: 'Reason|Motif', ty: 'select', req: true, o: ['Needs another ward|Doit changer de service', 'Change of bed only|Changement de lit seulement'] },
  ],
  async submit({ values, row, key, ctx }) {
    const { encounterId } = ids(row);
    askFirst(ctx, `${encounterId}|${values[0]}`, await isolationNote(values[0], { encounterId }));
    await told(ctx, () => mx.command('clinical', 'POST', `clinical/encounters/${seg(encounterId)}/bed-transfer`, { commandId: key, toBedId: values[0], reason: values[1].startsWith('Needs') ? 'TRANSFERRED' : 'BED_CHANGE' }, key));
    return sent('Patient moved.|Patient déplacé.');
  },
};
/** Sends whose bed is already reserved: the same send repeated after a lost answer goes straight to the last step, with the same key. */
const reserved = new Set<string>();
/** Puts a patient whose visit is open into a free bed; a bed not proposed yet is proposed first. */
export async function giveBed(ctx: Ctx, visit: string, bedId: string, key: string) {
  const { patientId, encounterId } = visitPicked(visit), assign = (id: string) => mx.command('clinical', 'POST', `clinical/beds/${seg(bedId)}/assignments`, { commandId: id, encounterId, patientId }, id);
  try { if (!reserved.has(key)) return void (await assign(key)); } catch (e) {
    const why = codeOf(e);
    if (why !== 'bed_not_proposed' && why !== 'admission_not_approved') return told(ctx, () => Promise.reject(e));
    // Giving the bed is the ward's yes to the admission: it is approved in the same press when nobody did it before.
    // A visit keeps one reserved bed: one left from a try that failed is let go first.
    await onVisit(ctx, patientId, encounterId, (at) => {
      if (why === 'admission_not_approved' && at.admissionRequested === false) return refuse(ctx, 'Nobody asked for this admission yet. Use “Admit or transfer” first.|Personne n’a encore demandé cette hospitalisation. Utilisez d’abord « Admettre ou transférer ».');
      return [
        ...(at.admissionRequested === true && at.admissionApproved === false ? [['encounter.approve_admission', {}] as [string, Record<string, string>]] : []),
        ...(at.bedProposed === true ? [['encounter.release_bed_proposal', {}] as [string, Record<string, string>]] : []), ['encounter.propose_bed', { bedId }],
      ];
    }, stepKey(key, 20));
    reserved.add(key);
  }
  await told(ctx, () => assign(stepKey(key, 1)));
}
const admitOrTransfer: FormWire = {
  fields: [
    VISIT, { l: 'Action|Action', ty: 'select', req: true, o: ['Admit|Admettre', 'Transfer|Transférer'] },
    { l: 'Ward|Service', ty: 'select', req: true, options: wardOptions, hint: 'The number is the free beds.|Le chiffre indique les lits libres.' },
    { l: 'Reason|Motif', ty: 'textarea', req: true }, { l: 'Condition|État', ty: 'select', req: true, o: ['Stable|Stable', 'Unwell|Fragile', 'Critical|Critique'] },
  ],
  async submit({ values, key, ctx }) {
    const { patientId, encounterId } = visitPicked(values[0]), condition = { Stable: 'Stable|Stable', Unwell: 'Unwell|Fragile', Critical: 'Critical|Critique' }[values[4]] ?? values[4];
    const reason = join(values[3].trim(), say(condition, ctx)).slice(0, 480);
    if (values[1] === 'Transfer') {
      await onVisit(ctx, patientId, encounterId, [['encounter.request_transfer', { destinationId: values[2] }]], key);
      return sent('Transfer asked. The other ward gives the bed.|Transfert demandé. L’autre service donne le lit.');
    }
    await onVisit(ctx, patientId, encounterId, (visit) => (visit.admissionRequested === true ? [] : [['encounter.request_admission', { reason }]]), key);
    const id = stepKey(key, 10);
    await told(ctx, () => mx.command('clinical', 'POST', `clinical/adt/encounters/${seg(encounterId)}/admission-request`, { commandId: id, patientId, reason, wardId: values[2] }, id));
    return sent('Admission asked. The ward sees it and gives the bed.|Hospitalisation demandée. Le service la voit et donne le lit.');
  },
};
/** An emergency took the room: the old time and room are not shown as if they stood. */
const NEW_TIME: Bi = 'Needs a new time|À reprogrammer';
const theatreDay = (ctx: Ctx) => {
  const day = typedDate(hospitalToday()), from = hospitalInstant(day, '00:00') ?? '', to = new Date(Date.parse(from) + 86_400_000).toISOString();
  return listCases({ from, to, limit: 100 }).then(async (all) => ({ all: all.filter((c) => c.state !== 'CANCELLED'), who: await people(all.map((c) => c.patientRef), ctx) }));
};
const theatreList = doc(async (ctx) => {
  const { all, who } = await theatreDay(ctx), named = (c: CaseRow) => join(who(c.patientRef).name, c.patientDeceased === true && say(DECEASED, ctx));
  return {
    facts: [['Date|Date', showDate(hospitalToday(), ctx.lang)]], head: ['Time|Heure', 'Patient|Patient', 'Operation|Intervention', 'Room|Salle'],
    lines: all.map((c) => needsNewTime(c) ? ['', named(c), words(c.procedureCode), say(NEW_TIME, ctx)] : [showTime(c.scheduledStart, ctx.lang), named(c), words(c.procedureCode), words(c.roomCode)]),
    ...(all.length ? {} : { text: [say('No operation is planned today.|Aucune intervention n’est prévue aujourd’hui.', ctx)] }),
  };
});
const tellDoctorFields: FormWire['fields'] = [PATIENT, { l: 'What is wrong|Ce qui ne va pas', ty: 'textarea', req: true }];
/** A message about a patient to the doctor on duty. The sender is told whether it left. */
export async function reportToDoctor(ctx: Ctx, patientId: string, encounterId: string, note: string, key: string) {
  const kept = await told(ctx, () => mx.command<Raw>('clinical', 'POST', 'clinical/nursing/doctor-reports', { commandId: key, patientId, kind: 'WARD_CONCERN', ...(encounterId ? { encounterId } : {}), note: note.trim().slice(0, 1000) }, key));
  return doctorTold(kept?.reportId);
}
const tellDoctor: FormWire = { fields: tellDoctorFields, note: 'The message goes to the doctor on duty, who may not see it at once. In an emergency, call.|Le message va au médecin de garde, qui peut ne pas le voir tout de suite. En cas d’urgence, appelez.', submit: ({ values, key, ctx }) => reportToDoctor(ctx, values[0], '', values[1], key) };
const reportDeath: FormWire = {
  fields: [
    { l: 'Time found|Heure du constat', ty: 'time', req: true }, { l: 'What you saw|Ce que vous avez vu', ty: 'textarea', req: true },
    { l: 'A colleague was with me|Un collègue était avec moi', ty: 'select', req: true, o: YES_NO },
  ],
  note: 'The doctor comes to confirm. Only a doctor confirms a death.|Le médecin vient confirmer. Seul un médecin confirme un décès.',
  check: (v) => ((hospitalInstant(typedDate(hospitalToday()), v[0]) ?? '') > new Date().toISOString() ? ['This time has not come yet today.|Cette heure n’est pas encore passée aujourd’hui.'] : []),
  async submit({ values, row, key, ctx }) {
    await told(ctx, () => mx.command('clinical', 'POST', 'clinical/nursing/death-reports', { commandId: key, patientId: ids(row).patientId, foundAt: hospitalInstant(typedDate(hospitalToday()), values[0]), observations: values[1].trim(), colleaguePresent: values[2] === 'Yes' ? 'Yes / Oui' : 'No / Non' }, key));
    return sent('Report recorded. Call the doctor now, so that they come to confirm.|Signalement enregistré. Appelez le médecin maintenant pour qu’il vienne confirmer.');
  },
};
const roundSheet = doc(async (ctx, row) => {
  const r = rawOf(row) as Raw & Partial<WardAdmission>, all = (await inBeds(ctx)).filter((x) => { const a = x.raw as WardAdmission; return r.ward ? a.ward?.id === r.ward.id : a.patientId === str(r.patientId).toLowerCase(); });
  return {
    facts: [['Ward|Service', r.ward?.name ?? all[0]?.facts?.[0]?.[1]], ['Date|Date', showDate(hospitalToday(), ctx.lang)]],
    head: ['Bed|Lit', 'Patient|Patient', 'Last round|Dernier passage'], lines: all.map((x) => [str((x.raw as WardAdmission).bed?.label), x.title, str(x.facts?.[3]?.[1])]),
  };
});

const inpatientButtons: ScreenWire = {
  list: bedList,
  actions: { 'Admit or transfer': admitOrTransfer, 'Theatre list': theatreList, 'Death record': chooseDeath },
  rowActions: {
    'Ward round note': roundNote, Discharge: discharge, 'Confirm death': confirmDeath, 'Move to another bed': moveBed, 'Print ward round sheet': roundSheet, 'Open full profile|Ouvrir le dossier complet': profile,
    // Opened from the page's own button, once the death is chosen: never beside a patient in a bed.
    'Death record|Constat de décès': deathPaper,
  },
};

// ---------------------------------------------------------------- wards and beds

async function bedRows(ctx: Ctx): Promise<WireRow[]> {
  const w = (await wards()).slice(0, 30);
  return w.map((x) => {
    const free = int(x.free);
    return {
      id: str(x.wardId), title: wardName(x), sub: ctx.lang === 'fr' ? `${int(x.occupied)} occupés sur ${int(x.bedsInService)} lits` : `${int(x.occupied)} of ${int(x.bedsInService)} beds taken`,
      status: free ? { label: `${free} free|${free} libre${free > 1 ? 's' : ''}`, tone: 'ok' } : { label: 'Full|Complet', tone: 'bad' },
      facts: [['Beds in use|Lits en service', int(x.bedsInService)], ['Taken|Occupés', int(x.occupied)], ['Free|Libres', free], ['Out of service|Hors service', int(x.bedsOutOfService)]], raw: x,
    };
  });
}
const admitHere: FormWire & When = {
  when: (row) => int(rawOf(row).free) > 0,
  fields: [{ ...VISIT, options: waitingForBed }, { l: 'Bed number|Numéro de lit', ty: 'select', req: true, options: (_ctx, row) => freeBedsOf(str(rawOf(row).wardId)) }, ISOLATION_FIELD],
  submit: ({ values, key, ctx }) => giveWithIsolation(ctx, values, key, 'Patient admitted to this bed.|Patient installé dans ce lit.'),
};
/** From the list of a ward: a waiting patient and any free bed. Shown to those who may assign beds (needs.ts). */
const giveABed = {
  fields: [{ ...VISIT, options: waitingForBed }, { l: 'Bed|Lit', ty: 'select', req: true, options: freeBeds }, ISOLATION_FIELD],
  submit: ({ values, key, ctx }) => giveWithIsolation(ctx, values, key, 'Bed given.|Lit attribué.'),
} satisfies FormWire;
export const admissions = () => mx.get<{ items?: Raw[] }>('clinical', 'clinical/adt/admission-requests').then((r) => rows(r.items));
/** Patients whose admission was asked, then my other open visits. */
async function waitingForBed(ctx: Ctx): Promise<Option[]> {
  const [asked, mine] = await Promise.all([quiet(admissions(), []), quiet(myVisits(), [])]), all = [...asked, ...mine], who = await people(all.map((x) => x.patientId), ctx), out = new Map<string, Option>();
  for (const x of all) { const value = `${str(x.patientId).toLowerCase()}~${str(x.encounterId).toLowerCase()}`; if (!out.has(value)) out.set(value, { value, label: join(who(x.patientId).name, who(x.patientId).age, str(x.wardAsked)) }); }
  return [...out.values()];
}
export const maternityWard = (name: unknown) => /matern|obst|labou?r|post.?nat|travail|accouch/i.test(str(name));
/** Who waits for a maternity bed: asked for a maternity ward, or for none yet. The home, the page and the census all count these. */
export const maternityRequests = async () => (await admissions()).filter((r) => !r.wardAsked || maternityWard(r.wardAsked));
async function admissionRows(ctx: Ctx): Promise<WireRow[]> {
  const [asked, stays, leaving] = await Promise.all([maternityRequests(), getWardPatients(), quiet(mx.get<{ items?: Raw[] }>('clinical', 'clinical/encounters/worklist', { stage: 'DISCHARGE_PLANNED', limit: 200 }).then((r) => rows(r.items)), [])]);
  const out = new Set(leaving.map((x) => str(x.encounterId).toLowerCase())), here = stays.filter((a) => maternityWard(a.ward?.name)), who = await people([...asked, ...here].map((x) => x.patientId), ctx);
  return [
    ...asked.map((r): WireRow => ({
      id: `ask-${str(r.encounterId)}`, title: who(r.patientId).name, sub: join(str(r.wardAsked), str(r.reason)), status: { label: 'Waiting for a bed|En attente d’un lit', tone: 'warn' }, tags: ['Waiting'],
      facts: [['Ward asked|Service demandé', str(r.wardAsked)], ['Reason|Motif', str(r.reason)], ['Asked|Demandé le', showDateTime(str(r.requestedAt), ctx.lang)]], raw: r,
    })),
    ...here.map((a): WireRow => ({
      id: a.id, title: who(a.patientId).name, sub: join(a.ward?.name, a.bed && `${say('Bed|Lit', ctx)} ${a.bed.label}`), status: out.has(a.id) ? { label: 'To discharge|À sortir', tone: 'info' } : { label: 'On the ward|Au service', tone: 'ok' }, tags: [out.has(a.id) ? 'To discharge' : 'On the ward'],
      facts: [['Ward|Service', a.ward?.name], ['Bed|Lit', a.bed?.label], ['In this bed since|Dans ce lit depuis', showDateTime(a.admittedAt, ctx.lang)]], raw: { ...a, encounterId: a.id },
    })),
  ];
}

// ---------------------------------------------------------------- theatre

const CASE: Record<string, [Bi, Tone]> = {
  PROPOSED: ['Asked for|Demandée', 'warn'], BOOKED: ['Booked|Programmée', 'info'], PRE_OP_VERIFIED: ['Ready for theatre|Prêt pour le bloc', 'ok'], IN_PROCEDURE: ['In theatre|Au bloc', 'warn'],
  RECOVERY: ['Recovery|Salle de réveil', 'info'], COMPLETED: ['Finished|Terminée', 'plain'], CANCELLED: ['Cancelled|Annulée', 'plain'],
};
const SIDE: Record<string, Bi> = { LEFT: 'Left|Gauche', RIGHT: 'Right|Droite', BILATERAL: 'Both sides|Deux côtés', MIDLINE: 'Middle|Milieu' };
async function caseRows(all: CaseRow[], ctx: Ctx): Promise<WireRow[]> {
  const who = await people(all.map((c) => c.patientRef), ctx);
  return all.map((c) => { const waits = needsNewTime(c), start = waits ? null : c.scheduledStart, room = waits ? '' : words(c.roomCode); return {
    id: c.caseId, title: who(c.patientRef).name, sub: join(c.patientDeceased === true && say(DECEASED, ctx), showTime(start, ctx.lang), words(c.procedureCode), SIDE[c.laterality] && say(SIDE[c.laterality], ctx), room),
    status: waits ? { label: NEW_TIME, tone: 'bad' as const } : /EMERG/.test(c.priority) && !['COMPLETED', 'RECOVERY'].includes(c.state) ? { label: 'Emergency|Urgence', tone: 'bad' as const } : status(CASE, c.state),
    facts: [['Operation|Intervention', words(c.procedureCode)], ['Side|Côté', SIDE[c.laterality] ? say(SIDE[c.laterality], ctx) : ''], ['Planned|Prévu', showDateTime(start, ctx.lang)], ['Room|Salle', room], ['Stage|Étape', say(status(CASE, c.state).label, ctx)]],
    raw: c,
  }; });
}
const caseIn = (...s: string[]) => (row: WireRow) => s.includes(str(rawOf(row).state));
const theCase = (...s: string[]) => ({ ...opens((row) => `/(staff)/theatre/${encodeURIComponent(str(rawOf(row).caseId))}`), when: caseIn(...s) });
const recovery = (...s: string[]) => ({ ...opens((row) => `/(staff)/periop-case?id=${encodeURIComponent(str(rawOf(row).caseId))}`), when: caseIn(...s) });

// ---------------------------------------------------------------- blood

async function unitRows(ctx: Ctx): Promise<WireRow[]> {
  const all = (await Promise.all([listUnits('ADMINISTERED'), listUnits('ISSUED')])).flat().filter((u) => u.reservation && !['COMPLETED', 'CLOSED'].includes(u.reservation.status)), who = await people(all.map((u) => u.reservation?.patientRef), ctx);
  return all.map((u) => ({
    id: u.unitId, title: who(u.reservation?.patientRef).name, sub: join(u.reservation?.patientDeceased === true && say(DECEASED, ctx), productName(u.productCode, ctx), `${say('Unit|Poche', ctx)} ${u.unitRef}`),
    status: u.expired ? { label: 'Expired: do not give|Périmée : ne pas donner', tone: 'bad' } : u.reservation?.reactionOpen ? { label: 'Reaction reported|Réaction signalée', tone: 'bad' } : u.state === 'ADMINISTERED' ? { label: 'Running|En cours', tone: 'ok' } : { label: 'To check at the bed|À vérifier au lit', tone: 'warn' },
    facts: [['Blood group|Groupe sanguin', u.groupCode], ['Bedside checks done|Vérifications au lit faites', u.reservation?.bedsideChecksPassed], ['Given out|Délivrée le', showDateTime(u.reservation?.issuedAt, ctx.lang)], ['Expires|Expire le', showDateTime(u.expiresAt, ctx.lang)]],
    raw: { ...u, patientRef: u.reservation?.patientRef },
  }));
}
const SIGNS: [string, Bi][] = [
  ['FEVER', 'Fever|Fièvre'], ['CHILLS_RIGORS', 'Chills or shaking|Frissons'], ['URTICARIA', 'Hives|Urticaire'], ['ITCHING', 'Itching|Démangeaisons'], ['ANGIOEDEMA', 'Swelling of lips, face or throat|Gonflement des lèvres, du visage ou de la gorge'],
  ['DYSPNOEA', 'Short of breath|Essoufflement'], ['HYPOTENSION', 'Low blood pressure|Tension basse'], ['TACHYCARDIA', 'Fast heart|Cœur rapide'], ['CHEST_PAIN', 'Chest pain|Douleur dans la poitrine'],
  ['BACK_LOIN_PAIN', 'Back pain|Douleur au dos'], ['HAEMOGLOBINURIA', 'Dark or red urine|Urines foncées ou rouges'], ['OTHER', 'Other|Autre'],
];
const SEVERITY: [string, Bi][] = [['NON_SEVERE', 'Not severe|Pas grave'], ['SEVERE', 'Severe|Grave'], ['LIFE_THREATENING', 'Life in danger|Vie en danger'], ['DEATH', 'Death|Décès']];
const en = (b: Bi) => b.split('|')[0];
const running = (row: WireRow) => str(rawOf(row).state) === 'ADMINISTERED';
const reaction: FormWire & When = {
  when: running, note: 'Stop the transfusion first if the patient is unwell.|Arrêtez d’abord la transfusion si le patient va mal.', submitLabel: 'Report the reaction|Signaler la réaction',
  fields: [
    ...SIGNS.map(([, l]) => ({ l, ty: 'checkbox' })), { l: 'How serious|Gravité', ty: 'select', req: true, o: SEVERITY.map(([, l]) => l) },
    { l: 'Transfusion stopped|Transfusion arrêtée', ty: 'select', req: true, o: YES_NO }, { l: 'Started how many minutes ago|Début il y a combien de minutes', ty: 'number', req: true, hint: '0 = just now|0 = à l’instant' },
    { l: 'What you saw|Ce que vous avez vu', ty: 'textarea' },
  ],
  check: (v) => [
    ...(SIGNS.some((_, i) => v[i] === 'yes') ? [] : ['Tick at least one sign.|Cochez au moins un signe.']),
    ...((num(v[SIGNS.length + 2]) ?? -1) < 0 || (num(v[SIGNS.length + 2]) ?? 0) > 2880 ? ['Give the minutes since it started, 0 to 2880.|Indiquez les minutes depuis le début, de 0 à 2880.'] : []),
  ],
  async submit({ values, row, key, ctx }) {
    const n = SIGNS.length;
    await told(ctx, () => act(rawOf(row) as unknown as Unit, { action: 'REPORT_REACTION', reaction: {
      category: 'NOT_YET_KNOWN', severity: SEVERITY.find(([, l]) => en(l) === values[n])?.[0] ?? '', signs: SIGNS.filter((_, i) => values[i] === 'yes').map(([c]) => c).sort(),
      onsetAt: new Date(sendTime(key) - (num(values[n + 2]) ?? 0) * 60_000).toISOString(), transfusionStopped: values[n + 1] === 'Yes', note: values[n + 3]?.trim().slice(0, 500) || null,
    } }, key));
    return sent('Reaction recorded. Call the doctor and the blood bank now.|Réaction enregistrée. Appelez maintenant le médecin et la banque de sang.');
  },
};
/** The same report sent again must say the same moment, or the hospital would take it for another one. */
const sends = new Map<string, number>();
const sendTime = (key: string) => { const t = sends.get(key) ?? Date.now(); sends.set(key, t); return t; };
const unitScreen = (state?: string) => ({ ...opens((row) => `/(staff)/transfusion-unit?id=${encodeURIComponent(str(rawOf(row).unitId))}`), when: (row: WireRow) => !state || str(rawOf(row).state) === state });

// ---------------------------------------------------------------- food

const DIET: Record<string, Bi> = { REGULAR: 'Normal|Normal', DIABETIC: 'Diabetic|Diabétique', LOW_SODIUM: 'Low salt|Sans sel', NIL_BY_MOUTH: 'Nil by mouth|À jeun' };
const DIET_STATE: Record<string, [Bi, Tone]> = { PRESCRIBED: ['To confirm|À confirmer', 'warn'], APPROVED: ['In force|En cours', 'ok'], CANCELLED: ['Stopped|Arrêté', 'plain'], REVOKED: ['Stopped|Arrêté', 'plain'], EXPIRED: ['Ended|Terminé', 'plain'] };
const dietName = (r: Raw, ctx: Ctx) => (str(r.texture) === 'SOFT_BITE_SIZED' ? say('Soft|Mou', ctx) : DIET[str(r.dietCategory)] ? say(DIET[str(r.dietCategory)], ctx) : words(r.dietCategory));
const fed = () => mx.get<{ items?: Raw[] }>('nutrition', 'nutrition/worklist', { size: 100 }).then((r) => rows(r.items));
/** The worklist names only the diet in force. An order that waits for approval is read apart, with who wrote it. */
const waiting = (me: string) => quiet(mx.get<{ items?: Raw[] }>('nutrition', 'nutrition/orders', { status: 'PRESCRIBED', size: 100 }).then((r) => rows(r.items)), [])
  .then((all) => new Map(all.map((o) => [str(o.patientRef), { orderId: o.id, orderStatus: o.status, orderVersion: o.version, dietCategory: o.dietCategory, texture: o.texture, mine: str(o.prescriberId) === me }])));
/** Hospital setting diet_order_people: with 1 the author may approve alone. Not known: a second person, as before; the service decides in the end. */
const alone = () => quiet(mx.get<{ settings?: Raw[] }>('nutrition', 'nutrition/facility-settings').then((r) => rows(r.settings).some((x) => str(x.key) === 'diet_order_people' && Number(x.value) === 1)), false);
const allergens = (r: Raw) => (Array.isArray(r.allergenCodes) ? (r.allergenCodes as unknown[]).map(str) : []);
/** Allergies the kitchen has no code for, in the words of the record. */
const inWords = (r: Raw) => (Array.isArray(r.allergyWords) ? (r.allergyWords as unknown[]).map(str) : []);
const allergyLine = (r: Raw) => [...inWords(r), ...allergens(r).map(words)].join(', ');
async function dietRows(ctx: Ctx): Promise<WireRow[]> {
  const [beds, pending, own] = await Promise.all([fed(), waiting(ctx.userId ?? ''), alone()]);
  // One line per patient; a second one when a diet is in force and another waits for approval.
  const all = beds.flatMap((r): Raw[] => { const o = pending.get(str(r.patientRef)); return !o ? [r] : r.orderId ? [r, { ...r, ...o }] : [{ ...r, ...o }]; }), who = await people(all.filter((r) => !r.patientLabel).map((r) => r.patientRef), ctx);
  return all.map((r) => ({
    id: r.orderId && r.orderStatus === 'PRESCRIBED' ? str(r.orderId) : str(r.patientRef), title: str(r.patientLabel) || who(r.patientRef).name, sub: join(words(r.wardCode), !!r.bedCode && `${say('Bed|Lit', ctx)} ${str(r.bedCode)}`, r.orderId ? dietName(r, ctx) : ''),
    status: r.orderId ? status(DIET_STATE, r.orderStatus) : { label: 'No diet order|Pas de régime', tone: 'warn' },
    facts: [['Diet|Régime', r.orderId ? dietName(r, ctx) : ''], ['Food allergy|Allergie alimentaire', allergyLine(r) || (r.noKnownAllergies === true ? say('None known|Aucune connue', ctx) : say('Not recorded|Non renseignée', ctx)), allergyLine(r) ? 'bad' : r.noKnownAllergies === true ? 'plain' : 'warn']], raw: { ...r, needsOther: r.mine === true && !own },
  }));
}
const DIETS: Record<string, [string, string]> = { Normal: ['REGULAR', 'NORMAL'], Soft: ['REGULAR', 'SOFT_BITE_SIZED'], Diabetic: ['DIABETIC', 'NORMAL'], 'Low salt': ['LOW_SODIUM', 'NORMAL'], 'Nil by mouth': ['NIL_BY_MOUTH', 'NONE'] };
const newDiet: FormWire = {
  fields: [
    { l: 'Patient|Patient', ty: 'select', req: true, options: async (ctx) => (await dietRows(ctx)).filter((r, i, all) => all.findIndex((x) => rawOf(x).patientRef === rawOf(r).patientRef) === i).map((r) => ({ value: str(rawOf(r).patientRef), label: join(r.title, r.sub) })), hint: 'Patients in a bed.|Patients hospitalisés.' },
    { l: 'Diet|Régime', ty: 'select', req: true, o: ['Normal|Normal', 'Soft|Mou', 'Diabetic|Diabétique', 'Low salt|Sans sel', 'Nil by mouth|À jeun'] },
    { l: 'Food allergy, or none|Allergie alimentaire, ou aucune', ty: 'text', req: true, hint: 'Allergies already in the record are always kept out of the meals.|Les allergies déjà au dossier sont toujours exclues des repas.' },
  ],
  check: (v) => ((v[2] ?? '').trim().length > 400 ? ['The allergy is too long: 400 letters at most.|L’allergie est trop longue : 400 lettres au plus.'] : []),
  async submit({ values, key, ctx }) {
    const r = (await fed()).find((x) => str(x.patientRef) === values[0]) ?? refuse(ctx, 'This patient is no longer in a bed.|Ce patient n’est plus hospitalisé.'), [diet, texture] = DIETS[values[1]], effectiveFrom = new Date(sendTime(key)).toISOString();
    // A diet in force is replaced by an amendment, which keeps its restrictions: the service never approves a second order beside it.
    const changes = !!r.orderId && str(r.orderStatus) === 'APPROVED', kept = (k: string) => (changes && Array.isArray(r[k]) ? (r[k] as unknown[]).map(str) : []);
    const content = {
      patientRef: values[0], clinicalOrderRef: stepKey(key, 1), diet, texture, restrictions: kept('restrictions'), excludedAllergens: [...new Set([...allergens(r), ...kept('excludedAllergens')])], mealTiming: diet === 'NIL_BY_MOUTH' ? [] : ['BREAKFAST', 'LUNCH', 'DINNER'],
      specialInstructions: `${say('Food allergy|Allergie alimentaire', ctx)}: ${values[2].trim()}`, effectiveFrom, effectiveTo: null,
    };
    await told(ctx, () => (changes ? mx.command('nutrition', 'POST', `nutrition/orders/${seg(str(r.orderId))}/amend`, { expectedVersion: int(r.orderVersion), reason: `${say('New diet order|Nouveau régime', ctx)}: ${values[1]}`, content }, key)
      : mx.command('nutrition', 'POST', 'nutrition/orders', content, key)));
    return sent('Recorded. It waits for approval.|Enregistré. En attente d’approbation.');
  },
};
/** Whoever wrote the order may approve it too, unless the hospital asks for two people (diet_order_people). */
const approveDiet: FormWire & When = {
  // The list line above the form names the allergies; approving confirms the ones read there.
  title: 'Approve the diet|Approuver le régime', submitLabel: 'Approve|Approuver', fields: [],
  when: (row) => str(rawOf(row).orderStatus) === 'PRESCRIBED' && !rawOf(row).needsOther,
  async submit({ row, key, ctx }) {
    const r = rawOf(row);
    await told(ctx, () => mx.command('nutrition', 'POST', `nutrition/orders/${seg(str(r.orderId))}/approve`, { expectedVersion: int(r.orderVersion), ...(inWords(r).length ? { confirmedAllergyVersion: int(r.allergyWordsVersion) } : {}) }, key));
    return sent('Diet approved. It is in force now.|Régime approuvé. Il est en vigueur.');
  },
};
/** "Cancel" ends an order at every step; "revoke" would ask for a further right. */
const stopDiet: FormWire & When = {
  when: (row) => !!rawOf(row).orderId && !['CANCELLED', 'REVOKED', 'EXPIRED', 'SUPERSEDED'].includes(str(rawOf(row).orderStatus)),
  async submit({ values, row, key, ctx }) {
    const r = rawOf(row);
    await told(ctx, () => mx.command('nutrition', 'POST', `nutrition/orders/${seg(str(r.orderId))}/cancel`, { expectedVersion: int(r.orderVersion), reason: values[0].trim().slice(0, 300) }, key));
    return sent('Diet order stopped.|Régime arrêté.');
  },
};
const dietSheet = { ...doc(async (_ctx, row) => ({ facts: [['Patient|Patient', row?.title], ['Ward and bed|Service et lit', row?.sub], ...(row?.facts ?? [])] })), when: (row: WireRow) => !!rawOf(row).orderId };

// ---------------------------------------------------------------- medication round

async function doseRows(ctx: Ctx): Promise<WireRow[]> {
  const [w, stays] = await Promise.all([getWorklist(0, 100), quiet(getWardPatients(), [])]), who = await people(w.items.map((d) => d.patientId), ctx), bed = new Map(stays.map((a) => [a.patientId, a]));
  return w.items.map((d) => {
    const a = bed.get(d.patientId.toLowerCase());
    return {
      id: d.doseId, title: who(d.patientId).name, sub: join(showTime(d.scheduledAt, ctx.lang), d.medicationDisplay, a?.bed && `${say('Bed|Lit', ctx)} ${a.bed.label}`), status: d.overdue ? { label: 'Late|En retard', tone: 'bad' as const } : { label: 'Due|À donner', tone: 'warn' as const },
      facts: [['Medicine|Médicament', d.medicationDisplay], ['Time|Heure', showDateTime(d.scheduledAt, ctx.lang)], ['Ward|Service', a?.ward?.name], ['Bed|Lit', a?.bed?.label]], raw: { ...d, encounterId: a?.id ?? '' },
    };
  });
}
// The bedside screen checks the wristband, the dose and the witness step by step; it is opened on the patient.
const atBedside = opens((row) => { const r = rawOf(row); return r.encounterId ? `/(staff)/ward/${encodeURIComponent(str(r.encounterId))}?patient=${encodeURIComponent(str(r.patientId))}` : '/(staff)/mar-worklist'; });

const THEATRE_NOW: ScreenWire = {
  list: { load: async (ctx) => caseRows((await Promise.all([listCases({ state: 'IN_PROCEDURE' }), listCases({ state: 'RECOVERY' })])).flat(), ctx), empty: 'Nobody is in theatre now.|Personne n’est au bloc en ce moment.' },
  rowActions: {
    'Time out': theCase('PRE_OP_VERIFIED', 'IN_PROCEDURE'), 'Sign out': theCase('IN_PROCEDURE'), 'Operation note': theCase('IN_PROCEDURE', 'RECOVERY'), 'Recovery check': recovery('IN_PROCEDURE', 'RECOVERY'),
    'Send to the ward': sendToWard, 'Consent form': consentPaper, 'Open full profile|Ouvrir le dossier complet': profile,
  },
};
export const theatreNow = () => listCases({ state: 'IN_PROCEDURE' });

export const WARD: ScreenMap = {
  'w-inpatients': inpatientButtons,
  'ward_nurse:w-inpatients': { ...inpatientButtons, actions: { 'Tell the doctor': tellDoctor, 'Give a bed|Donner un lit': giveABed }, rowActions: { 'Ward round note': nurseNote, 'Report a death to the doctor': reportDeath, 'Move to another bed': moveBed, 'Print ward round sheet': roundSheet, 'Open full profile|Ouvrir le dossier complet': profile } },
  'w-ward-round': {
    list: { load: myRound, empty: 'You have no patient in a bed.|Vous n’avez pas de patient hospitalisé.' },
    rowActions: { 'Open full profile': profile, 'Discharge letter': dischargeLetter, 'Ward round sheet': roundSheet, 'Record the round': recordRound, 'Write care plan': carePlan },
  },
  'w-ward-beds': {
    list: { load: bedRows, empty: 'No ward is set up yet.|Aucun service n’est encore configuré.' },
    actions: { 'Admit or transfer': admitOrTransfer, 'Theatre list': theatreList, 'Death record': paper }, rowActions: { 'Admit to this ward': admitHere },
  },
  'w-mat-admissions': {
    list: { load: admissionRows, empty: 'Nobody is waiting for or in a maternity bed.|Personne n’attend ni n’occupe un lit de maternité.' },
    actions: {
      'Admit or give a bed': { ...giveABed, fields: [{ ...giveABed.fields[0], l: 'Mother|Mère' }, giveABed.fields[1], ISOLATION_FIELD] } satisfies FormWire,
      Transfer: {
        fields: [
          { l: 'Mother|Mère', ty: 'select', req: true, options: async (ctx) => { const a = await getWardPatients(), here = a.filter((x) => maternityWard(x.ward?.name)), who = await people(here.map((x) => x.patientId), ctx); return here.map((x) => ({ value: x.id, label: join(who(x.patientId).name, x.ward?.name, x.bed?.label) })); } },
          { l: 'To|Vers', ty: 'select', req: true, options: freeBeds }, { l: 'Why|Motif', ty: 'select', req: true, o: ['Needs another ward|Doit changer de service', 'Change of bed only|Changement de lit seulement'] },
        ],
        submit: (a) => moveBed.submit({ ...a, values: { 0: a.values[1], 1: a.values[2] }, row: { id: a.values[0], title: '', raw: { encounterId: a.values[0] } } }),
      } satisfies FormWire,
      'Assign staff to beds': missing(),
      'Print admission register': paper,
      'Print daily census': doc(async (ctx) => {
        const w = (await wards()).filter((x) => maternityWard(wardName(x))), asked = await quiet(maternityRequests(), []), sum = (k: string) => String(w.reduce((n, x) => n + int(x[k]), 0));
        return { facts: [['Date|Date', showDate(hospitalToday(), ctx.lang)]], lines: [[say('Beds in use|Lits en service', ctx), sum('bedsInService')], [say('Taken|Occupés', ctx), sum('occupied')], [say('Free|Libres', ctx), sum('free')], [say('Waiting for a bed|En attente d’un lit', ctx), String(asked.length)]] };
      }),
    },
    rowActions: { 'Move to another bed|Changer de lit': { ...moveBed, title: 'Move to another bed|Changer de lit', when: (row) => !!rawOf(row).bed }, 'Open full profile|Ouvrir le dossier complet': profile },
  },
  'w-theatre-today': {
    list: { load: async (ctx) => caseRows((await theatreDay(ctx)).all, ctx), empty: 'No operation is planned today.|Aucune intervention n’est prévue aujourd’hui.' },
    rowActions: { 'Open full profile': profile, 'Consent form': consentPaper, 'Operation and anaesthesia record': { ...operationRecord, when: caseIn('IN_PROCEDURE', 'RECOVERY', 'COMPLETED') }, 'Pre-theatre checklist': beforeTheatre, 'Sign in': theCase('BOOKED', 'PRE_OP_VERIFIED') },
  },
  'w-in-theatre-now': THEATRE_NOW,
  'w-blood-transfusion': {
    list: { load: unitRows, empty: 'No blood unit is at a bedside.|Aucune poche de sang n’est au chevet.' },
    rowActions: {
      'Open full profile': profile, 'Report a reaction': reaction, 'Bedside check': unitScreen('ISSUED'), 'Start transfusion': unitScreen('ISSUED'), 'Record observations': unitScreen('ADMINISTERED'), 'Complete|Terminer': unitScreen('ADMINISTERED'), 'Transfusion record': transfusionPaper,
    },
  },
  'w-diet-orders': {
    list: { load: dietRows, empty: 'No patient is in a bed.|Aucun patient hospitalisé.' }, actions: { 'New diet order': newDiet },
    rowActions: { 'Open full profile': profile, Prescription: paper, 'Medication chart': paper, 'Diet sheet and tray label': dietSheet, 'Approve|Approuver': approveDiet, 'Stop the order': stopDiet },
  },
  'w-medication-round': {
    list: { load: doseRows, empty: 'No medicine is due now.|Aucun médicament à donner maintenant.' },
    actions: { 'Tell the doctor': tellDoctor, 'Ask pharmacy': missing(), 'Print controlled drug register': paper },
    rowActions: { 'Give dose': atBedside, 'Give with witness': atBedside, 'Not given': atBedside, 'Open full profile|Ouvrir le dossier complet': profile },
  },
};

