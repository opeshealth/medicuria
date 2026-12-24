/** Health programmes: reports, malaria, disease surveillance, community work and vaccine doses. */
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Option, ScreenMap, Tone, WireRow } from '../types';
import { hospitalToday, isoDate, join, num, showDate, showDateTime, stepKey } from '../util';
import { by, doc, int, lines, missing, PATIENT, people, profile, rawOf, rows, say, sent, status, str, told, words, YES_NO, type Raw } from './common';
import { quiet } from './ward';

const P = 'programmes';
const register = (name: string) => mx.get<{ items?: Raw[] }>(P, `${P}/registers/${name}`, { page: 0, size: 100 }).then((r) => rows(r.items));
/** One line in a programme register. An empty answer is left out, never filled in. */
const enter = (ctx: Ctx, name: string, values: Raw, key: string) =>
  told(ctx, () => mx.command<Raw>(P, 'POST', `${P}/registers/${name}`, { values: Object.fromEntries(Object.entries(values).filter(([, v]) => v !== '' && v !== null && v !== undefined)) }, key));
const step = (ctx: Ctx, name: string, id: string, to: string, version: number, reason: string | null, key: string) =>
  told(ctx, () => mx.command(P, 'POST', `${P}/registers/${name}/${seg(id)}/${to}`, { expectedVersion: version, reason }, key));
const count = (v: string, max = 1_000_000) => { const n = num(v); return n !== null && Number.isInteger(n) && n >= 0 && n <= max; };
const WHOLE: Bi = 'Use whole numbers, 0 or more.|Utilisez des nombres entiers, 0 ou plus.';
const past = (v: string) => !!isoDate(v) && isoDate(v)! <= hospitalToday();
const FUTURE: Bi = 'This date has not come yet.|Cette date n’est pas encore arrivée.';

const STATE: Record<string, [Bi, Tone]> = {
  NEW: ['Recorded|Enregistré', 'info'], PENDING: ['Waiting for approval|En attente d’approbation', 'warn'], SENT: ['Sent|Envoyé', 'ok'], DONE: ['Finished|Terminé', 'ok'], OK: ['Approved|Approuvé', 'ok'], OPEN: ['Being treated|En traitement', 'warn'], CLOSED: ['Closed|Clos', 'plain'], PROGRESS: ['Under way|En cours', 'info'], ALERT: ['To correct|À corriger', 'bad'],
};

// ---------------------------------------------------------------- reports

const REPORT: Record<string, [Bi, Tone]> = { SUBMITTED: ['Sent|Envoyé', 'ok'], MISSING: ['Late|En retard', 'bad'], DUE: ['To send|À envoyer', 'warn'] };
export const reports = () => mx.get<{ items?: Raw[] }>(P, `${P}/sur/reports`).then((r) => rows(r.items));
const revision = (r: Raw) => rows(r.revisions)[0] ?? {};
const waits = (r: Raw) => ['DRAFT', 'PENDING'].includes(str(revision(r).status));
/** Sent, but a case changed afterwards: the corrected figures must be sent again. */
const outdated = (r: Raw) => str(r.reportState) === 'SUBMITTED' && r.stale === true;
async function reportRows(ctx: Ctx): Promise<WireRow[]> {
  return (await reports()).map((r) => ({
    id: str(r.id), title: words(r.reportCode), sub: join(showDate(str(r.periodStart), ctx.lang), showDate(str(r.periodEnd), ctx.lang)).replace(' · ', ' – '),
    status: waits(r) ? { label: 'Waiting for approval|En attente d’approbation', tone: 'info' } : outdated(r) ? { label: 'Figures changed: send again|Chiffres modifiés : à renvoyer', tone: 'warn' } : status(REPORT, r.reportState),
    facts: [['Due before|À envoyer avant', showDateTime(str(r.dueAt), ctx.lang)], ['Cases counted by the hospital|Cas comptés par l’hôpital', revision(r).total === undefined ? '' : str(revision(r).total)]], raw: r,
  }));
}
const submitReport: FormWire & { when: (r: WireRow) => boolean } = {
  when: (row) => (str(rawOf(row).reportState) !== 'SUBMITTED' || outdated(rawOf(row))) && !waits(rawOf(row)),
  note: 'The hospital’s system counts the cases itself from the registers.|Le système de l’hôpital compte lui-même les cas à partir des registres.',
  fields: [
    { l: 'Nothing to report|Rien à signaler', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'], hint: 'Yes only when there was no case at all.|Oui seulement s’il n’y a eu aucun cas.' }, { l: 'Comment|Commentaire', ty: 'textarea', req: true },
    { l: 'Figures checked against the registers|Chiffres vérifiés dans les registres', ty: 'checkbox', req: true },
  ],
  async submit({ values, row, key, ctx }) {
    await told(ctx, () => mx.command(P, 'POST', `${P}/sur/reports/drafts`, { rosterId: str(rawOf(row).id), zeroAttestation: values[0] === 'Yes', reason: values[1].trim() }, key));
    return sent('Report prepared. It leaves once it is approved.|Rapport préparé. Il part une fois approuvé.');
  },
};
const reportPaper = doc(async (ctx, row) => {
  const r = rawOf(row), v = revision(r);
  return { facts: [['Report|Rapport', row?.title], ['Period|Période', row?.sub], ['State|État', row?.status ? say(row.status.label, ctx) : '']], head: ['Indicator|Indicateur', 'Number|Nombre'], lines: [[say('Cases|Cas', ctx), v.total === undefined ? say('Not counted yet|Pas encore compté', ctx) : str(v.total)]] };
});

// ---------------------------------------------------------------- malaria

const CLASS: Record<string, Bi> = { UNCOMPLICATED: 'Simple|Simple', SEVERE: 'Severe|Grave' };
const OUTCOME: Record<string, Bi> = { CURED: 'Cured|Guéri', REFERRED: 'Referred|Référé', LOST: 'Not found|Perdu de vue', DIED: 'Died|Décédé' };
const TEST: Record<string, string> = { 'Rapid test': 'RAPID_TEST', Microscopy: 'MICROSCOPY' };
const malaria = () => register('mcase');
const outcomes = () => quiet(register('outcome'), []);
/** The register keeps a case OPEN after its outcome is recorded: a case with an outcome is finished. */
export const malariaOpen = async () => { const [cases, ends] = await Promise.all([malaria(), outcomes()]), done = new Set(ends.map((x) => str(x.caseValue))); return cases.filter((r) => str(r.status) === 'OPEN' && !done.has(str(r.id))); };
async function malariaRows(ctx: Ctx): Promise<WireRow[]> {
  const [cases, ends] = await Promise.all([malaria(), outcomes()]), who = await people(cases.map((r) => r.patientRef), ctx);
  return cases.map((r) => {
    const end = ends.find((x) => str(x.caseValue) === str(r.id));
    return {
      id: str(r.id), title: who(r.patientRef).name, sub: join(CLASS[str(r.severity)] && say(CLASS[str(r.severity)], ctx), showDate(str(r.episodeStart), ctx.lang), who(r.patientRef).age),
      status: end ? { label: OUTCOME[str(end.outcome)] ?? 'Finished|Terminé', tone: str(end.outcome) === 'CURED' ? 'ok' : 'plain' } : str(r.severity) === 'SEVERE' && str(r.status) === 'OPEN' ? { label: 'Severe|Grave', tone: 'bad' } : status(STATE, r.status),
      facts: [['First day of illness|Premier jour de maladie', showDate(str(r.episodeStart), ctx.lang)], ['Confirmed by|Confirmé par', str(r.confirmedBy)], ['Form|Forme', CLASS[str(r.severity)] ? say(CLASS[str(r.severity)], ctx) : '']], raw: { ...r, end },
    };
  });
}
const fever: FormWire = {
  fields: [
    PATIENT, { l: 'Temperature (°C)|Température (°C)', ty: 'number', req: true }, { l: 'Days with fever|Jours de fièvre', ty: 'number', req: true }, { l: 'Test|Test', ty: 'select', req: true, o: ['Rapid test|Test rapide', 'Microscopy|Goutte épaisse', 'Not done|Non fait'] },
    { l: 'Result|Résultat', ty: 'select', req: true, o: ['Positive|Positif', 'Negative|Négatif', 'Waiting|En attente'], when: (v) => !!v[3] && v[3] !== 'Not done' }, { l: 'Danger signs|Signes de danger', ty: 'select', req: true, o: ['None|Aucun', 'Yes|Oui'] },
    { l: 'Which danger signs|Quels signes de danger', ty: 'text', req: true, when: (v) => v[5] === 'Yes' }, { l: 'Risk|Risque', ty: 'select', req: true, o: ['Low|Faible', 'High|Élevé'] },
  ],
  check: (v) => { const t = num(v[1]); return [...(t !== null && t >= 30 && t <= 45 ? [] : ['Check the temperature.|Vérifiez la température.' as Bi]), ...(count(v[2], 60) ? [] : ['Days with fever: 0 to 60.|Jours de fièvre : 0 à 60.' as Bi])]; },
  async submit({ values, key, ctx }) {
    await enter(ctx, 'fever', { patientRef: values[0], temperature: Math.round((num(values[1]) ?? 0) * 10) / 10, feverDays: num(values[2]), dangerSigns: values[6]?.trim(), risk: values[7].toUpperCase() }, key);
    if (TEST[values[3]]) await enter(ctx, 'mtest', { patientRef: values[0], test: TEST[values[3]], result: values[4] === 'Waiting' ? 'AWAITED' : values[4].toUpperCase() }, stepKey(key, 1));
    return values[4] === 'Positive' ? sent('Recorded. Now use “Classify and treat”.|Enregistré. Utilisez maintenant « Classer et traiter ».') : sent('Recorded.|Enregistré.');
  },
};
const treat: FormWire = {
  fields: [
    PATIENT, { l: 'First day of illness|Premier jour de maladie', ty: 'date', req: true }, { l: 'Confirmed by|Confirmé par', ty: 'select', req: true, o: ['Rapid test|Test rapide', 'Microscopy|Goutte épaisse'] }, { l: 'Classification|Classification', ty: 'select', req: true, o: ['Simple|Simple', 'Severe|Grave'] },
    { l: 'Pregnant|Enceinte', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui', 'Not known|Inconnu'] }, { l: 'Weight (kg)|Poids (kg)', ty: 'number', req: true }, { l: 'Treatment given|Traitement donné', ty: 'textarea', req: true, hint: 'Medicine and dose, as prescribed.|Médicament et dose, tels que prescrits.' }, { l: 'Follow-up date|Date de suivi', ty: 'date', req: true },
  ],
  note: 'This fills the malaria register. The prescription itself is made in the consultation.|Ceci remplit le registre du paludisme. L’ordonnance se fait en consultation.',
  check: (v) => [...(past(v[1]) ? [] : [FUTURE]), ...(count(v[5], 400) && (num(v[5]) ?? 0) > 0 ? [] : ['Give the weight in whole kilograms.|Donnez le poids en kilogrammes entiers.' as Bi]), ...((isoDate(v[7]) ?? '') < hospitalToday() ? ['The follow-up is today or later.|Le suivi est aujourd’hui ou plus tard.' as Bi] : [])],
  async submit({ values, key, ctx }) {
    const test = say(values[2] === 'Microscopy' ? 'Microscopy|Goutte épaisse' : 'Rapid test|Test rapide', ctx);
    const c = await enter(ctx, 'mcase', { patientRef: values[0], episodeStart: isoDate(values[1]), confirmedBy: test, severity: values[3] === 'Severe' ? 'SEVERE' : 'UNCOMPLICATED' }, key);
    const pregnant = { No: '', Yes: say('Pregnant|Enceinte', ctx), 'Not known': say('Pregnancy not known|Grossesse inconnue', ctx) }[values[4]];
    await enter(ctx, 'plan', { case: str(c.id), weightKg: num(values[5]), medicineAndDose: join(values[6].trim(), pregnant).slice(0, 1000), followUp: isoDate(values[7]) }, stepKey(key, 1));
    return values[3] === 'Severe' ? sent('Recorded. Severe malaria: the patient must be in hospital.|Enregistré. Paludisme grave : le patient doit être hospitalisé.') : sent('Case and treatment recorded.|Cas et traitement enregistrés.');
  },
};
const outcomeForm: FormWire = {
  fields: [
    { l: 'Patient|Patient', ty: 'select', req: true, hint: 'Malaria cases still open.|Cas de paludisme encore ouverts.', options: async (ctx): Promise<Option[]> => (await malariaRows(ctx)).filter((r) => str(rawOf(r).status) === 'OPEN' && !rawOf(r).end).map((r) => ({ value: r.id, label: join(r.title, r.sub) })) },
    { l: 'Outcome|Issue', ty: 'select', req: true, o: Object.values(OUTCOME), hint: 'Still ill: leave the case open.|Encore malade : laissez le cas ouvert.' }, { l: 'Note|Note', ty: 'textarea' },
  ],
  async submit({ values, key, ctx }) {
    await enter(ctx, 'outcome', { case: values[0], outcome: Object.entries(OUTCOME).find(([, l]) => l.startsWith(`${values[1]}|`))?.[0], date: hospitalToday(), note: values[2]?.trim() }, key);
    return sent('Outcome recorded.|Issue enregistrée.');
  },
};
const malariaPaper = doc(async (ctx) => ({
  facts: [['Printed|Imprimé le', showDate(hospitalToday(), ctx.lang)]],
  lines: (await malariaRows(ctx)).map((r) => { const x = rawOf(r), end = x.end as Raw | undefined; return [showDate(str(x.episodeStart), ctx.lang), r.title, str(x.confirmedBy), CLASS[str(x.severity)] ? say(CLASS[str(x.severity)], ctx) : '', end && OUTCOME[str(end.outcome)] ? say(OUTCOME[str(end.outcome)], ctx) : '']; }),
}));

// ---------------------------------------------------------------- notifiable diseases

const conditions = () => mx.get<{ items?: Raw[] }>(P, `${P}/sur/conditions`).then((r) => rows(r.items).filter((x) => str(x.status) === 'ACTIVE'));
const CERTAIN: Record<string, Bi> = { SUSPECTED: 'Suspected|Suspect', CONFIRMED: 'Confirmed|Confirmé', RULED_OUT: 'Ruled out|Écarté' };
export const notified = () => register('notify');
async function caseRows(ctx: Ctx): Promise<WireRow[]> {
  const [mine, found, names] = await Promise.all([notified(), quiet(mx.get<{ items?: Raw[] }>(P, `${P}/sur/cases`, { page: 0, size: 100 }).then((r) => rows(r.items)), []), quiet(conditions(), [])]);
  const who = await people([...mine, ...found].map((r) => r.patientRef), ctx), disease = (code: unknown) => { const c = names.find((x) => str(x.code) === str(code)); return c ? by(ctx, c.labelEn, c.labelFr) : words(code); };
  const sure = (r: Raw) => (CERTAIN[str(r.classification)] ? say(CERTAIN[str(r.classification)], ctx) : '');
  return [
    ...mine.map((r): WireRow => ({
      id: str(r.id), title: str(r.disease), sub: join(who(r.patientRef).name, showDate(str(r.onset), ctx.lang), sure(r)), status: status(STATE, r.status),
      facts: [['Patient|Patient', who(r.patientRef).name], ['First signs|Premiers signes', showDate(str(r.onset), ctx.lang)], ['Certainty|Certitude', sure(r)], ['Details|Détails', str(r.details)]], raw: r,
    })),
    ...found.map((r): WireRow => ({
      id: str(r.id), title: disease(r.conditionCode), sub: join(r.patientRef ? who(r.patientRef).name : '', showDate(str(r.firstObservedAt), ctx.lang), sure(r)),
      status: str(r.classification) === 'RULED_OUT' ? { label: 'Ruled out|Écarté', tone: 'plain' } : r.notificationState ? { label: 'Notified|Notifié', tone: 'ok' } : { label: 'Found by the hospital|Repéré par l’hôpital', tone: 'warn' },
      facts: [['First seen|Vu la première fois', showDateTime(str(r.firstObservedAt), ctx.lang)], ['Notify before|À notifier avant', showDateTime(str(r.notifyDueAt), ctx.lang)], ['Certainty|Certitude', sure(r)]], raw: r,
    })),
  ];
}
const reportCase: FormWire = {
  fields: [
    { l: 'Disease|Maladie', ty: 'select', req: true, options: async (ctx) => (await conditions()).map((c) => { const l = by(ctx, c.labelEn, c.labelFr); return { value: l, label: l }; }) }, PATIENT, { l: 'Date of onset|Date de début', ty: 'date', req: true },
    { l: 'Certainty|Certitude', ty: 'select', req: true, o: ['Suspected|Suspect', 'Confirmed|Confirmé'] }, { l: 'Health area or village|Aire de santé ou village', ty: 'text', req: true }, { l: 'Sample taken|Prélèvement fait', ty: 'select', req: true, o: YES_NO },
  ],
  check: (v) => (past(v[2]) ? [] : [FUTURE]),
  async submit({ values, key, ctx }) {
    const details = lines(ctx, [['Health area or village|Aire de santé ou village', values[4]], ['Sample taken|Prélèvement fait', say(values[5] === 'Yes' ? 'Yes|Oui' : 'No|Non', ctx)]]).replace(/\n/g, '; ');
    const r = await enter(ctx, 'notify', { disease: values[0], patientRef: values[1], onset: isoDate(values[2]), classification: values[3].toUpperCase(), details }, key);
    await step(ctx, 'notify', str(r.id), 'a0', int(r.version) || 1, null, stepKey(key, 1));
    return sent('Case reported. It leaves once it is approved.|Cas déclaré. Il part une fois approuvé.');
  },
};
const investigate: FormWire = {
  fields: [
    { l: 'Case|Cas', ty: 'select', req: true, options: async (ctx) => (await caseRows(ctx)).map((r) => ({ value: r.id, label: join(r.title, r.sub) })) }, { l: 'Investigator|Enquêteur', ty: 'text', req: true }, { l: 'To finish before|À terminer avant', ty: 'date', req: true },
    { l: 'Contacts found|Contacts trouvés', ty: 'number', req: true }, { l: 'What was found|Constats', ty: 'textarea', req: true },
  ],
  check: (v) => (count(v[3], 100_000) ? [] : [WHOLE]),
  async submit({ values, key, ctx }) {
    await enter(ctx, 'investig', { subjectRef: values[0], investigator: values[1].trim(), dueDate: isoDate(values[2]), findings: join(`${say('Contacts found|Contacts trouvés', ctx)}: ${num(values[3])}`, values[4].trim()).slice(0, 1000) }, key);
    return sent('Investigation recorded.|Enquête enregistrée.');
  },
};
const weekly: FormWire = {
  fields: [
    { l: 'Week|Semaine', ty: 'text', req: true, hint: 'For example 2026, week 51|Par exemple 2026, semaine 51' }, { l: 'Cases to report|Cas à signaler', ty: 'number', req: true }, { l: 'Deaths|Décès', ty: 'number', req: true }, { l: 'Nothing to report|Rien à signaler', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] },
  ],
  check: (v) => (!count(v[1]) || !count(v[2]) ? [WHOLE] : (v[3] === 'Yes') !== (num(v[1]) === 0 && num(v[2]) === 0) ? ['“Nothing to report” goes with 0 case and 0 death, and only then.|« Rien à signaler » va avec 0 cas et 0 décès, et seulement alors.'] : []),
  async submit({ values, key, ctx }) {
    const r = await enter(ctx, 'idsr', { week: values[0].trim(), cases: num(values[1]), deaths: num(values[2]), zeroReport: values[3].toUpperCase() }, key);
    await step(ctx, 'idsr', str(r.id), 'a0', int(r.version) || 1, null, stepKey(key, 1));
    return sent('Weekly report ready. It leaves once it is approved.|Rapport hebdomadaire prêt. Il part une fois approuvé.');
  },
};

// ---------------------------------------------------------------- community work and vaccine doses

async function communityRows(ctx: Ctx): Promise<WireRow[]> {
  return (await register('events')).map((r) => ({ id: str(r.id), title: str(r.area), sub: showDate(str(r.visitDate), ctx.lang), status: status(STATE, r.status), facts: [['Date|Date', showDate(str(r.visitDate), ctx.lang)], ['What was done|Ce qui a été fait', str(r.findings)]], raw: r }));
}
const communityVisit: FormWire = {
  fields: [
    { l: 'Health area or village|Aire de santé ou village', ty: 'text', req: true }, { l: 'Date|Date', ty: 'date', req: true }, { l: 'Households visited|Ménages visités', ty: 'number', req: true }, { l: 'Nets given|Moustiquaires données', ty: 'number', req: true },
    { l: 'Children to vaccinate|Enfants à vacciner', ty: 'number', req: true }, { l: 'Note|Note', ty: 'textarea' },
  ],
  check: (v) => [...(past(v[1]) ? [] : [FUTURE]), ...([v[2], v[3], v[4]].every((x) => count(x)) ? [] : [WHOLE])],
  async submit({ values, key, ctx }) {
    await enter(ctx, 'events', { area: values[0].trim().slice(0, 120), visitDate: isoDate(values[1]), findings: lines(ctx, [['Households visited|Ménages visités', values[2]], ['Nets given|Moustiquaires données', values[3]], ['Children to vaccinate|Enfants à vacciner', values[4]], ['Note|Note', values[5]]]).replace(/\n/g, '; ').slice(0, 1000) }, key);
    return sent('Visit recorded.|Visite enregistrée.');
  },
};
async function doseRows(ctx: Ctx): Promise<WireRow[]> {
  const all = await register('vaccine'), who = await people(all.map((r) => r.patientRef), ctx);
  return all.map((r) => ({
    id: str(r.id), title: who(r.patientRef).name, sub: join(`${say('Malaria vaccine, dose|Vaccin antipaludique, dose', ctx)} ${int(r.dose)}`, showDate(str(r.date), ctx.lang)), status: status(STATE, r.status),
    facts: [['Lot|Lot', str(r.lot)], ['Next dose|Prochaine dose', showDate(str(r.nextDose), ctx.lang)], ['Reaction seen|Réaction observée', str(r.reaction)]], raw: r,
  }));
}
const malariaDose: FormWire = {
  title: 'Malaria vaccine dose|Dose de vaccin antipaludique',
  fields: [
    { ...PATIENT, l: 'Child|Enfant' }, { l: 'Dose number|Numéro de dose', ty: 'number', req: true }, { l: 'Batch|Lot', ty: 'text', req: true }, { l: 'Date|Date', ty: 'date', req: true }, { l: 'Next dose|Prochaine dose', ty: 'date' }, { l: 'Reaction seen|Réaction observée', ty: 'text' },
  ],
  check: (v) => [...(count(v[1], 10) && num(v[1]) !== 0 ? [] : ['Check the dose number.|Vérifiez le numéro de dose.' as Bi]), ...(past(v[3]) ? [] : [FUTURE])],
  async submit({ values, key, ctx }) {
    await enter(ctx, 'vaccine', { patientRef: values[0], dose: num(values[1]), lot: values[2].trim(), date: isoDate(values[3]), nextDose: isoDate(values[4]), reaction: values[5]?.trim() }, key);
    return sent('Dose recorded.|Dose enregistrée.');
  },
};
const NO_SESSION: Bi = 'The hospital’s system has no vaccination sessions yet; only malaria vaccine doses can be recorded here.|Le système de l’hôpital n’a pas encore de séances de vaccination ; seules les doses du vaccin antipaludique s’enregistrent ici.';

export const PROGRAMMES: ScreenMap = {
  'w-programme-reports': {
    list: { load: reportRows, empty: 'No report is planned yet. The administrator sets the reports to send.|Aucun rapport n’est encore prévu. L’administrateur configure les rapports à envoyer.' },
    rowActions: { 'Programme report': reportPaper, 'Submit report': submitReport },
  },
  'w-vaccination-sessions': {
    list: { load: doseRows, empty: 'No malaria vaccine dose recorded yet. A child’s other vaccines are not in this list.|Aucune dose de vaccin antipaludique. Les autres vaccins de l’enfant ne sont pas dans cette liste.' },
    actions: { 'Record a malaria vaccine dose|Enregistrer une dose de vaccin antipaludique': malariaDose },
    rowActions: {
      'Vaccination card': doc(async (ctx, row) => {
        const p = str(rawOf(row).patientRef), all = (await register('vaccine')).filter((r) => str(r.patientRef) === p);
        return { facts: [['Child|Enfant', row?.title]], lines: all.map((r) => [`${say('Malaria vaccine|Vaccin antipaludique', ctx)} ${int(r.dose)}`, showDate(str(r.date), ctx.lang), str(r.lot), showDate(str(r.nextDose), ctx.lang)]) };
      }),
      'Record a child': missing(NO_SESSION), 'Close the session': missing(NO_SESSION), 'Open full profile|Ouvrir le dossier complet': profile,
    },
  },
  'w-prg-malaria': {
    list: { load: malariaRows, empty: 'No malaria case recorded yet.|Aucun cas de paludisme enregistré.' },
    actions: { 'Fever screening and test': fever, 'Classify and treat': treat, 'Record the outcome': outcomeForm, 'Print case register': malariaPaper }, rowActions: { 'Open full profile|Ouvrir le dossier complet': profile },
  },
  'w-prg-surveillance': {
    list: { load: caseRows, empty: 'No notifiable case.|Aucun cas à notification.' },
    actions: {
      'Report a notifiable case': reportCase, 'Investigate and contacts': investigate, 'Weekly report': weekly,
      'Print case list': doc(async (ctx) => ({ head: ['Disease|Maladie', 'Case|Cas', 'State|État'], lines: (await caseRows(ctx)).map((r) => [r.title, r.sub ?? '', r.status ? say(r.status.label, ctx) : '']) })),
      'Print weekly report': doc(async (ctx) => ({ head: ['Week|Semaine', 'Cases|Cas', 'Deaths|Décès', 'State|État'], lines: (await register('idsr')).slice(0, 12).map((r) => [str(r.week), String(int(r.cases)), String(int(r.deaths)), say(status(STATE, r.status).label, ctx)]) })),
    },
    rowActions: { 'Open full profile|Ouvrir le dossier complet': profile },
  },
  'w-prg-community': { list: { load: communityRows, empty: 'No community visit recorded yet.|Aucune visite communautaire enregistrée.' }, actions: { 'Record a community visit': communityVisit } },
};
