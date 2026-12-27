/** Emergency: waiting casualties, resuscitation, triage, patients, observation beds, mass casualty. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { casualtyBoard, KIND_TEXT, KINDS, LEVEL_TEXT, sexText, statusChange, statusGet, TAG_TEXT, DISPOSITION_TEXT, type EmergencyKind, type EmergencyLevel } from '../../../emergency/api';
import { getStaffDirectory } from '../../../ward/api';
import type { Bi } from '../../spec';
import { doc, int, missing, people, profile, rawOf, rows, say, sent, str, words, type Raw } from '../doctor/common';
import { recordNo } from '../shared/common';
import type { Ctx, Figure, FormWire, HomeWire, Option, ScreenMap, Tone, Values, WireField, WireRow } from '../types';
import { join, num, showDateTime, showTime, stepKey } from '../util';
import { VITAL_LIMITS as LIMIT } from '../../../triage/vitalLimits';
import { arrivedAt, asked, assess, hourOrDay, orNone, pair, post, pressure, pressureProblem, queue, ranges, readingName, readings, readingValue, refused, T, YES_NO } from './common';
import { BEFORE, caseOf, caseRows, priorityOptions, sendToDoctor, signedOnes, startTriage, statusOf, triageList, VITALS_PAGE } from './nurse';
import { incidentReport, RESULT, resuscitationRecord } from './papers';
import { lines } from './ward';

const E = `${T}/emergency`;
const board = () => mx.get<Raw>('clinical', `${E}/board`).then((r) => rows(r.cases));
const resuscitations = () => mx.get<Raw>('clinical', `${E}/resuscitations`).then((r) => rows(r.resuscitations));
const preAlerts = () => mx.get<Raw>('clinical', `${E}/pre-alerts`).then((r) => rows(r.preAlerts));
/** One line in the emergency file of a patient. */
const event = (ctx: Ctx, c: { patientId: string; caseId: string }, kind: string, body: Raw, key: string) =>
  post(ctx, `${E}/cases/${seg(c.caseId)}/events`, { commandId: key, patientId: c.patientId, kind, ...body }, key);

// ---------------------------------------------------------------- who is here

type Here = Raw & { board?: Raw };
/** Emergency arrivals from the triage queue, with what the emergency board knows of them. */
async function here(): Promise<Here[]> {
  const [q, b, signed] = await Promise.all([queue(), orNone(board(), []), signedOnes()]), of = new Map(b.map((x) => [str(x.caseId), x]));
  // A departure somebody has confirmed is over, even while its triage case stays open.
  const open: Here[] = q.filter((x) => (x.emergency || of.has(str(x.caseId))) && !of.get(str(x.caseId))?.outcomeConfirmedAt).map((x) => ({ ...x, board: of.get(str(x.caseId)) }));
  const seen = new Set(open.map((x) => str(x.caseId)));
  return [...open, ...b.filter((x) => !seen.has(str(x.caseId)) && !x.outcomeConfirmedAt).map((x): Here => ({ ...signed.find((s) => str(s.caseId) === str(x.caseId)), caseId: x.caseId, patientId: x.patientId, board: x }))];
}
/** Arrivals of a triage list without those whose way out of the department is already recorded: the triage case itself stays open. */
const stillHere = async (list: Raw[]): Promise<Raw[]> => {
  const gone = new Set((await orNone(board(), [])).filter((x) => x.outcome).map((x) => str(x.caseId)));
  return list.filter((x) => !gone.has(str(x.caseId)));
};
const OUT: Record<string, Bi> = {
  DISCHARGED: 'Home|Domicile', ADMITTED: 'Admitted|Hospitalisé', TRANSFERRED: 'Other hospital|Autre hôpital', DECEASED: 'Died|Décédé', DEAD_ON_ARRIVAL: 'Dead on arrival|Décédé à l’arrivée',
  LEFT_AGAINST_ADVICE: 'Left against advice|Sorti contre avis', LEFT_UNSEEN: 'Left before being seen|Parti sans être vu', ABSCONDED: 'Left without telling|Parti sans prévenir',
};
const stateOf = (x: Here): { label: Bi; tone: Tone; tag: string } => {
  const b = x.board;
  if (b?.outcome) return { label: OUT[str(b.outcome)] ?? 'Leaving|Sortie', tone: 'plain', tag: 'Leaving' };
  if (b?.stage === 'LEAVING') return { label: 'Leaving|Sortie', tone: 'plain', tag: 'Leaving' };
  if (b?.stage === 'OBSERVATION') return { label: 'Observation|Surveillance', tone: 'info', tag: 'Treatment' };
  if (b?.stage === 'TREATMENT') return { label: 'Treatment|En soins', tone: 'info', tag: 'Treatment' };
  const s = str(x.stage);
  return { ...statusOf(s), tag: BEFORE.includes(s) || s === 'ASSESSED' ? 'To triage' : 'For doctor' };
};
async function patients(ctx: Ctx): Promise<WireRow[]> {
  const list = await here(), who = await people(list.map((x) => x.patientId), ctx);
  return list.map((x): WireRow => {
    const s = stateOf(x), b = x.board, due = str(b?.reviewDueAt);
    return { id: str(x.caseId), title: who(x.patientId).name, raw: x, tags: [s.tag], status: { label: s.label, tone: s.tone },
      sub: join(who(x.patientId).line, arrivedAt(str(x.arrivedAt), ctx), str(b?.observationBed) && words(b?.observationBed), str(x.visitReason)),
      facts: [['Record number|N° de dossier', recordNo(str(x.patientId).toLowerCase())], ['Age and sex|Âge et sexe', who(x.patientId).line], ['Arrived|Arrivée', showDateTime(str(x.arrivedAt), ctx.lang)], ['Reason for visit|Motif', str(x.visitReason)], ['Bed|Lit', words(b?.observationBed)], ['Next review|Prochaine revue', showDateTime(due, ctx.lang)]] };
  });
}
/** Announced by phone and not here yet: no patient, so nothing but the announcement can be opened. */
const expected = async (ctx: Ctx): Promise<WireRow[]> => (await orNone(preAlerts(), [])).filter((x) => !x.outcome).map((x): WireRow => ({
  id: str(x.alertId), title: str(x.what).length > 90 ? `${str(x.what).slice(0, 89)}…` : str(x.what), sub: join(str(x.from), `${say('expected|attendu', ctx)} ${hourOrDay(str(x.expectedAt), ctx)}`), raw: { expected: true }, status: { label: 'Expected|Attendu', tone: 'warn' },
  facts: [['What is coming|Ce qui arrive', str(x.what)], ['Who called|Qui a appelé', str(x.from)], ['Expected|Attendu', showDateTime(str(x.expectedAt), ctx.lang)]],
}));
/** Value "patient~case". */
const inDepartment = async (ctx: Ctx): Promise<Option[]> => (await patients(ctx)).filter((r) => !(rawOf(r) as Here).board?.outcome).map((r) => ({ value: `${str(rawOf(r).patientId)}~${r.id}`, label: join(r.title, r.sub) }));
const picked = (v: string) => { const [patientId, caseId] = pair(v); return { patientId, caseId }; };

const CAME: Record<string, string> = { Walked: 'WALK_IN', Family: 'PRIVATE_VEHICLE', Ambulance: 'AMBULANCE', Police: 'POLICE' };
const CAME_WORD: Record<string, Bi> = { Walked: 'Walked|À pied', Family: 'Family|Famille', Ambulance: 'Ambulance', Police: 'Police', REFERRAL: 'Referred|Orienté', TRANSFER: 'From another hospital|D’un autre hôpital', APPOINTMENT: 'Appointment|Rendez-vous', OTHER: 'Other|Autre' };
/** What the hospital set for its emergency department; null when it cannot be read, and then the drawn choices are offered. */
const settings = () => mx.get<Raw>('clinical', `${E}/settings`).then((r) => (r.settings ?? null) as Raw | null, () => null);
/** The ways of arriving the hospital uses (setting emergency.arrival_modes), as on the web. One it added itself is shown as it wrote it. */
const cameOptions = async (ctx: Ctx): Promise<Option[]> => {
  const set = (await settings())?.arrivalModes, all = Object.keys(CAME_WORD);
  const known = new Set(all.map((k) => CAME[k] ?? k));
  const chosen = Array.isArray(set) ? [...all.filter((k) => set.includes(CAME[k] ?? k)), ...set.filter((k): k is string => typeof k === 'string' && !known.has(k))] : [];
  return (chosen.length ? chosen : Object.keys(CAME)).map((k) => ({ value: k, label: CAME_WORD[k] ? say(CAME_WORD[k], ctx) : k }));
};
const CAME_BY: Record<string, Bi> = { PRIVATE_VEHICLE: 'Family|Famille', POLICE: 'Police' };
/** Opens the file of someone who has just arrived, then writes why they came in it. */
async function arrive(ctx: Ctx, key: string, a: { name: string; sex: string; age?: string; came: string; what: string }) {
  const intake = (came: string) => post(ctx, `${T}/emergency-intake`, { commandId: key, arrivalMode: came, language: ctx.lang, birthInformation: a.age ? 'ESTIMATED_AGE' : 'UNKNOWN', ...(a.name ? { legalName: a.name } : {}),
    ...(a.age ? { estimatedAgeYears: Math.round(num(a.age)!) } : {}), ...(a.sex ? { sex: a.sex.toLowerCase() } : {}) }, key);
  let what = a.what;
  const r = await intake(a.came).catch((e: unknown) => {
    // An older service knows only walked in, ambulance and referred. Its refusal recorded nothing: how they came goes in the note.
    if (!(e instanceof ApiError) || e.status !== 400 || ['WALK_IN', 'AMBULANCE'].includes(a.came)) throw e;
    const by: Bi | undefined = CAME_BY[a.came] ?? (['REFERRAL', 'WALK_IN', 'OTHER'].includes(a.came) ? undefined : a.came as Bi);
    if (by) what = `${say('Came by|Venu avec', ctx)}: ${say(by, ctx)}. ${a.what}`;
    return intake('WALK_IN');
  });
  try { await event(ctx, { patientId: str(r.patientId), caseId: str(r.caseId) }, 'CARE_NOTE', { note: what.slice(0, 2000) }, stepKey(key, 1)); } catch (e) {
    if (!(e instanceof ApiError) || !refused(e.status)) throw e;
    // The person is registered; only the note was refused. Sending the form again would register them twice.
    return sent('The arrival is registered, but why they came was not saved. Write it at triage.|L’arrivée est enregistrée, mais pas le motif. Notez-le au triage.');
  }
  return sent('The arrival is registered. Triage can start.|L’arrivée est enregistrée. Le triage peut commencer.');
}
const SEX: WireField = { l: 'Sex|Sexe', ty: 'select', o: ['Female|Féminin', 'Male|Masculin'], hint: 'Leave empty if not known yet.|Laissez vide si inconnu.' };
const newCasualty: FormWire = {
  fields: [{ l: 'Name, if known|Nom, s’il est connu', ty: 'text' }, SEX, { l: 'What happened|Ce qui s’est passé', ty: 'textarea', req: true }],
  submit: ({ values: v, key, ctx }) => arrive(ctx, key, { name: v[0], sex: v[1], came: 'OTHER', what: v[2] }),
};
const age = (v: Values, i: number): Bi[] => ranges(v, [[i, 'Age|Âge', 0, 120]]);
const registerArrival: FormWire = {
  fields: [{ l: 'Name, if known|Nom, s’il est connu', ty: 'text' }, SEX, { l: 'Age, about|Âge approximatif', ty: 'number' }, { l: 'Came by|Venu avec', ty: 'select', req: true, options: cameOptions }, { l: 'Main problem|Problème principal', ty: 'textarea', req: true }],
  check: (v) => age(v, 2),
  submit: ({ values: v, key, ctx }) => arrive(ctx, key, { name: v[0], sex: v[1], age: v[2], came: CAME[v[3]] ?? v[3], what: v[4] }),
};

const AWAKE: Record<string, string> = { Alert: 'A', Voice: 'V', Pain: 'P', 'No response': 'U' };
const assessNow: FormWire = {
  // The category belongs to the doctor at most hospitals: it is asked only of a person who may give it (`mayRank`, from initial).
  initial: async (ctx): Promise<Values> => ((await orNone(priorityOptions(ctx), [])).length ? { mayRank: 'yes' } : {}),
  fields: [
    { l: 'Category|Catégorie', ty: 'select', req: true, options: priorityOptions, when: (v) => v.mayRank === 'yes' }, { l: 'BP top (mmHg)|TA systolique (mmHg)', ty: 'number', req: true }, { l: 'Pulse (per minute)|Pouls (/min)', ty: 'number', req: true },
    { l: 'Breathing (per minute)|Respiration (/min)', ty: 'number', req: true }, { l: 'SpO₂ (%)|SpO₂ (%)', ty: 'number', req: true }, { l: 'SpO₂ taken on|SpO₂ mesurée sous', ty: 'select', req: true, o: ['Room air|Air ambiant', 'Oxygen|Oxygène'] },
    { l: 'Conscious|Conscience', ty: 'select', req: true, o: ['Alert|Alerte', 'Voice|Réagit à la voix', 'Pain|Réagit à la douleur', 'No response|Aucune réponse'] }, { l: 'I sign this assessment|Je signe cette évaluation', ty: 'checkbox', req: true },
  ],
  check: (v) => ranges(v, [[1, 'BP top|TA systolique', ...LIMIT.bp_sys], [2, 'Pulse|Pouls', ...LIMIT.pulse], [3, 'Breathing|Respiration', ...LIMIT.rr], [4, 'SpO₂', ...LIMIT.spo2]]),
  submit: async ({ values: v, row, key, ctx }) => {
    await assess(ctx, caseOf(row), key, { sign: true, ...(v[0] ? { priority: { code: v[0] } } : {}),
      readings: readings({ BP_SYSTOLIC: v[1], HEART_RATE: v[2], RESPIRATORY_RATE: v[3], [v[5] === 'Oxygen' ? 'SPO2_ON_OXYGEN' : 'SPO2_ROOM_AIR']: v[4], AVPU: AWAKE[v[6]] }) });
    return sent(v[0] ? 'Assessed. The category is set.|Évalué. La catégorie est donnée.' : 'Assessed and signed. The doctor gives the category.|Évalué et signé. Le médecin donne la catégorie.');
  },
};

// ---------------------------------------------------------------- triage

const caseCommand = (ctx: Ctx, row: WireRow | null, key: string, action: string, extra: Raw) => {
  const c = caseOf(row);
  return post(ctx, `${T}/patients/${seg(c.patientId)}/cases/${seg(c.caseId)}/commands`, { commandId: key, expectedRevision: int(rawOf(row).revision), action, ...extra }, key);
};
const WHY: WireField = { l: 'Reason|Motif', ty: 'textarea', req: true };
const setPriority: FormWire = {
  fields: [{ l: 'Priority|Priorité', ty: 'select', req: true, options: priorityOptions }, WHY],
  check: (v, _c, row) => (v[0] && v[0] === str(rawOf(row).priorityCode) ? ['The patient already has this priority.|Le patient a déjà cette priorité.'] : []),
  submit: async ({ values: v, row, key, ctx }) => {
    await caseCommand(ctx, row, key, str(rawOf(row).stage) === 'ASSESSED' ? 'CLINICIAN_PRIORITY_SET' : 'CLINICIAN_PRIORITY_REVISED', { text: v[0], rationale: v[1].slice(0, 500) });
    return sent('Priority set.|Priorité donnée.');
  },
};
/** One time for the readings of one entry: a repeat must say exactly the same thing. */
const againAt = new Map<string, string>();
const triageAgain: FormWire = {
  note: 'You examine the patient again now. Fill only what you measured; the first triage is kept.|Vous réexaminez le patient maintenant. Ne remplissez que ce que vous avez mesuré ; le premier triage est conservé.',
  fields: [
    { l: 'Priority|Priorité', ty: 'select', req: true, options: priorityOptions }, WHY,
    { l: 'Temperature (°C)|Température (°C)', ty: 'number' }, { l: 'BP top (mmHg)|TA systolique (mmHg)', ty: 'number' }, { l: 'BP bottom (mmHg)|TA diastolique (mmHg)', ty: 'number' }, { l: 'Pulse (per minute)|Pouls (/min)', ty: 'number' },
    { l: 'Breathing (per minute)|Respiration (/min)', ty: 'number' }, { l: 'SpO₂ (%)|SpO₂ (%)', ty: 'number' }, { l: 'SpO₂ taken on|SpO₂ mesurée sous', ty: 'select', req: true, o: ['Room air|Air ambiant', 'Oxygen|Oxygène'], when: (v) => !!v[7]?.trim() },
  ],
  initial: (_c, row): Values => (rawOf(row).priorityCode ? { 0: str(rawOf(row).priorityCode) } : {}),
  check: (v) => [...ranges(v, [[2, 'Temperature|Température', ...LIMIT.temp], [3, 'BP top|TA systolique', ...LIMIT.bp_sys], [4, 'BP bottom|TA diastolique', ...LIMIT.bp_dia], [5, 'Pulse|Pouls', ...LIMIT.pulse], [6, 'Breathing|Respiration', ...LIMIT.rr], [7, 'SpO₂', ...LIMIT.spo2]]),
    ...(v[3] && v[4] && num(v[3])! <= num(v[4])! ? ['The top blood pressure must be higher than the bottom one.|La systolique doit être plus haute que la diastolique.' as Bi] : [])],
  submit: async ({ values: v, row, key, ctx }) => {
    const c = caseOf(row), had = str(rawOf(row).priorityCode), at = againAt.get(key) ?? new Date().toISOString();
    againAt.set(key, at);
    let rev = int(rawOf(row).revision);
    // Every step keeps its key and its revision, so the same entry sent again after a lost answer records nothing twice.
    const step = async (n: number, action: string, extra: Raw = {}) => {
      const id = stepKey(key, n);
      rev = int((await post(ctx, `${T}/patients/${seg(c.patientId)}/cases/${seg(c.caseId)}/commands`, { commandId: id, expectedRevision: rev, action, ...extra }, id)).revision);
    };
    // Already asked for or started (409, or the revision has moved on): the open one is continued; a really old page is refused at the next step.
    const orOpen = (p: Promise<void>) => p.catch((e: unknown) => { if (!(e instanceof ApiError) || (e.status !== 409 && e.status !== 412)) throw e; });
    const why = v[1].trim(), list = readings({ BODY_TEMPERATURE: v[2], BP_SYSTOLIC: v[3], BP_DIASTOLIC: v[4], HEART_RATE: v[5], RESPIRATORY_RATE: v[6], [v[8] === 'Oxygen' ? 'SPO2_ON_OXYGEN' : 'SPO2_ROOM_AIR']: v[7] });
    await orOpen(step(40, 'REASSESSMENT_REQUESTED', { rationale: why.slice(0, 500) }));
    await orOpen(step(41, 'REASSESSMENT_STARTED'));
    for (const [i, r] of list.entries()) await step(50 + i, 'OBSERVATION_RECORD', { observation: { id: stepKey(key, 1050 + i), code: r.code, value: r.value, unit: r.unit, takenAt: at } });
    await step(42, 'REASSESSMENT_DOCUMENTED', { text: join(why, ...list.map((r) => `${say(readingName(r.code), ctx)} ${readingValue(r, ctx)}`)).slice(0, 2000) });
    await step(43, 'REASSESSMENT_COMPLETED');
    if (v[0] !== had) await step(44, had ? 'CLINICIAN_PRIORITY_REVISED' : 'CLINICIAN_PRIORITY_SET', { text: v[0], rationale: why.slice(0, 500) });
    return sent('New triage saved.|Nouveau triage enregistré.');
  },
};
const stageIn = (...s: string[]) => (row: WireRow) => s.includes(str(rawOf(row).stage));

// ---------------------------------------------------------------- resuscitation

const isRunning = (row: WireRow) => !!rawOf(row).running;
async function resus(ctx: Ctx): Promise<WireRow[]> {
  const list = await resuscitations(), [who, staff] = await Promise.all([people(list.map((x) => x.patientId), ctx), orNone(getStaffDirectory(), [])]);
  return list.map((x): WireRow => {
    const leader = staff.find((s) => s.userRef?.toLowerCase() === str(x.leaderStaffId).toLowerCase())?.displayName;
    return { id: str(x.episodeId), title: who(x.patientId).name, sub: join(who(x.patientId).line, `${say('since|depuis', ctx)} ${hourOrDay(str(x.startedAt), ctx)}`, leader), raw: x,
      status: x.running ? { label: 'In progress|En cours', tone: 'bad' } : { label: RESULT[str(x.result)] ?? 'Ended|Terminée', tone: 'plain' },
      facts: [['Record number|N° de dossier', recordNo(str(x.patientId).toLowerCase())], ['Started|Début', showDateTime(str(x.startedAt), ctx.lang)], ['Led by|Dirigée par', leader], ['Ended|Fin', showDateTime(str(x.endedAt), ctx.lang)], ['What was done|Ce qui a été fait', rows(x.entries).map((e) => join(showTime(str(e.at), ctx.lang), str(e.note))).join('\n')]] };
  });
}
const DONE: Record<string, string> = { 'Airway opened': 'AIRWAY', Oxygen: 'BREATHING', 'IV line': 'CIRCULATION', Fluids: 'CIRCULATION', CPR: 'CIRCULATION', Defibrillation: 'CIRCULATION', Medicine: 'MEDICINE_GIVEN', 'Bleeding controlled': 'CIRCULATION' };
const DID: Bi[] = ['Airway opened|Voies aériennes libérées', 'Oxygen|Oxygène', 'IV line|Voie veineuse', 'Fluids|Remplissage', 'CPR|Massage cardiaque', 'Defibrillation|Défibrillation', 'Medicine|Médicament', 'Bleeding controlled|Hémorragie contrôlée'];
const intervention: FormWire = {
  fields: [{ l: 'What was done|Ce qui a été fait', ty: 'select', req: true, o: DID }, { l: 'Detail and dose|Détail et dose', ty: 'text', req: true }, { l: 'Time|Heure', ty: 'time', req: true }],
  initial: (): Values => ({ 2: showTime(new Date().toISOString(), 'en') }),
  submit: async ({ values: v, row, key, ctx }) => {
    const did = say(DID.find((d) => d.split('|')[0] === v[0]) ?? 'Other|Autre', ctx);
    await post(ctx, `${E}/files/${seg(str(rawOf(row).caseId))}/resuscitation/entries`, { commandId: key, kind: DONE[v[0]] ?? 'OTHER', note: `${v[2]} · ${did} · ${v[1]}`.slice(0, 1000) }, key);
    return sent('Recorded.|Enregistré.');
  },
};
const GOES: Record<string, [string, string]> = { 'Admit to a ward': ['ADMITTED', 'STABILISED'], Theatre: ['ADMITTED', 'TRANSFERRED_THEATRE_OR_ICU'], 'Another hospital': ['TRANSFERRED', 'STABILISED'], Home: ['DISCHARGED', 'STABILISED'], Died: ['DECEASED', 'DIED'] };
const decide: FormWire = {
  note: 'This closes the resuscitation and records where the patient goes.|Ceci termine la réanimation et enregistre la destination du patient.',
  submit: async ({ values: v, row, key, ctx }) => {
    const c = caseOf(row), [outcome, result] = GOES[v[0]];
    // Read again: a first send may have closed the resuscitation before the second step failed.
    const open = (await resuscitations()).find((x) => str(x.episodeId) === row!.id);
    if (open?.running) await post(ctx, `${E}/files/${seg(c.caseId)}/resuscitation/end`, { commandId: key, result }, key);
    await event(ctx, c, 'OUTCOME', { code: outcome, note: `${v[0] === 'Theatre' ? `${say('Theatre|Bloc', ctx)}. ` : ''}${v[1]}`.slice(0, 2000) }, stepKey(key, 1));
    return sent('Recorded.|Enregistré.');
  },
};
const startResus: FormWire = {
  title: 'Start a resuscitation|Démarrer une réanimation', submitLabel: 'Start|Démarrer',
  fields: [{ l: 'Patient', ty: 'select', req: true, options: inDepartment }, { l: 'Who leads|Qui dirige', ty: 'select', req: true, options: async () => (await getStaffDirectory()).map((s) => ({ value: s.userRef!, label: join(s.displayName, s.role) })) }],
  submit: async ({ values: v, key, ctx }) => {
    const c = picked(v[0]);
    await post(ctx, `${E}/files/${seg(c.caseId)}/resuscitation`, { commandId: key, patientId: c.patientId, leaderStaffId: v[1] }, key);
    return sent('Started. Record each thing done.|Démarrée. Notez chaque geste.');
  },
};

// ---------------------------------------------------------------- pre-alerts, leaving, observation

const preAlert: FormWire = {
  fields: [{ l: 'Who is calling|Qui appelle', ty: 'text', req: true }, { l: 'Expected in (minutes)|Attendu dans (minutes)', ty: 'number', req: true }, { l: 'What is coming|Ce qui arrive', ty: 'textarea', req: true }],
  check: (v) => ranges(v, [[1, 'Minutes', 1, 1440]]),
  submit: async ({ values: v, key, ctx }) => { await post(ctx, `${E}/pre-alerts`, { commandId: key, what: v[2], from: v[0], etaMinutes: Math.round(num(v[1])!) }, key); return sent('Pre-alert recorded.|Préalerte enregistrée.'); },
};
const LEAVES: Record<string, [string, Bi]> = { Home: ['DISCHARGED', 'Home|Domicile'], Ward: ['ADMITTED', 'Ward|Service'], Theatre: ['ADMITTED', 'Theatre|Bloc'], 'Another hospital': ['TRANSFERRED', 'Another hospital|Autre hôpital'], 'Left against advice': ['LEFT_AGAINST_ADVICE', 'Left against advice|Sorti contre avis'] };
const leaving: FormWire = {
  fields: [{ l: 'Patient', ty: 'select', req: true, options: inDepartment }, { l: 'Goes|Destination', ty: 'select', req: true, o: Object.values(LEAVES).map(([, l]) => l) }, { l: 'Instructions|Consignes', ty: 'textarea' }],
  submit: async ({ values: v, key, ctx }) => {
    const [code, l] = LEAVES[v[1]];
    await event(ctx, picked(v[0]), 'OUTCOME', { code, note: join(say(l, ctx), v[2]).slice(0, 2000) }, key);
    return sent('Recorded.|Enregistré.');
  },
};
const MINUTES: Record<string, number> = { 'In 15 minutes': 15, 'In 30 minutes': 30, 'In 1 hour': 60, 'In 2 hours': 120, 'In 4 hours': 240 };
const repeat: FormWire = {
  // The hospital's usual time to the next review is chosen already (setting emergency.observation_review_minutes).
  initial: async (): Promise<Values> => { const m = (await settings())?.observationReviewMinutes, at = Object.keys(MINUTES).find((k) => MINUTES[k] === m); return at ? { 5: at } : {}; },
  note: 'Fill only what you measured. The patient is then under observation until the next review.|Ne remplissez que ce que vous avez mesuré. Le patient est alors en surveillance jusqu’à la prochaine revue.',
  fields: [{ l: 'Patient', ty: 'select', req: true, options: inDepartment }, { l: 'Pulse (per minute)|Pouls (/min)', ty: 'number' }, { l: 'Blood pressure|Tension', ty: 'text', hint: 'For example 120/80|Par exemple 120/80' }, { l: 'SpO₂ (%)|SpO₂ (%)', ty: 'number' }, { l: 'Temperature (°C)|Température (°C)', ty: 'number' },
    { l: 'Next review|Prochaine revue', ty: 'select', req: true, o: ['In 15 minutes|Dans 15 minutes', 'In 30 minutes|Dans 30 minutes', 'In 1 hour|Dans 1 heure', 'In 2 hours|Dans 2 heures', 'In 4 hours|Dans 4 heures'] }],
  check: (v) => [...ranges(v, [[1, 'Pulse|Pouls', ...LIMIT.pulse], [3, 'SpO₂', ...LIMIT.spo2], [4, 'Temperature|Température', ...LIMIT.temp]]), ...pressureProblem(v[2]), ...([1, 2, 3, 4].some((i) => v[i]?.trim()) ? [] : ['Write at least one reading.|Saisissez au moins une mesure.' as Bi])],
  submit: async ({ values: v, key, ctx }) => {
    const bp = pressure(v[2]), note = join(v[1] && `${say('Pulse|Pouls', ctx)} ${v[1]} /min`, bp && `${say('BP|TA', ctx)} ${bp.join('/')} mmHg`, v[3] && `SpO₂ ${v[3]} %`, v[4] && `${say('Temp.|Temp.', ctx)} ${v[4]} °C`);
    const c = picked(v[0]), now = (await orNone(board(), [])).find((x) => str(x.caseId) === c.caseId);
    // The service plans the next review only for a patient who is under observation.
    if (now?.stage !== 'OBSERVATION') await event(ctx, c, 'STAGE', { code: 'OBSERVATION' }, stepKey(key, 1));
    await event(ctx, c, 'OBS_REVIEW', { note, dueMinutes: MINUTES[v[5]] }, key);
    return sent('Review saved.|Revue enregistrée.');
  },
};

// ---------------------------------------------------------------- mass casualty

const kindOptions = async (ctx: Ctx): Promise<Option[]> => KINDS.map((k) => ({ value: k, label: KIND_TEXT[ctx.lang][k] }));
async function declare(ctx: Ctx, key: string, level: EmergencyLevel, b: { kind: string; incident: string; location?: string; casualties?: string; reason: string }) {
  const now = await statusGet(), n = b.casualties ? num(b.casualties) : null;
  await asked(ctx, () => statusChange({ level, kind: b.kind as EmergencyKind, incident: b.incident.slice(0, 120), ...(b.location ? { location: b.location.slice(0, 120) } : {}), ...(n !== null ? { expectedCasualties: Math.round(n) } : {}), expectedVersion: now.version, reason: b.reason.slice(0, 300) }, key));
  return sent('Declared. It shows on the emergency status page. Call the people you need.|Déclaré. C’est affiché sur la page État d’urgence. Appelez les personnes nécessaires.');
}
const longEnough = (s: string): Bi[] => ((s ?? '').trim().length < 5 ? ['Say it in a few words (5 letters or more).|Dites-le en quelques mots (5 lettres ou plus).'] : []);
const KIND: WireField = { l: 'Kind|Type', ty: 'select', req: true, options: kindOptions };
const alertForm: FormWire = {
  fields: [KIND, { l: 'What happened|Ce qui s’est passé', ty: 'text', req: true }, { l: 'Where|Où', ty: 'text' }, { l: 'Casualties expected|Victimes attendues', ty: 'number' }],
  check: (v) => [...longEnough(v[1]), ...ranges(v, [[3, 'Casualties|Victimes', 0, 5000]])],
  submit: ({ values: v, key, ctx }) => declare(ctx, key, 'ALERT', { kind: v[0], incident: v[1], location: v[2], casualties: v[3], reason: v[1] }),
};
const massForm: FormWire = {
  note: 'The hospital’s system does not call in off-duty staff by itself. Use the staff directory.|Le système de l’hôpital n’appelle pas lui-même le personnel de repos. Utilisez l’annuaire.',
  fields: [KIND, { l: 'What happened|Ce qui s’est passé', ty: 'text', req: true }, { l: 'Reason|Motif', ty: 'textarea', req: true }, { l: 'Casualties expected|Victimes attendues', ty: 'number' }, { l: 'Confirm declaration|Confirmer la déclaration', ty: 'select', req: true, o: YES_NO }],
  check: (v) => [...longEnough(v[2]), ...ranges(v, [[3, 'Casualties|Victimes', 0, 5000]]), ...(v[4] === 'No' ? ['Choose Yes to declare.|Choisissez Oui pour déclarer.' as Bi] : [])],
  submit: ({ values: v, key, ctx }) => declare(ctx, key, 'MASS_CASUALTY', { kind: v[0], incident: v[1], casualties: v[3], reason: v[2].replace(/\s+/g, ' ') }),
};
async function massFigures(ctx: Ctx): Promise<Figure[]> {
  const s = await statusGet();
  return [{ label: 'Status now|État actuel', value: LEVEL_TEXT[ctx.lang][s.level], tone: s.level === 'NORMAL' ? 'ok' : 'bad' }, ...(s.expectedCasualties != null ? [{ label: 'Expected|Attendues' as Bi, value: String(s.expectedCasualties) }] : [])];
}
async function casualties(ctx: Ctx): Promise<WireRow[]> {
  const b = await casualtyBoard();
  return b.casualties.map((c): WireRow => ({ id: c.casualtyId, title: `${say('Tag|Étiquette', ctx)} ${c.tag}`, sub: join(sexText(c.sex, ctx.lang), c.estimatedAge != null && say(`about ${c.estimatedAge} years|environ ${c.estimatedAge} ans`, ctx), c.description), raw: c,
    status: { label: `${TAG_TEXT.en[c.triageTag]}|${TAG_TEXT.fr[c.triageTag]}`, tone: c.triageTag === 'IMMEDIATE' ? 'bad' : c.triageTag === 'DELAYED' ? 'warn' : c.triageTag === 'MINIMAL' ? 'ok' : 'plain' },
    facts: [['Where now|Où maintenant', DISPOSITION_TEXT[ctx.lang][c.disposition]], ['Arrived|Arrivée', showDateTime(c.registeredAt, ctx.lang)], ['Description', c.description]] }));
}

const waitingCasualty = (x: Raw) => !!x.emergency && BEFORE.includes(str(x.stage));
const observed = (x: Here) => !x.board?.outcome && (x.board?.stage === 'OBSERVATION' || !!x.board?.observationBed || !!x.board?.reviewDueAt);
export const EMERGENCY: ScreenMap = {
  'w-waiting-casualties': {
    list: { empty: 'No casualty is waiting.|Aucune victime n’attend.', load: async (ctx) => (await caseRows(await stillHere((await queue()).filter(waitingCasualty)), ctx)).map((r) => ({ ...r, status: statusOf(rawOf(r).stage) })) },
    actions: { 'New casualty': newCasualty }, rowActions: { 'Assess now': { ...assessNow, when: stageIn(...BEFORE) }, 'Open full profile|Ouvrir le dossier': profile, 'Resuscitation record': resuscitationRecord,
      'Wristband label': missing('A wristband carries a code to scan, which this phone cannot print yet. Print it on the hospital computer.|Un bracelet porte un code à scanner, que ce téléphone ne peut pas encore imprimer. Imprimez-le sur l’ordinateur de l’hôpital.'),
      'Transfer note': missing('This patient has no bed yet, so there is no transfer to print. Record where they go on the page “Emergency patients”.|Ce patient n’a pas encore de lit : il n’y a pas de transfert à imprimer. Notez sa destination à la page « Patients aux urgences ».') },
  },
  'w-resuscitation': {
    list: { load: resus, empty: 'No resuscitation today.|Aucune réanimation aujourd’hui.' }, actions: { 'Start a resuscitation|Démarrer une réanimation': startResus },
    rowActions: { 'Record intervention': { ...intervention, when: isRunning }, 'Decide where the patient goes': { ...decide, when: isRunning },
      'Resuscitation record': doc(async (ctx, row) => ({ facts: [['Patient', row?.title], ['Started|Début', showDateTime(str(rawOf(row).startedAt), ctx.lang)], ['Ended|Fin', showDateTime(str(rawOf(row).endedAt), ctx.lang)], ['Result|Résultat', RESULT[str(rawOf(row).result)] && say(RESULT[str(rawOf(row).result)], ctx)]],
        head: ['Time|Heure', 'What was done|Ce qui a été fait'], lines: rows(rawOf(row).entries).map((e) => [showTime(str(e.at), ctx.lang), str(e.note)]) })) },
  },
  'w-triage-queue': {
    list: { empty: 'Nobody is waiting for triage.|Personne n’attend le triage.', load: async (ctx) => caseRows(await stillHere(await triageList(ctx, (x) => !['HANDED_OVER', 'CLOSED'].includes(str(x.stage)))), ctx) },
    rowActions: { 'Start triage|Commencer le triage': startTriage, 'Set priority': { ...setPriority, when: stageIn('ASSESSED', 'PRIORITIZED', 'ASSIGNED') }, 'Triage again': { ...triageAgain, when: stageIn('ASSESSED', 'PRIORITIZED', 'ASSIGNED') }, 'Vital signs and triage|Constantes et triage': VITALS_PAGE, 'Send to doctor|Envoyer au médecin': sendToDoctor },
  },
  'w-er-patients': {
    list: { load: async (ctx) => { const [a, b] = await Promise.all([expected(ctx), patients(ctx)]); return [...a, ...b]; }, empty: 'No patient is in the emergency department.|Aucun patient aux urgences.' },
    actions: { 'Register arrival': registerArrival, 'Record a pre-alert': preAlert, 'Leaving the department': leaving }, rowActions: { 'Open full profile|Ouvrir le dossier': profile },
  },
  'w-er-observation': {
    list: { empty: 'No patient is under observation.|Aucun patient en surveillance.', load: async (ctx) => (await patients(ctx)).filter((r) => observed(rawOf(r) as Here)).map((r) => {
      const due = str((rawOf(r) as Here).board?.reviewDueAt), over = !!due && Date.parse(due) < Date.now();
      return { ...r, tags: undefined, status: due ? { label: over ? 'Review late|Revue en retard' : `Review at ${showTime(due, 'en')}|Revue à ${showTime(due, 'fr')}`, tone: over ? 'bad' as const : 'info' as const } : { label: 'No review planned|Aucune revue prévue', tone: 'warn' as const } };
    }) },
    actions: { 'Repeat observations': repeat }, rowActions: { 'Open full profile|Ouvrir le dossier': profile },
  },
  'w-er-mass': {
    list: { load: casualties, empty: 'No casualty is tagged for this incident.|Aucune victime étiquetée pour cet événement.' }, figures: massFigures,
    actions: { 'Declare incident alert': alertForm, 'Declare mass casualty': massForm, 'Print incident report': incidentReport,
      'Print casualty list': doc(async (ctx) => { const r = await casualties(ctx); return { facts: [['Casualties|Victimes', r.length]], head: ['Tag|Étiquette', 'Sex|Sexe', 'Priority|Priorité', 'Place|Lieu', 'Description'],
        lines: r.map((x) => { const c = x.raw as Awaited<ReturnType<typeof casualtyBoard>>['casualties'][number]; return [c.tag, sexText(c.sex, ctx.lang), say(x.status!.label, ctx), DISPOSITION_TEXT[ctx.lang][c.disposition], c.description ?? '']; }) }; }) },
  },
};
export const emergencyHome: HomeWire = () => lines([
  { label: 'Resuscitations in progress|Réanimations en cours', screen: 'w-resuscitation', tone: 'bad', count: async () => (await resuscitations()).filter((x) => x.running).length },
  { label: 'Casualties to assess|Victimes à évaluer', screen: 'w-waiting-casualties', tone: 'bad', count: async () => (await stillHere((await queue()).filter(waitingCasualty))).length },
  { label: 'Expected by ambulance|Attendus en ambulance', screen: 'w-er-patients', tone: 'warn', count: async () => (await preAlerts()).filter((x) => !x.outcome).length },
]);
