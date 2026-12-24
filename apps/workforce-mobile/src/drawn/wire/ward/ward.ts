/** Ward nurse: nursing round, vital signs due, medication round, doctor's orders, samples, witness, wards and beds. */
import { mx, seg } from '../../../medicuria/gateway';
import { ApiError } from '../../../api/client';
import { ACCESSION, orderDetail, rejectionReasons, testCatalogue, type LabOrderRow, type Specimen } from '../../../lab/api';
import { getDueDoses, getMyTasks, getStaffDirectory, getWardPatients, getWitnessRequests, getWorklist, NURSING_REASONS, witnessDose, type NursingTask, type WardAdmission, type WitnessRequest } from '../../../ward/api';
import { doseText, routeWords } from '../../../ward/routes';
import { en as wardEn, fr as wardFr } from '../../../ward/i18n';
import { freeBed, moveToBed, beds as bedsOfWard, wards as allWards, type Bed } from '../../../bedMove/api';
import type { Bi } from '../../spec';
import { recordNo } from '../shared/common';
import { doc, freeBeds, missing, onVisit, opens, people, profile, rawOf, rows, say, sent, str, visitOptions, wardOptions, words, type Raw } from '../doctor/common';
import { giveBed as reserveAndGive } from '../doctor/ward';
import type { Ctx, FormWire, HomeWire, Option, ScreenMap, ScreenWire, Tone, Values, WireField, WireRow } from '../types';
import { hospitalToday, join, showDateTime, showTime, stepKey } from '../util';
import { VITAL_LIMITS as LIMIT } from '../../../triage/vitalLimits';
import { asked, bedName, bedside, inpatientOptions, inpatients, orNone, pair, post, pressure, pressureProblem, ranges, readings, tellDoctor, todayAt, wardReadings, YES_NO } from './common';
import { unreadOf } from '../unread';

const now = () => Date.now();
const late = (iso: unknown) => !!str(iso) && Date.parse(str(iso)) < now();

// ---------------------------------------------------------------- checks due on the wards

type Check = { kind: string; source?: string; dueAt: string | null; reason?: string | null };
const CHECK: Record<string, Bi> = {
  VITALS: 'Vital signs|Constantes', PAIN: 'Pain|Douleur', OXYGEN: 'Oxygen|Oxygène', BLOOD_SUGAR: 'Blood sugar|Glycémie', FLUIDS: 'Fluids|Liquides', WOUND: 'Wound|Plaie',
  DRIP_LINE: 'Drip line|Perfusion', FALLS_SKIN: 'Falls and skin|Chutes et peau', INCIDENT: 'Incident', DOCTOR_REVIEW: 'Doctor’s review|Visite du médecin',
};
const checkName = (k: string): Bi => CHECK[k] ?? 'Other check|Autre contrôle';
async function checksOf(list: WardAdmission[]): Promise<Map<string, Check[]>> {
  const parts: string[][] = [];
  for (let i = 0; i < list.length; i += 50) parts.push(list.slice(i, i + 50).map((a) => a.id));
  const ask = (ids: string[]) => mx.get<Raw>('clinical', `clinical/nursing/ward-checks?encounters=${ids.join(',')}`);
  // The phone gateway may refuse a list of visits (400): then each visit is asked by itself.
  const got = (await Promise.all(parts.map((p) => ask(p).then((r) => [r], (e: unknown) => {
    if (p.length < 2 || !(e instanceof ApiError) || e.status !== 400) throw e;
    return Promise.all(p.map((id) => ask([id])));
  })))).flat();
  return new Map(got.flatMap((g) => rows(g.items)).map((x) => [str(x.encounterId).toLowerCase(), rows((x.wardChecks as Raw | null)?.checks) as unknown as Check[]]));
}
/** A check without a time is one of the ward's usual checks, due on every round. */
const isDue = (c: Check) => !c.dueAt || Date.parse(c.dueAt) <= now() + 3_600_000;

type Bedded = WardAdmission & { encounterId: string };
const bedded = (a: WardAdmission): Bedded => ({ ...a, encounterId: a.id });

const AWAKE: Record<string, string> = { Alert: 'A', 'New confusion': 'C', 'Responds to voice': 'V', 'Responds to pain': 'P', 'No response': 'U' };
const mine = (v: Values) => v.picked !== 'yes';
/** From a patient's record the patient is already known (`picked`); from the page they are chosen first. */
const recordReadings: FormWire = {
  note: 'Fill only what you measured.|Ne remplissez que ce que vous avez mesuré.',
  fields: [
    { l: 'Patient', ty: 'select', req: true, options: inpatientOptions, when: mine }, { l: 'Temperature (°C)|Température (°C)', ty: 'number' }, { l: 'Pulse (per minute)|Pouls (/min)', ty: 'number' },
    { l: 'Blood pressure|Tension', ty: 'text', hint: 'For example 120/80|Par exemple 120/80' }, { l: 'Breathing (per minute)|Respiration (/min)', ty: 'number' }, { l: 'SpO₂ (%)|SpO₂ (%)', ty: 'number' },
    { l: 'SpO₂ taken on|SpO₂ mesurée sous', ty: 'select', req: true, o: ['Room air|Air ambiant', 'Oxygen|Oxygène'], when: (v) => !!v[5]?.trim() }, { l: 'Pain (0–10)|Douleur (0–10)', ty: 'number' },
    { l: 'Consciousness|Conscience', ty: 'select', o: ['Alert|Alerte', 'New confusion|Confusion récente', 'Responds to voice|Réagit à la voix', 'Responds to pain|Réagit à la douleur', 'No response|Aucune réponse'] },
  ],
  initial: (_c, row): Values => (row ? { picked: 'yes' } : {}),
  check: (v) => [
    ...ranges(v, [[1, 'Temperature|Température', ...LIMIT.temp], [2, 'Pulse|Pouls', ...LIMIT.pulse], [4, 'Breathing|Respiration', ...LIMIT.rr], [5, 'SpO₂', ...LIMIT.spo2], [7, 'Pain|Douleur', ...LIMIT.pain]]), ...pressureProblem(v[3]),
    ...([1, 2, 3, 4, 5, 7, 8].some((i) => v[i]?.trim()) ? [] : ['Write at least one reading.|Saisissez au moins une mesure.']),
  ],
  submit: async ({ values: v, row, key, ctx }) => {
    const [p, e] = row ? [str(rawOf(row).patientId), str(rawOf(row).encounterId)] : pair(v[0]), bp = pressure(v[3]);
    await wardReadings(ctx, p, e, key, readings({ BODY_TEMPERATURE: v[1], HEART_RATE: v[2], BP_SYSTOLIC: bp?.[0], BP_DIASTOLIC: bp?.[1], RESPIRATORY_RATE: v[4],
      [v[6] === 'Oxygen' ? 'SPO2_ON_OXYGEN' : 'SPO2_ROOM_AIR']: v[5], PAIN_SCORE: v[7], CONSCIOUSNESS_AVPU: AWAKE[v[8]] }));
    return sent('Readings saved.|Mesures enregistrées.');
  },
};
const tellWard = tellDoctor(inpatientOptions);
const tellAbout = tellDoctor(async (_c, row) => (row ? [{ value: `${str(rawOf(row).patientId)}~${str(rawOf(row).encounterId)}`, label: row.title }] : []), (r) => `${str(r.patientId)}~${str(r.encounterId)}`);
const hasVisit = (row: WireRow) => !!rawOf(row).patientId && !!rawOf(row).encounterId;
const atBedside = { ...opens((row) => bedside(str(rawOf(row).patientId), str(rawOf(row).encounterId))), when: hasVisit };

async function vitalsDue(ctx: Ctx): Promise<WireRow[]> {
  const { list, who } = await inpatients(ctx), checks = await checksOf(list);
  return list.flatMap((a): (WireRow & { at: string })[] => {
    const c = (checks.get(a.id) ?? []).find((x) => x.kind === 'VITALS' && isDue(x));
    if (!c) return [];
    const over = late(c.dueAt);
    return [{ at: c.dueAt ?? '9', id: a.id, title: who(a.patientId).name, sub: join(bedName(a, ctx), who(a.patientId).line), raw: bedded(a), tags: [over ? 'Overdue' : 'Due'],
      status: over ? { label: 'Overdue|En retard', tone: 'bad' } : { label: 'Due|À prendre', tone: 'warn' },
      facts: [['Bed|Lit', bedName(a, ctx)], ['Due at|À prendre à', showDateTime(c.dueAt, ctx.lang) || say('At each round|À chaque tournée', ctx)], ['Why|Motif', c.reason]] }];
  }).sort((x, y) => x.at.localeCompare(y.at)).map(({ at: _at, ...r }) => r);
}

// ---------------------------------------------------------------- nursing round

const entry = (kind: string, title: Bi, fields: WireField[], answers: (v: Values, pick: (i: number, codes: string[]) => string) => Raw, check?: FormWire['check']): FormWire => ({
  title, fields, check,
  submit: async ({ values, row, key, ctx }) => {
    const pick = (i: number, codes: string[]) => codes[(fields[i].o ?? []).findIndex((o) => o.split('|')[0] === values[i])];
    // One time for one entry: a repeat must say exactly the same thing.
    const at = seen.get(key) ?? new Date().toISOString();
    seen.set(key, at);
    await post(ctx, `clinical/nursing/encounters/${seg(str(rawOf(row).encounterId))}/ward-check-entries`, { commandId: key, kind, recordedAt: at, answers: answers(values, pick) }, key);
    return sent('Check saved.|Contrôle enregistré.');
  },
});
const seen = new Map<string, string>();
const n = (v: string) => Number(v.replace(',', '.'));
const drip = entry('DRIP_LINE', 'Drip line|Perfusion', [
  { l: 'Where is the line?|Où est la perfusion ?', ty: 'select', req: true, o: ['Left hand|Main gauche', 'Right hand|Main droite', 'Left arm|Bras gauche', 'Right arm|Bras droit'] },
  { l: 'How does it look?|Aspect', ty: 'select', req: true, o: ['Healthy|Sain', 'Red|Rouge', 'Swollen|Gonflé', 'Painful|Douloureux', 'Leaking|Fuite'] },
  { l: 'Is it running?|Coule-t-elle ?', ty: 'select', req: true, o: YES_NO }, { l: 'What was done|Ce qui a été fait', ty: 'select', req: true, o: ['Nothing|Rien', 'Flushed|Rincée', 'Replaced|Remplacée', 'Removed|Retirée'] },
], (_v, pick) => ({ site: pick(0, ['LEFT_HAND', 'RIGHT_HAND', 'LEFT_ARM', 'RIGHT_ARM']), look: pick(1, ['HEALTHY', 'RED', 'SWOLLEN', 'PAINFUL', 'LEAKING']), running: pick(2, ['YES', 'NO']), action: pick(3, ['NONE', 'FLUSHED', 'REPLACED', 'REMOVED']) }));
const wound = entry('WOUND', 'Wound|Plaie', [
  { l: 'Where is the wound?|Où est la plaie ?', ty: 'text', req: true },
  { l: 'Kind|Type', ty: 'select', req: true, o: ['Surgical|Chirurgicale', 'Cut or injury|Coupure ou blessure', 'Burn|Brûlure', 'Pressure sore|Escarre', 'Ulcer|Ulcère'] },
  { l: 'Length (cm)|Longueur (cm)', ty: 'number', req: true }, { l: 'Width (cm)|Largeur (cm)', ty: 'number', req: true }, { l: 'Depth (cm)|Profondeur (cm)', ty: 'number' },
  { l: 'How does it look?|Aspect', ty: 'select', req: true, o: ['Clean, healing|Propre, en cicatrisation', 'Red and swollen|Rouge et gonflée', 'Yellow or green|Jaune ou verte', 'Black tissue|Tissu noir', 'Opened up|Rouverte'] },
  { l: 'Fluid|Écoulement', ty: 'select', req: true, o: ['None|Aucun', 'Clear|Clair', 'Bloody|Sanglant', 'Pus'] }, { l: 'Bad smell|Mauvaise odeur', ty: 'select', req: true, o: YES_NO },
  { l: 'Pain (0–10)|Douleur (0–10)', ty: 'number', req: true }, { l: 'Dressing used|Pansement utilisé', ty: 'text', req: true },
  { l: 'Next change|Prochain changement', ty: 'select', req: true, o: ['In 12 hours|Dans 12 heures', 'Tomorrow|Demain', 'In 2 days|Dans 2 jours', 'In 3 days|Dans 3 jours'] },
], (v, pick) => ({ site: v[0].slice(0, 80), kind: pick(1, ['SURGICAL', 'CUT_OR_INJURY', 'BURN', 'PRESSURE_SORE', 'ULCER']), length: n(v[2]), width: n(v[3]), ...(v[4] ? { depth: n(v[4]) } : {}),
  look: pick(5, ['CLEAN_HEALING', 'RED_SWOLLEN', 'YELLOW_GREEN', 'BLACK_TISSUE', 'OPENED_UP']), exudate: pick(6, ['NONE', 'CLEAR', 'BLOODY', 'PUS']), smell: pick(7, ['YES', 'NO']), pain: n(v[8]), dressing: v[9].slice(0, 80),
  nextChange: pick(10, ['IN_12_HOURS', 'TOMORROW', 'IN_2_DAYS', 'IN_3_DAYS']) }),
(v) => [...ranges(v, [[2, 'Length|Longueur', 0, 100], [3, 'Width|Largeur', 0, 100], [4, 'Depth|Profondeur', 0, 100], [8, 'Pain|Douleur', 0, 10]]), ...(v[8] && !/^\d+$/.test(v[8].trim()) ? ['Pain: write a whole number.|Douleur : écrivez un nombre entier.'] : [])]);
const falls = entry('FALLS_SKIN', 'Falls and skin|Chutes et peau', [
  { l: 'Risk of falling|Risque de chute', ty: 'select', req: true, o: ['Low|Faible', 'Medium|Moyen', 'High|Élevé'] }, { l: 'Skin|Peau', ty: 'select', req: true, o: ['Healthy|Saine', 'Red|Rouge', 'Broken|Lésée'] },
  { l: 'Moving|Mobilité', ty: 'select', req: true, o: ['Walks alone|Marche seul', 'Walks with help|Marche avec aide', 'Stays in bed|Reste au lit'] },
  { l: 'Protection', ty: 'select', req: true, o: ['Bed rails up|Barrières relevées', 'Turned regularly|Retourné régulièrement', 'Call bell in reach|Sonnette à portée', 'None needed|Aucune nécessaire'] },
], (_v, pick) => ({ fallRisk: pick(0, ['LOW', 'MEDIUM', 'HIGH']), skin: pick(1, ['HEALTHY', 'RED', 'BROKEN']), mobility: pick(2, ['WALKS_ALONE', 'WALKS_WITH_HELP', 'STAYS_IN_BED']), protection: pick(3, ['BED_RAILS_UP', 'TURNED_REGULARLY', 'CALL_BELL_IN_REACH', 'NONE_NEEDED']) }));
const incident = entry('INCIDENT', 'Something happened|Un incident', [
  { l: 'What happened|Ce qui s’est passé', ty: 'select', req: true, o: ['Fall|Chute', 'Bleeding|Saignement', 'Convulsion', 'Breathing difficulty|Difficulté à respirer', 'Line pulled out|Perfusion arrachée', 'Family concern|Inquiétude de la famille', 'Other|Autre'] },
  { l: 'Details|Détails', ty: 'textarea', req: true },
], (v, pick) => ({ what: pick(0, ['FALL', 'BLEEDING', 'CONVULSION', 'BREATHING_DIFFICULTY', 'LINE_PULLED_OUT', 'FAMILY_CONCERN', 'OTHER']), note: v[1].slice(0, 1000) }));

async function round(ctx: Ctx): Promise<WireRow[]> {
  const { list, who } = await inpatients(ctx);
  const [checks, doses] = await Promise.all([orNone(checksOf(list), null), orNone(getDueDoses(), null)]);
  return list.map((a): WireRow => {
    const due = (checks?.get(a.id) ?? []).filter(isDue), over = due.filter((c) => late(c.dueAt)).length;
    const meds = (doses?.items ?? []).filter((d) => d.patientId.toLowerCase() === a.patientId), lateMeds = meds.filter((d) => d.overdue).length;
    return { id: a.id, title: join(a.bed && `${say('Bed|Lit', ctx)} ${a.bed.label}`, who(a.patientId).name), raw: bedded(a),
      sub: join(a.ward?.name, doses && say(`${meds.length} doses|${meds.length} doses`, ctx), checks && say(`${due.length} checks|${due.length} contrôles`, ctx)),
      status: over || lateMeds ? { label: 'Late|En retard', tone: 'bad' } : due.length || meds.length ? { label: 'To do|À faire', tone: 'warn' }
        : checks && doses && !doses.truncated ? { label: 'Nothing due|Rien à faire', tone: 'ok' } : { label: 'Not fully read|Lecture incomplète', tone: 'plain' },
      facts: [['Record number|N° de dossier', recordNo(str(a.patientId).toLowerCase())], ['Age and sex|Âge et sexe', who(a.patientId).line], ['Medicines|Médicaments', meds.map((d) => join(d.medicationDisplay, doseText(d), showTime(d.scheduledAt, ctx.lang))).join('\n')],
        ['Checks|Contrôles', due.map((c) => join(say(checkName(c.kind), ctx), showTime(c.dueAt, ctx.lang), c.reason)).join('\n')]] };
  });
}

// ---------------------------------------------------------------- medicines

/** The drawn tabs of the medicine round, by how the dose is given. A route outside the three (an inhaler, a cream) stands under "All" only. */
const BY_ROUTE: Record<string, string> = { IV: 'Drips', INTRAVENOUS: 'Drips', IM: 'Injections', INTRAMUSCULAR: 'Injections', SC: 'Injections', SUBCUTANEOUS: 'Injections', INTRADERMAL: 'Injections', INTRAOSSEOUS: 'Injections', ORAL: 'Pills', PO: 'Pills' };
const roundTab = (code?: string) => BY_ROUTE[(code ?? '').trim().toUpperCase()];

async function doses(ctx: Ctx): Promise<WireRow[]> {
  const [list, beds] = await Promise.all([getDueDoses(), orNone(getWardPatients(), [])]);
  const who = await people(list.items.map((d) => d.patientId), ctx), at = new Map(beds.map((b) => [b.patientId, b]));
  return list.items.map((d): WireRow => {
    const b = at.get(d.patientId.toLowerCase());
    return { id: d.doseId, title: who(d.patientId).name, sub: join(d.medicationDisplay, doseText(d), routeWords(d.route, ctx.lang), showTime(d.scheduledAt, ctx.lang), b && bedName(b, ctx)), raw: { ...d, encounterId: b?.id ?? str(d.encounterId).toLowerCase() }, tags: roundTab(d.route?.code) ? [roundTab(d.route?.code)] : [],
      status: d.overdue ? { label: 'Late|En retard', tone: 'bad' } : { label: 'To give|À donner', tone: 'warn' },
      facts: [['Record number|N° de dossier', recordNo(d.patientId.toLowerCase())], ['Medicine|Médicament', d.medicationDisplay], ['Dose', doseText(d)], ['Given|Voie', routeWords(d.route, ctx.lang)], ['Time|Heure', showDateTime(d.scheduledAt, ctx.lang)], ['Bed|Lit', b && bedName(b, ctx)],
        ['Witness|Témoin', d.witnessRequired ? say('A second nurse must witness this dose.|Un second infirmier doit être témoin de cette dose.', ctx) : '']] };
  });
}
/** The bedside screen checks the patient, the dose and the allergies, and asks for the witness of a controlled medicine: nothing is given from the list itself. */
const give = opens((row) => { const r = rawOf(row); return r.encounterId ? bedside(str(r.patientId), str(r.encounterId)) : '/(staff)/mar-worklist'; });
export const MEDICINES: ScreenWire = {
  list: { load: doses, empty: 'No dose to give now.|Aucune dose à donner maintenant.' },
  actions: {
    'Tell the doctor': tellWard,
    'Ask pharmacy': missing('The hospital’s system has no message to the pharmacy yet. Call them.|Le système de l’hôpital n’a pas encore de message vers la pharmacie. Appelez-la.'),
    'Print controlled drug register': missing('The hospital’s system does not list the controlled doses already given for a phone yet. Print the register on the hospital computer.|Le système de l’hôpital ne donne pas encore au téléphone la liste des stupéfiants administrés. Imprimez le registre sur l’ordinateur de l’hôpital.'),
  },
  // One of the two, as the service says for this dose; both when it does not say. The bedside check asks for the witness in every case.
  rowActions: { 'Give dose': { ...give, when: (r) => rawOf(r).witnessRequired !== true }, 'Give with witness': { ...give, when: (r) => rawOf(r).witnessRequired !== false }, 'Not given': give },
};

type OrderRaw = Raw & { task?: NursingTask & { acceptedAt?: string | null; assignedBy?: string | null } };
const taskOf = (row: WireRow | null) => (rawOf(row) as OrderRaw).task!;
/** Nursing tasks and running prescriptions of the ward's patients. */
async function orders(ctx: Ctx): Promise<WireRow[]> {
  const [tasks, meds, beds] = await Promise.all([getMyTasks(), orNone(mx.get<Raw>('clinical', 'medication/worklists/orders').then((r) => rows(r.items)), []), orNone(getWardPatients(), [])]);
  const at = new Map(beds.map((b) => [b.patientId, b])), live = meds.filter((m) => str(m.status) === 'AUTHORIZED' && at.has(str(m.patientId).toLowerCase()));
  const [who, staff] = await Promise.all([people([...tasks.map((t) => t.patientId), ...live.map((m) => m.patientId)], ctx), orNone(getStaffDirectory(), [])]);
  const name = (id: unknown) => staff.find((s) => s.userRef?.toLowerCase() === str(id).toLowerCase())?.displayName;
  const place = (p: unknown) => { const b = at.get(str(p).toLowerCase()); return b ? bedName(b, ctx) : ''; };
  return [
    ...tasks.map((t): WireRow => {
      const x = t as NonNullable<OrderRaw['task']>;
      return { id: t.taskId, title: t.description, sub: join(t.patientId ? who(t.patientId).name : say('Whole ward|Tout le service', ctx), place(t.patientId), name(x.assignedBy)), raw: { task: x, patientId: t.patientId, encounterId: t.encounterId },
        status: t.overdue || late(t.dueAt) ? { label: 'Late|En retard', tone: 'bad' } : x.acceptedAt ? { label: 'Accepted|Acceptée', tone: 'info' } : { label: 'New|Nouvelle', tone: 'warn' },
        facts: [['Order|Prescription', t.description], ['Details|Détails', t.instructions], ['Kind|Type', t.categoryDisplay], ['Ordered by|Prescrit par', name(x.assignedBy)], ['Due at|À faire à', showDateTime(t.dueAt, ctx.lang)]] };
    }),
    ...live.map((m): WireRow => ({ id: str(m.orderId), title: str(m.medication) || say('Medicine|Médicament', ctx), sub: join(who(m.patientId).name, place(m.patientId), name(m.prescriberId)),
      raw: { ...m, encounterId: at.get(str(m.patientId).toLowerCase())?.id }, status: { label: 'Medicine|Médicament', tone: 'info' as Tone },
      facts: [['Prescribed by|Prescrit par', name(m.prescriberId)], ['Changed|Modifiée', showDateTime(str(m.updatedAt), ctx.lang)]] })),
  ];
}
const isTask = (row: WireRow) => !!taskOf(row);
const taskPath = (t: NursingTask, what: string) => `clinical/nursing/tasks/${seg(t.taskId)}/${what}`;
/** Orders accepted by a send whose second step was refused: not accepted twice. */
const taken = new Map<string, { from: number }>();
/** An order is accepted before it is carried out; both steps keep their own key. Returns the version for the next step. */
async function accepted(ctx: Ctx, row: WireRow | null, key: string): Promise<number> {
  const t = taskOf(row), before = taken.get(t.taskId);
  if (before?.from === t.version) return t.version + 1;
  if (t.acceptedAt) return t.version;
  await post(ctx, taskPath(t, 'accept'), { commandId: key, expectedVersion: t.version }, key);
  taken.set(t.taskId, { from: t.version });
  return t.version + 1;
}
const acknowledgeOrder: FormWire = {
  check: (v) => (v[0] === 'No' ? ['Read the order back first, then acknowledge it.|Relisez d’abord la prescription, puis confirmez.'] : []),
  submit: async ({ row, key, ctx }) => { await accepted(ctx, row, key); return sent('Order acknowledged.|Prescription reçue.'); },
};
const carriedOut: FormWire = {
  submit: async ({ values, row, key, ctx }) => {
    const v = await accepted(ctx, row, key), id = stepKey(key, 1);
    await post(ctx, taskPath(taskOf(row), 'perform'), { commandId: id, expectedVersion: v, note: values[0].slice(0, 500) }, id);
    return sent('Recorded as done.|Noté comme fait.');
  },
};
const notDone: FormWire = {
  title: 'Cannot do|Impossible', submitLabel: 'Save|Enregistrer',
  fields: [{ l: 'Why not?|Pourquoi ?', ty: 'select', req: true, options: async (ctx) => NURSING_REASONS.task.map((r) => ({ value: r.code, label: r[ctx.lang] })) }, { l: 'Details|Détails', ty: 'textarea' }],
  submit: async ({ values, row, key, ctx }) => {
    const v = await accepted(ctx, row, key), id = stepKey(key, 1);
    await post(ctx, taskPath(taskOf(row), 'not-done'), { commandId: id, expectedVersion: v, reasonCode: values[0], ...(values[1] ? { note: values[1].slice(0, 500) } : {}) }, id);
    return sent('Saved. The person who gave the order sees it was not done.|Enregistré. La personne qui a prescrit voit que ce n’est pas fait.');
  },
};

const witnessOf = (row: WireRow | null) => row!.raw as WitnessRequest;
const confirmWitness: FormWire = {
  note: 'Confirm only a dose you saw prepared and given yourself.|Confirmez seulement une dose que vous avez vue préparée et donnée.',
  check: (v) => (v[0] === 'No' ? ['If you did not see it, do not confirm. Tell the nurse to call another witness.|Si vous ne l’avez pas vue, ne confirmez pas. Dites à l’infirmier d’appeler un autre témoin.'] : []),
  submit: async ({ row, key, ctx }) => { await asked(ctx, () => witnessDose(witnessOf(row), key)); return sent('You are recorded as the witness.|Vous êtes enregistré comme témoin.'); },
};

// ---------------------------------------------------------------- samples

const L = 'clinical/lab';
const labOrders = (status: string) => mx.get<{ orders?: LabOrderRow[] }>('clinical', `${L}/orders/status/${status}`).then((r) => r.orders ?? []);
const SAMPLE: Record<string, [Bi, Tone, string]> = {
  REQUESTED: ['Requested|Demandé', 'info', 'Requested'], ACCEPTED: ['To collect|À prélever', 'warn', 'Requested'],
  RECOLLECT_REQUIRED: ['Collect again|À reprendre', 'bad', 'Collect again'], COLLECTED: ['Sent|Envoyé', 'ok', 'Sent'],
};
const testNames = async () => { const c = await orNone(testCatalogue(), []); return (codes: string[] | null | undefined) => (codes ?? []).map((k) => c.find((t) => t.testCode === k)?.display || words(k)).join(', '); };
async function samples(ctx: Ctx): Promise<WireRow[]> {
  const got = (await Promise.all(Object.keys(SAMPLE).map(labOrders))).flat().slice(0, 300);
  const [who, tests, beds] = await Promise.all([people(got.map((o) => o.patientId), ctx), testNames(), orNone(getWardPatients(), [])]);
  return got.map((o): WireRow => {
    const s = SAMPLE[o.status], b = beds.find((x) => x.patientId === o.patientId.toLowerCase());
    return { id: o.orderId, title: who(o.patientId).name, sub: join(tests(o.testCodes), b && bedName(b, ctx)), raw: o, tags: s ? [s[2]] : [],
      status: o.priority && o.priority !== 'ROUTINE' && o.status !== 'COLLECTED' ? { label: 'Urgent', tone: 'bad' } : s && { label: s[0], tone: s[1] },
      facts: [['Record number|N° de dossier', recordNo(o.patientId.toLowerCase())], ['Tests|Examens', tests(o.testCodes)], ['Step|Étape', s && say(s[0], ctx)], ['Requested|Demandé', showDateTime(o.requestedAt, ctx.lang)], ['Bed|Lit', b && bedName(b, ctx)]] };
  });
}
/** Samples of one order, or of all the orders waiting. The value carries the version read, so a repeat sends the same thing. */
const specimenOptions = (orderStates: string[], state: string) => async (ctx: Ctx, row: WireRow | null): Promise<Option[]> => {
  const list = row ? [row.raw as LabOrderRow] : (await Promise.all(orderStates.map(labOrders))).flat().slice(0, 25);
  const [full, who, tests] = await Promise.all([Promise.all(list.map((o) => orderDetail(o.orderId))), people(list.map((o) => o.patientId), ctx), testNames()]);
  return full.flatMap((o, i) => o.specimens.filter((s: Specimen) => s.status === state).map((s) => ({ value: `${s.specimenId}~${s.version}`, label: join(who(list[i].patientId).name, recordNo(list[i].patientId.toLowerCase()), tests(o.tests), s.specimenTypeCode && words(s.specimenTypeCode)) })));
};
const TUBES: Record<string, string> = { EDTA: 'EDTA', Heparin: 'HEPARIN', Citrate: 'CITRATE', Plain: 'PLAIN', Urine: 'URINE' };
const collect: FormWire = {
  fields: [
    { l: 'Sample|Prélèvement', ty: 'select', req: true, options: specimenOptions(['ACCEPTED', 'RECOLLECT_REQUIRED'], 'AWAITING_COLLECTION') },
    { l: 'Patient checked by name and record number|Identité vérifiée (nom et numéro de dossier)', ty: 'select', req: true, o: YES_NO },
    { l: 'Tube', ty: 'select', req: true, o: ['EDTA', 'Heparin|Héparine', 'Citrate', 'Plain|Sec', 'Urine|Urines'] },
    { l: 'Label number on the tube|Numéro de l’étiquette du tube', ty: 'text', req: true, hint: 'LAB and 10 characters, read from the tube in your hand|LAB et 10 caractères, lus sur le tube que vous tenez' },
    { l: 'Time|Heure', ty: 'time', req: true }, { l: 'Note', ty: 'textarea' },
  ],
  initial: (): Values => ({ 4: showTime(new Date().toISOString(), 'en') }),
  check: (v) => [
    ...(v[1] === 'No' ? ['Check the patient’s name and record number before collecting.|Vérifiez le nom et le numéro de dossier avant de prélever.'] : []),
    ...(ACCESSION.test((v[3] ?? '').trim().toUpperCase()) ? [] : ['The label number is LAB and 10 characters.|Le numéro de l’étiquette est LAB et 10 caractères.' as Bi]),
  ],
  submit: async ({ values: v, key, ctx }) => {
    const [id, version] = pair(v[0]);
    await post(ctx, `${L}/specimens/${seg(id)}/collect`, { commandId: key, identifiersVerified: ['NAME', 'HOSPITAL_NUMBER'], labelReadback: v[3].toUpperCase(), containerCode: TUBES[v[2]], collectedAt: todayAt(v[4]),
      expectedVersion: Number(version), ...(v[5] ? { comment: v[5].replace(/\s+/g, ' ').slice(0, 500) } : {}) }, key);
    return sent('Sample collected.|Prélèvement fait.');
  },
};
const again: FormWire = {
  title: 'Collect again|Prélever de nouveau', submitLabel: 'Collect again|Prélever de nouveau',
  fields: [{ l: 'Sample|Prélèvement', ty: 'select', req: true, options: specimenOptions(['COLLECTED'], 'COLLECTED') },
    { l: 'Why|Motif', ty: 'select', req: true, options: async () => (await rejectionReasons()).map((r) => ({ value: r.reasonCode, label: r.display || words(r.reasonCode) })) }, { l: 'Note', ty: 'textarea' }],
  submit: async ({ values: v, key, ctx }) => {
    const [id, version] = pair(v[0]);
    await post(ctx, `${L}/specimens/${seg(id)}/reject`, { commandId: key, reasonCode: v[1], ...(v[2] ? { note: v[2].slice(0, 300) } : {}), expectedVersion: Number(version) }, key);
    return sent('A new sample is asked for.|Un nouveau prélèvement est demandé.');
  },
};
const accept: FormWire = {
  title: 'Prepare the tubes|Préparer les tubes', fields: [], note: 'This creates the label numbers for the tubes of this request.|Ceci crée les numéros d’étiquette des tubes de cette demande.',
  submit: async ({ row, key, ctx }) => {
    const o = row!.raw as LabOrderRow;
    await post(ctx, `${L}/orders/${seg(o.orderId)}/accept`, { commandId: key, expectedVersion: o.version }, key);
    // Only a help: the request is accepted whether or not the numbers can be read back now.
    const labels = await orderDetail(o.orderId).then((d) => d.specimens.map((s) => s.accessionNo).join(', '), () => '');
    return sent(labels ? `Ready. Label number: ${labels}|Prêt. Numéro d’étiquette : ${labels}` : 'Ready to collect.|Prêt à prélever.');
  },
};
const inState = (...s: string[]) => (row: WireRow) => s.includes(str(rawOf(row).status));

// ---------------------------------------------------------------- wards and beds

async function beds(ctx: Ctx): Promise<WireRow[]> {
  const w = await allWards(), got = (await Promise.all(w.map(async (x) => (await bedsOfWard(x.wardId)).map((b) => ({ x, b }))))).flat();
  const who = await people(got.map(({ b }) => b.patientId), ctx);
  return got.map(({ x, b }): WireRow => ({ id: b.bedId, title: join(x.name || x.ward, `${say('bed|lit', ctx)} ${b.bed}`), raw: { ...b, wardId: x.wardId },
    sub: b.patientId ? join(who(b.patientId).name, who(b.patientId).line) : '',
    status: b.patientId ? { label: 'Occupied|Occupé', tone: 'info' } : freeBed(b) ? { label: 'Free|Libre', tone: 'ok' } : { label: 'Not available|Indisponible', tone: 'plain' },
    facts: [['Ward|Service', x.name || x.ward], ['Bed|Lit', b.bed], ['Patient', b.patientId && who(b.patientId).name], ['Record number|N° de dossier', b.patientId && recordNo(str(b.patientId).toLowerCase())], ['Since|Depuis', showDateTime(b.assignedAt, ctx.lang)]] }));
}
const waiting = async (ctx: Ctx): Promise<Option[]> => {
  const list = rows((await mx.get<Raw>('clinical', 'clinical/adt/admission-requests')).items).filter((x) => ['WAITING_FOR_BED', 'AWAITING_APPROVAL'].includes(str(x.state))), who = await people(list.map((x) => x.patientId), ctx);
  return list.map((x) => ({ value: `${str(x.patientId)}~${str(x.encounterId)}${str(x.state) === 'AWAITING_APPROVAL' ? '~approve' : ''}`, label: join(who(x.patientId).name, str(x.state) === 'AWAITING_APPROVAL' ? say('admission not approved yet|hospitalisation pas encore approuvée', ctx) : '', str(x.wardAsked), str(x.reason)) }));
};
/** Gives a bed to a patient of the list above; an admission still to be approved is approved with the bed by someone who may (as on the web). */
async function giveBed(ctx: Ctx, picked: string, bedId: string, key: string): Promise<ReturnType<typeof sent>> {
  const [patientId, encounterId, state] = picked.split('~');
  if (state === 'approve') try {
    await onVisit(ctx, patientId, encounterId, (visit) => (visit.admissionRequested === true && visit.admissionApproved === false ? [['encounter.approve_admission', {}]] : []), stepKey(key, 30));
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 403) throw e;
    throw new Error(say('The doctor must approve this admission first.|Le médecin doit d’abord approuver cette hospitalisation.', ctx));
  }
  // The service gives only the bed reserved for this visit, so the bed is reserved in the same press.
  await asked(ctx, () => reserveAndGive(ctx, `${patientId}~${encounterId}`, bedId, key));
  return sent('The patient has this bed.|Le patient a ce lit.');
}
/** Whom one may admit: one's own open visits, and the patients who already wait for a bed (all a ward manager has). The second kind carries a third part. */
const toAdmit = async (ctx: Ctx): Promise<Option[]> => {
  const [mine, wait] = await Promise.all([visitOptions(ctx), waiting(ctx).catch((e: unknown) => { if (e instanceof ApiError && e.status === 403) return []; throw e; })]);
  const asked = wait.map((o) => ({ value: o.value.split('~').length > 2 ? o.value : `${o.value}~bed`, label: join(o.label, say('waits for a bed|attend un lit', ctx)) })), visit = (o: Option) => o.value.split('~')[1].toLowerCase();
  return [...asked, ...mine.filter((m) => !asked.some((a) => visit(a) === visit(m)))];
};
const isMove = (v: Values) => v[0] === 'Transfer', isAdmit = (v: Values) => v[0] === 'Admit';
const waits = (v: Values) => isAdmit(v) && (v[1] ?? '').split('~').length > 2, asks = (v: Values) => isAdmit(v) && !waits(v);
const admitOrMove: FormWire = {
  fields: [
    { l: 'Action', ty: 'select', req: true, o: ['Admit|Hospitaliser', 'Transfer|Transférer'] },
    { l: 'Patient', ty: 'select', req: true, options: toAdmit, when: isAdmit, hint: 'Patients waiting for a bed, and your patients with an open visit.|Patients qui attendent un lit, et vos patients dont la visite est ouverte.' },
    { l: 'Patient on a ward|Patient hospitalisé', ty: 'select', req: true, options: inpatientOptions, when: isMove },
    { l: 'Ward (free beds)|Service (lits libres)', ty: 'select', options: () => wardOptions(), when: asks }, { l: 'New bed|Nouveau lit', ty: 'select', req: true, options: () => freeBeds(), when: (v) => isMove(v) || waits(v) },
    { l: 'Reason|Motif', ty: 'textarea', req: true, when: asks }, { l: 'Why|Motif', ty: 'select', req: true, o: ['Change of bed|Changement de lit', 'Moved to another ward|Transfert dans un autre service'], when: isMove },
  ],
  submit: async ({ values: v, key, ctx }) => {
    if (isMove(v)) { await asked(ctx, () => moveToBed(pair(v[2])[1], v[4], v[6] === 'Change of bed' ? 'BED_CHANGE' : 'TRANSFERRED', key)); return sent('The patient is moved.|Le patient est déplacé.'); }
    if (waits(v)) return giveBed(ctx, v[1], v[4], key);
    const [patientId, encounterId] = pair(v[1]), reason = v[5].slice(0, 500), id = stepKey(key, 10);
    // The visit itself asks for the admission; the ward and the reason are kept beside that request.
    await asked(ctx, () => onVisit(ctx, patientId, encounterId, (visit) => (visit.admissionRequested === true ? [] : [['encounter.request_admission', { reason }]]), key));
    await post(ctx, `clinical/adt/encounters/${seg(encounterId)}/admission-request`, { commandId: id, patientId, reason, ...(v[3] ? { wardId: v[3] } : {}) }, id);
    return sent('Admission asked for. The ward gives the bed.|Hospitalisation demandée. Le service attribue le lit.');
  },
};
const admitHere: FormWire = {
  note: 'Patients whose admission was asked for and who wait for a bed.|Patients dont l’hospitalisation est demandée et qui attendent un lit.',
  fields: [{ l: 'Patient', ty: 'select', req: true, options: waiting }],
  submit: ({ values, row, key, ctx }) => giveBed(ctx, values[0], row!.id, key),
};

export const WARD: ScreenMap = {
  'ward_nurse:px-nr': {
    list: { load: round, empty: 'No patient is on a ward.|Aucun patient n’est hospitalisé.' },
    actions: { 'Shift handover|Transmissions': opens(() => '/(staff)/handover'), 'Tell the doctor|Prévenir le médecin': tellWard },
    rowActions: { 'Nursing round': { ...recordReadings, title: 'Observations' }, 'Give medicines|Donner les médicaments': atBedside, 'Drip line|Perfusion': drip, 'Wound|Plaie': wound,
      'Falls and skin|Chutes et peau': falls, 'Something happened|Signaler un incident': incident, 'Tell the doctor|Prévenir le médecin': tellAbout, 'Full patient page|Dossier complet': profile },
  },
  'w-vitals-due': { list: { load: vitalsDue, empty: 'No vital signs are due.|Aucune constante à prendre.' }, actions: { 'Record readings': recordReadings, 'Tell the doctor': tellWard },
    rowActions: { 'Record readings|Relever les constantes': recordReadings, 'Tell the doctor|Prévenir le médecin': tellAbout } },
  'w-medication-round': MEDICINES,
  'w-doctor-s-orders': { list: { load: orders, empty: 'No order is waiting for you.|Aucune prescription ne vous attend.' },
    rowActions: { 'Medication chart': atBedside, 'Acknowledge order': { ...acknowledgeOrder, when: (r) => isTask(r) && !taskOf(r).acceptedAt }, 'Mark carried out': { ...carriedOut, when: isTask }, 'Cannot do|Impossible': { ...notDone, when: isTask },
      'Give dose|Donner la dose': { ...atBedside, when: (r) => !isTask(r) && hasVisit(r) } } },
  'w-samples': { list: { load: samples, empty: 'No sample is waiting.|Aucun prélèvement n’attend.' },
    // The drawing has a tab and a button both named "Collect again": under one name the tab was lost, so the button says what is collected.
    actions: { 'Collect sample': collect, 'Collect sample again|Prélever de nouveau': again, 'Print dispatch list': doc(async (ctx) => {
      const list = await labOrders('COLLECTED'), [who, tests] = await Promise.all([people(list.map((o) => o.patientId), ctx), testNames()]);
      return { facts: [['Date', hospitalToday().split('-').reverse().join('/')], ['Requests|Demandes', list.length]], head: ['Patient', 'Tests|Examens', 'Requested|Demandé'], lines: list.map((o) => [who(o.patientId).name, tests(o.testCodes), showDateTime(o.requestedAt, ctx.lang)]) };
    }) },
    rowActions: { 'Prepare the tubes|Préparer les tubes': { ...accept, when: inState('REQUESTED') }, 'Collect sample|Prélever': { ...collect, when: inState('ACCEPTED', 'RECOLLECT_REQUIRED') }, 'Collect again|Prélever de nouveau': { ...again, when: inState('COLLECTED') } } },
  'w-awaiting-my-witness': {
    list: { empty: 'Nobody is waiting for your witness.|Personne n’attend votre témoignage.', load: async (ctx) => {
      const { items } = await getWitnessRequests(), [who, staff] = await Promise.all([people(items.map((x) => x.patientId), ctx), orNone(getStaffDirectory(), [])]);
      return items.map((x): WireRow => {
        const nurse = staff.find((s) => s.userRef?.toLowerCase() === x.checkedBy.toLowerCase())?.displayName, dose = doseText(x), route = routeWords(x.route, ctx.lang), t = ctx.lang === 'fr' ? wardFr : wardEn;
        return { id: x.checkId, title: who(x.patientId).name, sub: join(x.medicationDisplay, dose, route, nurse), raw: x, status: { label: `Before ${showTime(x.validUntil, 'en')}|Avant ${showTime(x.validUntil, 'fr')}`, tone: 'warn' },
          facts: [['Attention', x.orderDescribed === false ? t.notDescribed : ''], ['Record number|N° de dossier', recordNo(x.patientId.toLowerCase())], ['Medicine|Médicament', x.medicationDisplay], ['Dose', dose], ['Given|Voie', route],
            ['No scan because|Pas de scan car', x.scanUnavailableReason && (t.scanWords[x.scanUnavailableReason as keyof typeof t.scanWords] ?? words(x.scanUnavailableReason))], ['Prepared by|Préparé par', nurse], ['Prepared at|Préparé à', showTime(x.checkedAt, ctx.lang)], ['Planned for|Prévu à', showTime(x.scheduledAt, ctx.lang)]] };
      });
    } },
    rowActions: { 'Confirm as witness': confirmWitness },
  },
  'w-ward-beds': { list: { load: beds, empty: 'No bed is set up yet.|Aucun lit n’est encore créé.' }, actions: { 'Admit or transfer': admitOrMove },
    rowActions: { 'Admit to this ward': { ...admitHere, when: (r) => freeBed(r.raw as Bed) }, 'Open full profile|Ouvrir le dossier': profile } },
};

/** A part this person may not read is left out; if nothing can be read, the failure is shown. */
export async function lines(parts: { label: Bi; screen: string; tone: Tone; count: () => Promise<number> }[]): ReturnType<HomeWire> {
  const got = await Promise.allSettled(parts.map((p) => p.count()));
  const bad = got.filter((g): g is PromiseRejectedResult => g.status === 'rejected'), hard = bad.find((g) => !(g.reason instanceof ApiError) || g.reason.status !== 403);
  if (bad.length === got.length && bad.length) throw (hard ?? bad[bad.length - 1]).reason;
  return [...parts.flatMap((p, i) => { const g = got[i]; return g.status === 'fulfilled' && g.value > 0 ? [{ label: p.label, count: g.value, screen: p.screen, tone: p.tone }] : []; }), ...unreadOf(got)];
}
export const wardHome: HomeWire = () => lines([
  { label: 'Waiting for your witness|Attendent votre témoignage', screen: 'w-awaiting-my-witness', tone: 'bad', count: async () => (await getWitnessRequests()).total },
  { label: 'Doses late|Doses en retard', screen: 'w-medication-round', tone: 'bad', count: async () => (await getWorklist(0, 1)).overdue },
  { label: 'Orders for you|Prescriptions pour vous', screen: 'w-doctor-s-orders', tone: 'warn', count: async () => (await getMyTasks()).length },
  { label: 'Samples to collect again|Prélèvements à reprendre', screen: 'w-samples', tone: 'warn', count: async () => (await labOrders('RECOLLECT_REQUIRED')).length },
]);
