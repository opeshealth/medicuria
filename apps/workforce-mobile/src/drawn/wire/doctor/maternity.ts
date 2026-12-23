/** Pregnancy, labour, birth and newborn pages, and the paediatrician's own pages. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Option, ScreenMap, ScreenWire, Values, WireField, WireRow } from '../types';
import { hospitalInstant, hospitalToday, isoDate, join, num, showDate, showDateTime, showSex, showTime, stepKey, typedDate } from '../util';
import { doc, int, lines, missing, NOTE_SAVED, openVisit, paper, PATIENT, people, profile, rawOf, refuse, rows, say, sent, status, str, told, findWomen, women, writeNote, YES_NO, type Raw } from './common';
import { reportToDoctor } from './ward';

type When = { when?: (row: WireRow) => boolean };
const M = 'clinical/maternity';
const items = (path: string, params?: Record<string, string>) => mx.get<Raw[] | { items?: Raw[] }>('clinical', `${M}/${path}`, params).then((r) => rows(Array.isArray(r) ? r : r.items));
export const pregnancies = () => items('pregnancies');
export const labours = (state?: string) => items('labours', state ? { state } : undefined);
export const births = () => items('births');
const newborns = () => items('newborns');
const post = <T = Raw>(ctx: Ctx, path: string, body: Raw, key: string) => told(ctx, () => mx.command<T>('clinical', 'POST', `${M}/${path}`, { commandId: key, ...body }, key));
const id = (row: WireRow | null, k: string) => seg(str(rawOf(row)[k]));

const day = 86_400_000;
const weeks = (due: unknown): number | null => (/^\d{4}-\d{2}-\d{2}/.test(str(due)) ? Math.floor((280 - (Date.parse(str(due).slice(0, 10)) - Date.parse(hospitalToday())) / day) / 7) : null);
/** "120/80", "12/8" is not accepted: the service needs mmHg. */
const pressure = (v: string) => { const m = /^\s*(\d{2,3})\s*[/ ]\s*(\d{2,3})\s*$/.exec(v ?? ''); return m && Number(m[1]) >= 50 && Number(m[1]) <= 300 && Number(m[2]) >= 20 && Number(m[2]) <= 200 && Number(m[1]) > Number(m[2]) ? `${Number(m[1])}/${Number(m[2])}` : null; };
const badPressure = 'Write the blood pressure as 120/80.|Écrivez la tension ainsi : 120/80.';
const inside = (v: string, min: number, max: number, whole = true) => { const n = num(v); return n !== null && n >= min && n <= max && (!whole || Number.isInteger(n)); };

/** The service keeps one figure after the decimal point. */
const oneDecimal = (v: string) => { const n = num(v); return n === null ? null : Math.round(n * 10) / 10; };
/** A figure that may stay empty, but is never half-right. */
const emptyOr = (v: string | undefined, min: number, max: number) => !v?.trim() || inside(v, min, max);

// ---------------------------------------------------------------- pregnancies

const preg = (r: Raw, ctx: Ctx, who: (x: unknown) => { name: string }) => join(who(r.patientId).name, weeks(r.dueDate) !== null ? `${weeks(r.dueDate)} ${say('weeks|semaines', ctx)}` : '');
async function pregnancyRows(ctx: Ctx): Promise<WireRow[]> {
  const all = await pregnancies(), who = await people(all.map((r) => r.patientId), ctx);
  return all.map((r) => { const w = weeks(r.dueDate); return {
    id: str(r.pregnancyId), title: who(r.patientId).name, sub: join(w !== null && w >= 0 ? `${w} ${say('weeks|semaines', ctx)}` : '', who(r.patientId).age, str(r.bloodGroup)),
    status: str(r.risk) ? { label: 'Risk noted|Risque noté', tone: 'bad' } : w !== null && w >= 41 ? { label: 'Past the due date|Terme dépassé', tone: 'warn' } : { label: 'Followed|Suivie', tone: 'ok' },
    facts: [
      ['Due date|Terme prévu', showDate(str(r.dueDate), ctx.lang)], ['Pregnancies|Grossesses', int(r.gravida)], ['Births before|Accouchements antérieurs', typeof r.para === 'number' ? r.para : null], ['Blood group|Groupe sanguin', str(r.bloodGroup)],
      ['Risk|Risque', str(r.risk)], ['Registered|Enregistrée le', showDate(str(r.registeredAt), ctx.lang)],
    ],
    raw: r,
  }; });
}
const pregnancyOptions = async (ctx: Ctx): Promise<Option[]> => { const all = await pregnancies(), who = await people(all.map((r) => r.patientId), ctx); return all.map((r) => ({ value: str(r.pregnancyId), label: preg(r, ctx, who) })); };
const onePregnancy = async (ctx: Ctx, value: string) => (await pregnancies()).find((r) => str(r.pregnancyId) === value) ?? refuse(ctx, 'This pregnancy is no longer in the list.|Cette grossesse n’est plus dans la liste.');
const HIV: WireField = { l: 'HIV test|Test VIH', ty: 'select', req: true, o: ['Not tested|Non testée', 'Negative|Négatif', 'Positive|Positif'] };
const hiv = (v: string) => v.toUpperCase().replace(' ', '_');
const GROUPS: Bi[] = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const registerPregnancy: FormWire = {
  fields: [
    { l: 'Mother|Mère', ty: 'select', req: true, options: women, find: findWomen }, { l: 'Last period|Dernières règles', ty: 'date' }, { l: 'Previous pregnancies|Grossesses antérieures', ty: 'number', req: true }, { l: 'Previous births|Accouchements antérieurs', ty: 'number', req: true },
    { l: 'Blood group|Groupe sanguin', ty: 'select', o: GROUPS }, HIV, { l: 'Risk|Risque', ty: 'select', req: true, o: ['Low|Faible', 'High|Élevé'] }, { l: 'Note|Note', ty: 'textarea', req: true, when: (v) => v[6] === 'High', hint: 'Say what the risk is.|Précisez le risque.' },
  ],
  check: (v) => [
    ...(inside(v[2], 0, 29) && inside(v[3], 0, 29) && (num(v[3]) ?? 0) <= (num(v[2]) ?? 0) ? [] : ['Previous births cannot be more than previous pregnancies.|Les accouchements ne peuvent pas dépasser les grossesses antérieures.' as Bi]),
    ...(v[1] && (isoDate(v[1])! > hospitalToday() || Date.parse(hospitalToday()) - Date.parse(isoDate(v[1])!) > 310 * day) ? ['Check the date of the last period.|Vérifiez la date des dernières règles.' as Bi] : []),
  ],
  async submit({ values, key, ctx }) {
    const last = isoDate(values[1]), dueDate = last ? new Date(Date.parse(last) + 280 * day).toISOString().slice(0, 10) : null;
    const more = { ...(dueDate ? { dueDate } : {}), ...(values[4] ? { bloodGroup: values[4] } : {}) };
    // This pregnancy counts too, so it is one more than the previous ones.
    const r = await post(ctx, 'pregnancies', { patientId: values[0], gravida: (num(values[2]) ?? 0) + 1, para: num(values[3]), ...more }, key);
    await post(ctx, `pregnancies/${seg(str(r.pregnancyId) || refuse(ctx, 'Registered. Open the pregnancy to add the HIV test and the risk.|Enregistrée. Ouvrez la grossesse pour ajouter le test VIH et le risque.'))}/background`, {
      expectedVersion: 0, hivStatus: hiv(values[5]), ...(values[6] === 'High' ? { risk: values[7].trim() } : {}),
    }, stepKey(key, 1));
    return sent('Pregnancy registered.|Grossesse enregistrée.');
  },
};
const visitFields: WireField[] = [
  { l: 'Weight (kg)|Poids (kg)', ty: 'number', req: true }, { l: 'Fundal height (cm)|Hauteur utérine (cm)', ty: 'number', hint: 'Leave empty early in the pregnancy.|Laissez vide en début de grossesse.' }, { l: 'Blood pressure|Tension', ty: 'text', req: true, hint: '120/80' },
  { l: 'Baby’s heart, per minute|Cœur du bébé, par minute', ty: 'number' }, { l: 'Next visit|Prochaine visite', ty: 'date', req: true }, { l: 'Advice|Conseils', ty: 'textarea' },
];
const recordVisit: FormWire = {
  fields: visitFields,
  check: (v) => [
    ...(inside(v[0], 25, 300, false) ? [] : ['Check the weight.|Vérifiez le poids.' as Bi]), ...(emptyOr(v[1], 0, 60) ? [] : ['The fundal height is a whole number, 0 to 60.|La hauteur utérine est un nombre entier, de 0 à 60.' as Bi]),
    ...(emptyOr(v[3], 0, 260) ? [] : ['Check the baby’s heart rate.|Vérifiez le cœur du bébé.' as Bi]),
    ...(pressure(v[2]) ? [] : [badPressure as Bi]), ...((isoDate(v[4]) ?? '') < hospitalToday() ? ['The next visit is today or later.|La prochaine visite est aujourd’hui ou plus tard.' as Bi] : []),
  ],
  async submit({ values, row, key, ctx }) {
    const late = !!values[1]?.trim() && !!values[3]?.trim();
    await post(ctx, `pregnancies/${id(row, 'pregnancyId')}/visits`, {
      bloodPressure: pressure(values[2]), weightKg: oneDecimal(values[0]), nextVisitOn: isoDate(values[4]), ...(values[1]?.trim() ? { fundalHeightCm: num(values[1]) } : {}), ...(values[3]?.trim() ? { fetalHeartRate: num(values[3]) } : {}), ...(values[5]?.trim() ? { note: values[5].trim() } : {}),
    }, key).catch((e: unknown) => {
      // A hospital on an older version of the service still wants both figures.
      if (!late && e instanceof ApiError && e.status === 400) refuse(ctx, 'This hospital’s system still needs the fundal height and the baby’s heart. Add them once measured; until then write the visit in the paper card.|Le système de cet hôpital demande encore la hauteur utérine et le cœur du bébé. Ajoutez-les une fois mesurés ; d’ici là, notez la visite dans le carnet papier.');
      throw e;
    });
    return sent('Visit recorded.|Visite enregistrée.');
  },
};
const startLabour: FormWire = {
  title: 'Admit to labour|Entrée en travail', submitLabel: 'Start the labour record|Ouvrir le dossier de travail',
  fields: [{ l: 'Bed|Lit', ty: 'text', req: true }, { l: 'Waters|Liquide', ty: 'select', req: true, o: ['Intact|Intactes', 'Broken, clear|Rompues, claires', 'Broken, meconium|Rompues, méconium'] }],
  async submit({ values, row, key, ctx }) {
    await post(ctx, 'labours', { pregnancyId: str(rawOf(row).pregnancyId), bed: values[0].trim().slice(0, 40), membranes: { Intact: 'INTACT', 'Broken, clear': 'RUPTURED_CLEAR', 'Broken, meconium': 'RUPTURED_MECONIUM' }[values[1]] }, key);
    return sent('Labour record opened.|Dossier de travail ouvert.');
  },
};
const antenatalCard = doc(async (ctx) => {
  const all = await pregnancyRows(ctx);
  return { head: ['Mother|Mère', 'Weeks|Semaines', 'Due date|Terme prévu', 'Risk|Risque'], lines: all.map((r) => { const x = rawOf(r); return [r.title, str(weeks(x.dueDate)), showDate(str(x.dueDate), ctx.lang), str(x.risk)]; }) };
});

// ---------------------------------------------------------------- labour

async function labourRows(ctx: Ctx, state = 'ACTIVE'): Promise<WireRow[]> {
  const all = await labours(state), who = await people(all.map((r) => r.patientId), ctx);
  return all.map((r) => ({
    id: str(r.labourId), title: who(r.patientId).name,
    sub: join(!!r.bed && `${say('Bed|Lit', ctx)} ${str(r.bed)}`, r.lastDilationCm != null ? `${str(r.lastDilationCm)} cm` : '', r.lastFetalHeartRate ? `${say('baby’s heart|cœur du bébé', ctx)} ${str(r.lastFetalHeartRate)}` : ''),
    status: r.theatreCallId || r.theatreCalledAt ? { label: 'Caesarean called|Césarienne demandée', tone: 'bad' } : r.lastAlert ? { label: 'Check now|À voir maintenant', tone: 'bad' } : { label: 'In labour|En travail', tone: 'ok' },
    facts: [['Started|Début', showDateTime(str(r.startedAt), ctx.lang)], ['Cervix (cm)|Col (cm)', str(r.lastDilationCm)], ['Baby’s heart|Cœur du bébé', str(r.lastFetalHeartRate)], ['Blood pressure|Tension', str(r.lastBloodPressure)], ['Theatre called|Bloc appelé', showTime(str(r.theatreCalledAt), ctx.lang)], ['Why|Motif', str(r.theatreIndication)]],
    raw: r,
  }));
}
const partograph: FormWire = {
  fields: [
    { l: 'Baby’s heart, per minute|Cœur du bébé, par minute', ty: 'number', req: true }, { l: 'Cervix (cm)|Col (cm)', ty: 'number', req: true }, { l: 'Contractions in 10 minutes|Contractions en 10 minutes', ty: 'number', req: true },
    { l: 'Blood pressure, top|Tension, maximum', ty: 'number', req: true }, { l: 'Blood pressure, bottom|Tension, minimum', ty: 'number', req: true }, { l: 'Waters|Liquide', ty: 'select', req: true, o: ['Intact|Intact', 'Clear|Clair', 'Meconium|Méconium', 'Blood|Sang'] },
  ],
  check: (v) => [
    ...(inside(v[0], 0, 250) ? [] : ['Check the baby’s heart rate.|Vérifiez le cœur du bébé.' as Bi]), ...(inside(v[1], 0, 10, false) ? [] : ['The cervix is between 0 and 10 cm.|Le col est entre 0 et 10 cm.' as Bi]),
    ...(inside(v[2], 0, 15) ? [] : ['Contractions are between 0 and 15.|Les contractions sont entre 0 et 15.' as Bi]), ...(pressure(`${v[3]}/${v[4]}`) ? [] : ['Check the blood pressure.|Vérifiez la tension.' as Bi]),
  ],
  async submit({ values, row, key, ctx }) {
    const water = { Intact: 'Intact|Intact', Clear: 'Clear|Clair', Meconium: 'Meconium|Méconium', Blood: 'Blood|Sang' }[values[5]] ?? values[5];
    const r = await post(ctx, `labours/${id(row, 'labourId')}/readings`, { dilationCm: oneDecimal(values[1]), fetalHeartRate: num(values[0]), contractionsPer10Min: num(values[2]), bloodPressure: pressure(`${values[3]}/${values[4]}`), note: `${say('Waters|Liquide', ctx)}: ${say(water, ctx)}` }, key);
    return r.alert || r.lastAlert ? sent('Recorded. This reading is outside the safe range: call the doctor.|Enregistré. Cette mesure est hors des limites : appelez le médecin.') : sent('Partograph updated.|Partogramme mis à jour.');
  },
};
const callDoctor: FormWire = { note: 'This only records a message. Call the doctor by phone as well.|Ceci enregistre seulement un message. Appelez aussi le médecin par téléphone.', submit: ({ values, row, key, ctx }) => reportToDoctor(ctx, str(rawOf(row).patientId), '', values[0], key) };
const bornAt = (time: string) => { const d = typedDate(hospitalToday()), t = hospitalInstant(d, time); if (!t) return null; return t <= new Date().toISOString() ? t : new Date(Date.parse(t) - day).toISOString(); };
const recordBirth: FormWire & When = {
  fields: [
    { l: 'How born|Mode', ty: 'select', req: true, o: ['Normal birth|Voie basse', 'Vacuum|Ventouse', 'Caesarean|Césarienne'] }, { l: 'The baby is|Le bébé est', ty: 'select', req: true, o: ['Born alive|Né vivant', 'Stillborn|Mort-né'] },
    { l: 'Sex of the baby|Sexe du bébé', ty: 'select', req: true, o: ['Female|Féminin', 'Male|Masculin'] }, { l: 'Birth weight (kg)|Poids de naissance (kg)', ty: 'number', req: true }, { l: 'Apgar at 1 minute|Apgar à 1 minute', ty: 'number', req: true }, { l: 'Apgar at 5 minutes|Apgar à 5 minutes', ty: 'number', req: true },
    { l: 'Blood loss (mL)|Pertes de sang (mL)', ty: 'number', req: true }, { l: 'Placenta complete|Placenta complet', ty: 'select', req: true, o: YES_NO }, { l: 'Time of birth|Heure de naissance', ty: 'time', req: true }, { l: 'Another baby is still to come|Un autre bébé doit encore naître', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] },
  ],
  note: 'A time later than now is taken as yesterday.|Une heure plus tardive que maintenant est comprise comme hier.',
  check: (v) => [
    ...(inside(v[3], 0.2, 7, false) ? [] : ['The weight is in kilograms, for example 3.2.|Le poids est en kilogrammes, par exemple 3,2.' as Bi]), ...(inside(v[4], 0, 10) && inside(v[5], 0, 10) ? [] : ['Apgar is between 0 and 10.|L’Apgar est entre 0 et 10.' as Bi]),
    ...(inside(v[6], 0, 10000) ? [] : ['Check the blood loss.|Vérifiez les pertes de sang.' as Bi]),
  ],
  async submit({ values, row, key, ctx }) {
    await post(ctx, `labours/${id(row, 'labourId')}/birth`, {
      mode: { 'Normal birth': 'NORMAL', Vacuum: 'ASSISTED', Caesarean: 'CAESAREAN' }[values[0]], outcome: values[1] === 'Born alive' ? 'LIVE_BIRTH' : 'STILLBIRTH', babySex: values[2] === 'Female' ? 'F' : 'M', weightGrams: Math.round((num(values[3]) ?? 0) * 1000),
      apgar1: num(values[4]), apgar5: num(values[5]), bloodLossMl: num(values[6]), placentaComplete: values[7] === 'Yes', bornAt: bornAt(values[8]), lastBaby: values[9] === 'No', ...(int(rawOf(row).babies) > 0 ? { additionalBaby: true } : {}),
    }, key);
    return sent('Birth recorded. Check the tags, then notify the birth.|Naissance enregistrée. Vérifiez les bracelets, puis déclarez la naissance.');
  },
};
const checkFieldsOf: WireField[] = [
  { l: 'Blood loss since the birth (mL)|Pertes de sang depuis la naissance (mL)', ty: 'number' }, { l: 'Blood pressure|Tension', ty: 'text', req: true, hint: '120/80' }, { l: 'Pulse|Pouls', ty: 'number', req: true },
  { l: 'Womb|Utérus', ty: 'select', req: true, o: ['Firm|Tonique', 'Soft|Mou'] }, { l: 'Breastfeeding|Allaitement', ty: 'select', req: true, o: ['Started|Commencé', 'Difficulty|Difficile', 'Not breastfeeding|Pas d’allaitement'] },
  { l: 'Baby|Bébé', ty: 'select', req: true, o: ['Breathing well, warm|Respire bien, au chaud', 'Needs the doctor|Doit voir le médecin'] },
];
const both = (ctx: Ctx, fields: WireField[], i: number, v: Values) => say(fields[i].o?.find((o) => o.startsWith(`${v[i]}|`)) ?? v[i], ctx);
const postnatal: FormWire = {
  fields: checkFieldsOf,
  check: (v) => [...(emptyOr(v[0], 0, 10000) ? [] : ['Check the blood loss.|Vérifiez les pertes de sang.' as Bi]), ...(pressure(v[1]) ? [] : [badPressure as Bi]), ...(inside(v[2], 20, 250) ? [] : ['Check the pulse.|Vérifiez le pouls.' as Bi])],
  async submit({ values, row, key, ctx }) {
    await post(ctx, `births/${id(row, 'birthId')}/checks`, {
      mother: `${say('Womb|Utérus', ctx)}: ${both(ctx, checkFieldsOf, 3, values)}. ${say('Breastfeeding|Allaitement', ctx)}: ${both(ctx, checkFieldsOf, 4, values)}`, baby: both(ctx, checkFieldsOf, 5, values),
      ...(values[0]?.trim() ? { bloodLossMl: num(values[0]) } : {}), bloodPressure: pressure(values[1]), pulse: num(values[2]),
    }, key);
    return values[3] === 'Soft' || values[5] === 'Needs the doctor' ? sent('Check recorded. Call the doctor now.|Contrôle enregistré. Appelez le médecin maintenant.') : sent('Check recorded.|Contrôle enregistré.');
  },
};
/** "Decide delivery": a caesarean calls theatre at once; the other decisions are written in the woman's visit. */
async function decide(ctx: Ctx, labour: Raw, decision: Bi, findings: string, reason: string, key: string) {
  const text = lines(ctx, [['Decision in labour|Décision en salle de travail', say(decision, ctx)], ['Findings|Constats', findings], ['Reason|Motif', reason]]);
  if (/^Caesarean/.test(decision)) {
    await post(ctx, `labours/${seg(str(labour.labourId))}/caesarean`, { indication: join(reason, findings).slice(0, 500) }, key);
    return sent('Theatre has been called for a caesarean.|Le bloc est appelé pour une césarienne.');
  }
  const p = str(labour.patientId).toLowerCase();
  await writeNote(ctx, p, await openVisit(p, ctx), text, key);
  return sent(NOTE_SAVED);
}
const DECISIONS: Bi[] = ['Continue labour|Poursuivre le travail', 'Speed up labour|Accélérer le travail', 'Caesarean section|Césarienne'];
const decideDelivery: FormWire = {
  fields: [{ l: 'Decision|Décision', ty: 'select', req: true, o: DECISIONS }, { l: 'Reason|Motif', ty: 'textarea', req: true }, { l: 'I have examined the patient and read the partograph|J’ai examiné la patiente et lu le partogramme', ty: 'checkbox', req: true }],
  submit: ({ values, row, key, ctx }) => decide(ctx, rawOf(row), DECISIONS.find((d) => d.startsWith(`${values[0]}|`))!, '', values[1].trim(), key),
};
const LABOUR_DECISIONS: Bi[] = ['Continue and watch|Poursuivre et surveiller', 'Speed up labour|Accélérer le travail', 'Assisted birth|Extraction instrumentale', 'Caesarean|Césarienne'];
const labourDecision: FormWire = {
  fields: [
    { l: 'Patient|Patiente', ty: 'select', req: true, options: async (ctx) => (await labourRows(ctx)).map((r) => ({ value: r.id, label: join(r.title, r.sub) })), hint: 'Women in labour now.|Femmes en travail maintenant.' },
    { l: 'Findings|Constats', ty: 'textarea', req: true }, { l: 'Decision|Décision', ty: 'select', req: true, o: LABOUR_DECISIONS }, { l: 'Reason|Motif', ty: 'textarea', req: true },
  ],
  async submit({ values, key, ctx }) {
    const l = (await labours('ACTIVE')).find((r) => str(r.labourId) === values[0]) ?? refuse(ctx, 'This labour is already finished.|Ce travail est déjà terminé.');
    return decide(ctx, l, LABOUR_DECISIONS.find((d) => d.startsWith(`${values[2]}|`))!, values[1].trim(), values[3].trim(), key);
  },
};

// ---------------------------------------------------------------- births and newborns

const MODE: Record<string, Bi> = { NORMAL: 'Normal birth|Voie basse', ASSISTED: 'Assisted birth|Extraction instrumentale', CAESAREAN: 'Caesarean|Césarienne' };
const kg = (g: unknown) => (int(g) ? `${(int(g) / 1000).toFixed(2)} kg` : '');
async function birthRows(ctx: Ctx): Promise<WireRow[]> {
  const all = await births(), who = await people(all.map((r) => r.motherPatientId), ctx);
  return all.map((r) => ({
    id: str(r.birthId), title: who(r.motherPatientId).name, sub: join(str(r.babyName), showDateTime(str(r.bornAt), ctx.lang), showSex(str(r.babySex), ctx.lang), kg(r.weightGrams)),
    status: str(r.outcome) === 'STILLBIRTH' ? { label: 'Stillborn|Mort-né', tone: 'plain' } : r.notified === true || r.notifiedAt ? { label: 'Notified|Déclarée', tone: 'ok' } : { label: 'To notify|À déclarer', tone: 'warn' },
    facts: [['How born|Mode', MODE[str(r.mode)] ? say(MODE[str(r.mode)], ctx) : ''], ['Baby’s record|Dossier du bébé', str(r.babyRecordNo)], ['Apgar|Apgar', join(str(r.apgar1), str(r.apgar5)).replace(' · ', ' / ')], ['Blood loss (mL)|Pertes de sang (mL)', str(r.bloodLossMl)], ['Notified|Déclarée le', showDateTime(str(r.notifiedAt), ctx.lang)]],
    raw: r,
  }));
}
const birthPaper = { ...doc(async (ctx: Ctx, row: WireRow | null) => {
  const r = rawOf(row), born = r.birthId ? r : (await births()).find((x) => str(x.labourId) === str(r.labourId)) ?? refuse(ctx, 'No birth is recorded for this labour yet.|Aucune naissance n’est encore enregistrée pour ce travail.');
  const who = await people([born.motherPatientId], ctx);
  return { number: str(born.babyRecordNo), facts: [
    ['Mother|Mère', who(born.motherPatientId).name], ['Baby’s name|Nom du bébé', str(born.babyName)], ['Born|Né(e) le', showDateTime(str(born.bornAt), ctx.lang)], ['Sex|Sexe', showSex(str(born.babySex), ctx.lang)], ['Weight|Poids', kg(born.weightGrams)],
    ['How born|Mode', MODE[str(born.mode)] ? say(MODE[str(born.mode)], ctx) : ''], ['Notified|Déclarée le', showDateTime(str(born.notifiedAt), ctx.lang)],
  ] };
}) };
const live = (row: WireRow) => str(rawOf(row).outcome) !== 'STILLBIRTH';
const notified = (row: WireRow) => rawOf(row).notified === true || !!rawOf(row).notifiedAt;
const notify: FormWire & When = {
  when: (row) => !notified(row), submitLabel: 'Notify the birth|Déclarer la naissance',
  fields: [{ l: 'Baby’s name|Nom du bébé', ty: 'text', req: true }, { l: 'Parents have checked the details|Les parents ont vérifié les informations', ty: 'checkbox', req: true }],
  initial: (_ctx, row) => ({ 0: str(rawOf(row).babyName) }),
  async submit({ values, row, key, ctx }) {
    const r = rawOf(row), name = values[0].trim();
    if (r.newbornId && name !== str(r.babyName)) await post(ctx, `newborns/${id(row, 'newbornId')}/confirmation`, { bornAt: r.bornAt, sex: r.babySex, weightGrams: r.weightGrams, reasonCode: 'PARENTS_CONFIRMED', babyName: name }, stepKey(key, 1));
    await post(ctx, `births/${id(row, 'birthId')}/notification`, {}, key);
    return sent('Birth notified.|Naissance déclarée.');
  },
};
const birthRegister = doc(async (ctx) => {
  const all = await births(), who = await people(all.map((r) => r.motherPatientId), ctx);
  return { facts: [['Printed|Imprimé le', showDate(hospitalToday(), ctx.lang)]], lines: all.map((r) => [showDate(str(r.bornAt), ctx.lang), who(r.motherPatientId).name, showSex(str(r.babySex), ctx.lang), kg(r.weightGrams), showTime(str(r.bornAt), ctx.lang)]) };
});
async function newbornRows(ctx: Ctx): Promise<WireRow[]> {
  const all = await newborns(), who = await people(all.map((r) => r.motherPatientId), ctx);
  return all.map((r) => ({
    id: str(r.newbornId), title: str(r.babyName) || `${say('Baby of|Bébé de', ctx)} ${who(r.motherPatientId).name}`, sub: join(showDateTime(str(r.bornAt), ctx.lang), showSex(str(r.sex), ctx.lang), kg(r.weightGrams)),
    status: r.tagApplied === true && r.motherChecked === true ? { label: 'Tags checked|Bracelets vérifiés', tone: 'ok' } : { label: 'Tags to check|Bracelets à vérifier', tone: 'warn' },
    facts: [['Mother|Mère', who(r.motherPatientId).name], ['Baby’s record|Dossier du bébé', str(r.babyRecordNo)], ['Tags checked|Bracelets vérifiés le', showDateTime(str(r.tagCheckedAt), ctx.lang)]], raw: r,
  }));
}
const babyOptions = async (ctx: Ctx) => (await newbornRows(ctx)).map((r) => ({ value: r.id, label: join(r.title, r.sub) }));
const babyCheckFields: WireField[] = [
  { l: 'Baby|Bébé', ty: 'select', req: true, options: babyOptions }, { l: 'Weight (g)|Poids (g)', ty: 'number' }, { l: 'Temperature (°C)|Température (°C)', ty: 'number', req: true }, { l: 'Feeding|Alimentation', ty: 'text', req: true },
  { l: 'Vitamin K given|Vitamine K donnée', ty: 'select', req: true, o: YES_NO }, { l: 'Mother|Mère', ty: 'text', req: true, hint: 'How the mother is.|Comment va la mère.' }, { l: 'Note|Note', ty: 'textarea' },
];
const newbornCheck: FormWire = {
  fields: babyCheckFields, check: (v) => (inside(v[2], 30, 45, false) ? [] : ['Check the temperature.|Vérifiez la température.']),
  async submit({ values, key, ctx }) {
    const b = (await newborns()).find((r) => str(r.newbornId) === values[0]) ?? refuse(ctx, 'This baby is no longer in the list.|Ce bébé n’est plus dans la liste.'), path = `births/${seg(str(b.birthId))}`;
    await post(ctx, `${path}/checks`, { mother: values[5].trim(), baby: lines(ctx, [['Temperature|Température', `${values[2]} °C`], ['Weight|Poids', values[1] && `${values[1]} g`], ['Feeding|Alimentation', values[3]], ['Note|Note', values[6]]]).replace(/\n/g, '; ') }, key);
    if (values[4] === 'Yes') { const k = stepKey(key, 1); await post(ctx, `${path}/care`, { care: 'VITAMIN_K' }, k).catch((e: unknown) => { if ((e as { status?: number }).status !== 409) throw e; }); }
    return sent('Newborn check recorded.|Examen du nouveau-né enregistré.');
  },
};
const tagCheck: FormWire = {
  fields: [{ l: 'Baby|Bébé', ty: 'select', req: true, options: babyOptions }, { l: 'I read the mother’s tag and it is this mother|J’ai lu le bracelet de la mère : c’est bien elle', ty: 'checkbox', req: true }, { l: 'The baby wears the matching tag|Le bébé porte le bracelet correspondant', ty: 'checkbox', req: true }],
  note: 'If the tags do not match, do not send this. Stop and call the midwife in charge.|Si les bracelets ne correspondent pas, n’envoyez pas. Arrêtez et appelez la sage-femme responsable.',
  async submit({ values, key, ctx }) { await post(ctx, `newborns/${seg(values[0])}/tag-check`, { motherChecked: values[1] === 'yes', tagApplied: values[2] === 'yes' }, key); return sent('Tags checked.|Bracelets vérifiés.'); },
};

// ---------------------------------------------------------------- reviews written as a note in the visit

/** A review the hospital has no separate form for yet: written, word for word, in the patient's open visit. */
export const asNote = (title: Bi, fields: WireField[]): FormWire => ({
  fields, note: 'This is written as a note in the patient’s open visit.|Ceci est écrit comme une note dans la visite ouverte du patient.',
  async submit({ values, key, ctx }) {
    const text = lines(ctx, fields.slice(1).map((f, i): [Bi, string] => [f.l, f.o ? both(ctx, fields, i + 1, values) : values[i + 1]]));
    await writeNote(ctx, values[0], await openVisit(values[0], ctx), `${say(title, ctx)}\n${text}`, key);
    return sent(NOTE_SAVED);
  },
});
const CHILD: WireField = { ...PATIENT, l: 'Child|Enfant' };
const WOMAN: WireField = { l: 'Patient|Patiente', ty: 'select', req: true, options: women, find: findWomen };
const riskReview: FormWire = {
  fields: [
    { l: 'Patient|Patiente', ty: 'select', req: true, options: pregnancyOptions }, HIV, { l: 'Protein in urine|Protéines dans les urines', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui', 'Not done|Non fait'] }, { l: 'Previous caesarean|Césarienne antérieure', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] },
    { l: 'Risk|Risque', ty: 'select', req: true, o: ['Low|Faible', 'High|Élevé'] }, { l: 'Plan|Conduite', ty: 'textarea', req: true },
  ],
  async submit({ values, key, ctx }) {
    const p = await onePregnancy(ctx, values[0]);
    const risk = values[4] === 'High' ? join(say('High risk|Risque élevé', ctx), values[2] === 'Yes' && say('protein in urine|protéines dans les urines', ctx), values[3] === 'Yes' && say('previous caesarean|césarienne antérieure', ctx), values[5].trim()).slice(0, 1000) : '';
    await post(ctx, `pregnancies/${seg(values[0])}/background`, { expectedVersion: versionFor(key, p), hivStatus: hiv(values[1]), ...(risk ? { risk } : {}) }, key);
    return sent('Risk review recorded.|Évaluation enregistrée.');
  },
};
const versions = new Map<string, number>();
const versionFor = (key: string, p: Raw) => { const v = versions.get(key) ?? int(p.backgroundVersion); versions.set(key, v); return v; };
const postnatalReviewFields: WireField[] = [
  { l: 'Patient|Patiente', ty: 'select', req: true, options: async (ctx) => (await birthRows(ctx)).map((r) => ({ value: r.id, label: join(r.title, r.sub) })), hint: 'Mothers with a recorded birth.|Mères dont la naissance est enregistrée.' },
  { l: 'Bleeding|Saignement', ty: 'select', req: true, o: ['Normal|Normal', 'Heavy|Abondant'] }, { l: 'Blood pressure|Tension', ty: 'text', req: true, hint: '120/80' }, { l: 'Temperature (°C)|Température (°C)', ty: 'number', req: true },
  { l: 'Breastfeeding|Allaitement', ty: 'text', req: true }, { l: 'Baby|Bébé', ty: 'text', req: true, hint: 'How the baby is.|Comment va le bébé.' }, { l: 'Plan|Conduite', ty: 'textarea', req: true },
];
const postnatalReview: FormWire = {
  fields: postnatalReviewFields, check: (v) => [...(pressure(v[2]) ? [] : [badPressure as Bi]), ...(inside(v[3], 30, 45, false) ? [] : ['Check the temperature.|Vérifiez la température.' as Bi])],
  async submit({ values, key, ctx }) {
    await post(ctx, `births/${seg(values[0])}/checks`, {
      mother: lines(ctx, [['Bleeding|Saignement', both(ctx, postnatalReviewFields, 1, values)], ['Breastfeeding|Allaitement', values[4]], ['Plan|Conduite', values[6]]]).replace(/\n/g, '; '), baby: values[5].trim(), bloodPressure: pressure(values[2]), temperatureC: oneDecimal(values[3]),
    }, key);
    return values[1] === 'Heavy' ? sent('Review recorded. Heavy bleeding: act now.|Bilan enregistré. Saignement abondant : agissez maintenant.') : sent('Review recorded.|Bilan enregistré.');
  },
};
const NO_CHILD_LIST = 'Choose the child in the form. What you write goes into the child’s open visit.|Choisissez l’enfant dans le formulaire. Ce que vous écrivez va dans sa visite ouverte.';
const VACCINE = 'The hospital’s system has no child vaccination register a phone can write to yet. Use the paper card.|Le système de l’hôpital n’a pas encore de registre de vaccination accessible depuis un téléphone. Utilisez le carnet papier.';

const antenatal: ScreenWire = {
  list: { load: pregnancyRows, empty: 'No pregnancy is followed here yet.|Aucune grossesse n’est encore suivie ici.' },
  actions: { 'Register a pregnancy': registerPregnancy },
  rowActions: { 'Open full profile': profile, 'Record visit': recordVisit, 'Admit to labour|Entrée en travail': startLabour, 'Ultrasound report': paper },
};
export const MATERNITY: ScreenMap = {
  'w-antenatal-anc-': antenatal,
  'w-labour-ward': {
    list: { load: (ctx) => labourRows(ctx), empty: 'Nobody is in labour now.|Personne n’est en travail en ce moment.' },
    rowActions: {
      'Open full profile': profile, 'Record partograph': partograph, 'Call the doctor': callDoctor, 'Decide delivery': decideDelivery, 'Record the birth': recordBirth, 'Birth notification': birthPaper, 'Wristband label': paper, 'Ward round sheet': paper,
      'Postnatal check': missing('Open “Births” to check the mother and baby after the birth.|Ouvrez « Naissances » pour contrôler la mère et le bébé après la naissance.'),
    },
  },
  'w-births': {
    list: { load: birthRows, empty: 'No birth recorded yet.|Aucune naissance enregistrée.' },
    rowActions: { 'Open full profile': profile, 'Birth notification': birthPaper, 'Register birth': { ...notify, when: (row) => !notified(row) && live(row) }, 'Postnatal check|Contrôle après la naissance': { ...postnatal, title: 'Postnatal check|Contrôle après la naissance' } },
  },
  'w-mat-newborns': {
    list: { load: newbornRows, empty: 'No newborn yet.|Aucun nouveau-né.' }, actions: { 'Newborn check': newbornCheck, 'Check mother and tags': tagCheck, 'Print birth register': birthRegister },
    rowActions: { 'Open the mother’s profile|Ouvrir le dossier de la mère': profile },
  },
  'w-obs-risk': {
    list: { load: pregnancyRows, empty: 'No pregnancy is followed here yet.|Aucune grossesse n’est encore suivie ici.' },
    actions: { 'Pregnancy risk review': riskReview, 'Labour decision': labourDecision, 'Book a caesarean': missing('Theatre does not take planned caesareans from a phone yet. For a woman in labour, use “Labour decision”.|Le bloc ne reçoit pas encore les césariennes programmées depuis un téléphone. Pour une femme en travail, utilisez « Décision en salle de travail ».'), 'Print antenatal card': antenatalCard },
    rowActions: { 'Record visit|Saisir une visite': { ...recordVisit, title: 'Record visit|Saisir une visite' }, 'Open full profile|Ouvrir le dossier complet': profile },
  },
  'w-obs-after': {
    list: { load: birthRows, empty: 'No birth recorded yet.|Aucune naissance enregistrée.' },
    actions: {
      'Postnatal review': postnatalReview,
      'Family planning': asNote('Family planning|Planification familiale', [WOMAN, { l: 'Method chosen|Méthode choisie', ty: 'text', req: true }, { l: 'Counselling given|Conseils donnés', ty: 'select', req: true, o: YES_NO }, { l: 'Next visit|Prochaine visite', ty: 'date' }]),
      'Print delivery summary': missing('Open a birth in the list, then “Delivery summary”.|Ouvrez une naissance dans la liste, puis « Compte rendu d’accouchement ».'),
    },
    rowActions: { 'Postnatal check|Contrôle après la naissance': { ...postnatal, title: 'Postnatal check|Contrôle après la naissance' }, 'Open full profile|Ouvrir le dossier complet': profile },
  },
  'w-ped-growth': {
    noList: NO_CHILD_LIST,
    actions: {
      'Growth and nutrition': asNote('Growth and nutrition|Croissance et nutrition', [CHILD, { l: 'Weight (kg)|Poids (kg)', ty: 'number', req: true }, { l: 'Height (cm)|Taille (cm)', ty: 'number', req: true }, { l: 'Head size (cm)|Périmètre crânien (cm)', ty: 'number' }, { l: 'Arm band (mm)|Périmètre brachial (mm)', ty: 'number' }, { l: 'Swelling of both feet|Œdèmes des deux pieds', ty: 'select', req: true, o: ['No|Non', 'Yes|Oui'] }]),
      'Record a vaccine': missing(VACCINE), 'Print growth record': paper, 'Print vaccination card': paper,
    },
  },
  'w-ped-sick': {
    noList: NO_CHILD_LIST,
    actions: {
      'Sick child assessment': asNote('Sick child assessment|Évaluation de l’enfant malade', [
        CHILD, { l: 'Danger signs|Signes de danger', ty: 'select', req: true, o: ['None|Aucun', 'Cannot drink|Ne peut pas boire', 'Convulsions|Convulsions', 'Very sleepy|Très somnolent'] }, { l: 'Cough or breathing|Toux ou respiration', ty: 'text', req: true },
        { l: 'Diarrhoea|Diarrhée', ty: 'text', req: true }, { l: 'Fever|Fièvre', ty: 'text', req: true }, { l: 'Plan|Conduite', ty: 'textarea', req: true },
      ]),
      'Weight-based dose': missing('Doses are worked out and checked when you prescribe in the consultation. This page does not calculate a dose.|Les doses sont calculées et vérifiées lors de la prescription, en consultation. Cette page ne calcule pas de dose.'),
      'Guardian and consent': asNote('Guardian and consent|Tuteur et consentement', [CHILD, { l: 'Guardian’s name|Nom du tuteur', ty: 'text', req: true }, { l: 'Relation|Lien', ty: 'text', req: true }, { l: 'Telephone|Téléphone', ty: 'tel' }, { l: 'Consent given|Consentement donné', ty: 'select', req: true, o: YES_NO }, { l: 'Concern for the child|Inquiétude pour l’enfant', ty: 'textarea' }]),
    },
  },
};
const deliverySummary = { ...doc(async (ctx: Ctx, row: WireRow | null) => { const r = await birthPaper.load(ctx, row); return { facts: r.facts?.slice(0, 1), lines: [...(r.facts ?? []).slice(1), ...(row?.facts ?? [])].filter(([, v]) => v).map(([l, v]) => [say(l, ctx), String(v)]) }; }) };
MATERNITY['w-obs-after'].rowActions!['Delivery summary|Compte rendu d’accouchement'] = deliverySummary;
