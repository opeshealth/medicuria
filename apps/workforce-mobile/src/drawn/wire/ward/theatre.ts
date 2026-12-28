/** Theatre: today's list, booking, anaesthesia chart, instrument sets, sterilisation. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { activeOf, DECEASED, getConfig, listCases, needsNewTime, type CaseRow, type ConfigRow } from '../../../theatre/api';
import { getStaffDirectory } from '../../../ward/api';
import type { Bi } from '../../spec';
import { by, doc, int, missing, opens, findPatients, patientOptions, people, profile, rawOf, rows, say, sent, str, words, type Raw } from '../doctor/common';
import { recordNo } from '../shared/common';
import type { Ctx, FormWire, HomeWire, Option, ScreenMap, Tone, Values, WireField, WireRow } from '../types';
import { hospitalInstant, hospitalToday, join, num, showDate, showDateTime, showTime, stepKey, typedDate } from '../util';
import { asked, orNone, pressure, pressureProblem, ranges, refused, todayAt } from './common';
import { beforeTheatre, consentForm, operationRecord } from './papers';
import { sendToWard } from './toWard';
import { lines, WARD } from './ward';

const M = 'operations/M14', C = `${M}/cssd`;
const op = (ctx: Ctx, path: string, body: Raw, key: string) => asked(ctx, () => mx.command<Raw>('operations', 'POST', path, { commandId: key, ...body }, key));
const get = (path: string) => mx.get<Raw>('operations', path);

// ---------------------------------------------------------------- operations

const STATE: Record<string, [Bi, Tone]> = {
  PROPOSED: ['No time yet|Sans horaire', 'warn'], BOOKED: ['Booked|Programmé', 'info'], PRE_OP_VERIFIED: ['Ready|Prêt', 'ok'], IN_PROCEDURE: ['In theatre|Au bloc', 'bad'],
  RECOVERY: ['Recovery|Réveil', 'warn'], COMPLETED: ['Done|Terminé', 'plain'], CANCELLED: ['Cancelled|Annulé', 'plain'],
};
const SIDE: Record<string, Bi> = { LEFT: 'Left|Gauche', RIGHT: 'Right|Droite', BILATERAL: 'Both sides|Deux côtés', MIDLINE: 'Middle|Milieu' };
const URGENCY: Record<string, Bi> = { ELECTIVE: 'Planned|Programmée', URGENT: 'Urgent|Urgente', EMERGENCY: 'Emergency|Urgence vitale' };
const OPEN = ['PROPOSED', 'BOOKED', 'PRE_OP_VERIFIED', 'IN_PROCEDURE', 'RECOVERY'], USES_SETS = ['BOOKED', 'PRE_OP_VERIFIED', 'IN_PROCEDURE'];
/** Read step by step: the service lists the oldest first and stops at 200, so finished operations would hide today's. */
async function cases(ctx: Ctx, states = OPEN, keep: (c: CaseRow) => boolean = () => true): Promise<WireRow[]> {
  const [all, config, staff] = await Promise.all([Promise.all(states.map((state) => listCases({ state, limit: 200 }))).then((x) => x.flat()), orNone(getConfig(), []), orNone(getStaffDirectory(), [])]);
  const list = all.filter(keep).sort((a, b) => (a.scheduledStart ?? '9').localeCompare(b.scheduledStart ?? '9')), who = await people(list.map((c) => c.patientRef), ctx);
  const named = (kind: string, code: string | null) => { const c = config.find((x) => x.kind === kind && x.code === code); return c ? by(ctx, c.labelEn, c.labelFr) : words(code); };
  return list.map((c): WireRow => {
    // An emergency took the room: the old time and room no longer stand, whatever was already checked.
    const waits = needsNewTime(c), start = waits ? null : c.scheduledStart, room = waits ? '' : named('ROOM', c.roomCode);
    const s: [Bi, Tone] | undefined = waits ? ['Needs a new time|À reprogrammer', 'bad'] : STATE[c.state], surgeon = staff.find((x) => x.userRef?.toLowerCase() === c.surgeonId?.toLowerCase())?.displayName, ready = !['PROPOSED', 'BOOKED'].includes(c.state) || !!c.readinessConfirmed;
    return { id: c.caseId, title: who(c.patientRef).name, raw: { ...c, patientId: c.patientRef }, urgent: c.priority === 'EMERGENCY' && !['COMPLETED', 'CANCELLED'].includes(c.state), status: { label: s?.[0] ?? 'Open|Ouvert', tone: s?.[1] ?? 'plain' },
      sub: join(c.patientDeceased === true && say(DECEASED, ctx), named('PROCEDURE', c.procedureCode), SIDE[c.laterality] && say(SIDE[c.laterality], ctx), showDateTime(start, ctx.lang), room),
      tags: [...(start ? ['Booked'] : []), ready ? 'Ready' : 'Not ready'],
      facts: [['Procedure|Intervention', named('PROCEDURE', c.procedureCode)], ['Side|Côté', SIDE[c.laterality] && say(SIDE[c.laterality], ctx)], ['Surgeon|Chirurgien', surgeon], ['Room|Salle', room],
        ['Time|Heure', [showDateTime(start, ctx.lang), start && showTime(c.scheduledEnd, ctx.lang)].filter(Boolean).join(' – ')], ['Urgency|Urgence', URGENCY[c.priority] && say(URGENCY[c.priority], ctx)], ['Record number|N° de dossier', recordNo(str(c.patientRef).toLowerCase())], ['Age and sex|Âge et sexe', who(c.patientRef).line], ['Needs|Besoins', c.resourceNeeds]] };
  });
}
const today = (c: CaseRow) => !!c.scheduledStart && showDate(c.scheduledStart, 'en') === typedDate(hospitalToday());
const checklist = opens((row) => (row ? `/(staff)/theatre/${encodeURIComponent(row.id)}` : '/(staff)/theatre'));
const inState = (...s: string[]) => (row: WireRow) => s.includes(str(rawOf(row).state));
const listPaper = doc(async (ctx) => {
  const r = await cases(ctx, OPEN, today), fact = (x: WireRow, l: string) => str(x.facts?.find(([k]) => k.startsWith(`${l}|`))?.[1]);
  return { facts: [['Date', showDate(hospitalToday(), ctx.lang)], ['Operations|Interventions', r.length]], head: ['Time|Heure', 'Patient', 'Procedure|Intervention', 'Surgeon|Chirurgien', 'Step|Étape'],
    lines: r.map((x) => [needsNewTime(x.raw as CaseRow) ? '' : showTime(str(rawOf(x).scheduledStart), ctx.lang), x.title, join((x.raw as CaseRow).patientDeceased === true && say(DECEASED, ctx), fact(x, 'Procedure'), fact(x, 'Side'), fact(x, 'Room')), fact(x, 'Surgeon'), say(x.status!.label, ctx)]) };
});

/** An empty list says what the hospital must set up first. */
const NONE_SET_UP: Record<string, Bi> = {
  PROCEDURE: 'No operation is set up at this hospital yet. A theatre nurse or the head of surgery adds the list on the hospital computer, in Theatre settings.|Aucune intervention n’est encore réglée dans cet hôpital. Un infirmier de bloc ou le chef de chirurgie ajoute la liste sur l’ordinateur de l’hôpital, dans Paramètres du bloc.',
  ROOM: 'No theatre room is set up at this hospital yet. A theatre nurse or the head of surgery adds it on the hospital computer, in Theatre settings.|Aucune salle de bloc n’est encore réglée dans cet hôpital. Un infirmier de bloc ou le chef de chirurgie l’ajoute sur l’ordinateur de l’hôpital, dans Paramètres du bloc.',
  STERILISER: 'No steriliser is set up yet. The theatre manager adds it on the hospital computer.|Aucun stérilisateur n’est encore enregistré. Le responsable du bloc l’ajoute sur l’ordinateur de l’hôpital.',
};
const some = (ctx: Ctx, list: Option[], none?: Bi): Option[] => { if (!list.length && none) throw new ApiError(422, say(none, ctx)); return list; };
const chosen = (kind: string) => async (ctx: Ctx): Promise<Option[]> => some(ctx, activeOf(await getConfig(), kind).map((c: ConfigRow) => ({ value: c.code, label: by(ctx, c.labelEn, c.labelFr) })), NONE_SET_UP[kind]);
const LAT: Record<string, string> = { Left: 'LEFT', Right: 'RIGHT', 'Both sides': 'BILATERAL', Middle: 'MIDLINE', 'Not applicable': 'NOT_APPLICABLE' };
const PRI: Record<string, string> = { Planned: 'ELECTIVE', Urgent: 'URGENT', Emergency: 'EMERGENCY' };
const LENGTH: Record<string, number> = { '30 minutes': 30, '1 hour': 60, '2 hours': 120, '3 hours': 180, '4 hours': 240 };
const ANAES: Bi[] = ['General|Générale', 'Spinal|Rachianesthésie', 'Local|Locale'];
/** The next list start on the hospital's clock: today when it is still to come, else tomorrow. */
export function nextListStart(minutes: number, now = new Date()): Values {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1439) return {};
  const two = (n: number) => String(n).padStart(2, '0'), time = `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
  const today = typedDate(hospitalToday(now)), at = hospitalInstant(today, time);
  return { 4: at && Date.parse(at) > now.getTime() ? today : typedDate(hospitalToday(new Date(now.getTime() + 24 * 3_600_000))), 5: time };
}
const book: FormWire = {
  fields: [
    { l: 'Patient', ty: 'select', req: true, options: (ctx) => patientOptions(ctx), find: findPatients }, { l: 'Procedure|Intervention', ty: 'select', req: true, options: chosen('PROCEDURE') },
    { l: 'Side|Côté', ty: 'select', req: true, o: ['Left|Gauche', 'Right|Droite', 'Both sides|Deux côtés', 'Middle|Milieu', 'Not applicable|Sans objet'] },
    { l: 'Surgeon|Chirurgien', ty: 'select', req: true, options: async () => (await getStaffDirectory()).map((s) => ({ value: s.userRef!, label: join(s.displayName, s.role) })) },
    { l: 'Date', ty: 'date', req: true }, { l: 'Time|Heure', ty: 'time', req: true }, { l: 'How long|Durée', ty: 'select', req: true, o: ['30 minutes', '1 hour|1 heure', '2 hours|2 heures', '3 hours|3 heures', '4 hours|4 heures'] }, { l: 'Room|Salle', ty: 'select', req: true, options: chosen('ROOM') },
    { l: 'Urgency|Urgence', ty: 'select', req: true, o: ['Planned|Programmée', 'Urgent|Urgente', 'Emergency|Urgence vitale'] }, { l: 'Anaesthesia|Anesthésie', ty: 'select', o: ANAES },
  ],
  /** Date and time start at the next list start of the hospital (setting theatre_list_start_minutes); anyone may change them. Not read: empty, as before. */
  initial: async (): Promise<Values> => {
    const list = rows((await get(`${M}/facility-settings`).catch(() => null))?.settings), minutes = list.find((x) => x.key === 'theatre_list_start_minutes')?.value;
    return typeof minutes === 'number' ? nextListStart(minutes) : {};
  },
  check: (v) => (v[4] && v[5] && Date.parse(hospitalInstant(v[4], v[5]) ?? '') < Date.now() ? ['The date and time are already past.|La date et l’heure sont déjà passées.'] : []),
  submit: async ({ values: v, key, ctx }) => {
    const start = hospitalInstant(v[4], v[5])!, kind = ANAES.find((a) => a.split('|')[0] === v[9]);
    const r = await op(ctx, `${M}/cases`, { patientRef: v[0], procedureCode: v[1], laterality: LAT[v[2]], priority: PRI[v[8]], surgeonId: v[3], ...(kind ? { resourceNeeds: say(`Anaesthesia: ${kind.split('|')[0]}|Anesthésie : ${kind.split('|')[1]}`, ctx) } : {}) }, key);
    try {
      await op(ctx, `${M}/cases/${seg(str(r.caseId))}/schedule`, { roomCode: v[7], scheduledStart: start, scheduledEnd: new Date(Date.parse(start) + LENGTH[v[6]] * 60_000).toISOString(), expectedVersion: 1 }, stepKey(key, 1));
    } catch (e) {
      // The operation is asked for; only its time was refused. Sending the whole form again would ask for it twice.
      const status = e instanceof ApiError ? e.status : 0;
      if (!refused(status)) throw e;
      if (status === 403) return sent('The operation is asked for. The theatre team gives it a time and a room.|L’intervention est demandée. L’équipe du bloc lui donne un horaire et une salle.');
      return sent('The operation is asked for, but this time or room was refused. Choose another time on the hospital computer.|L’intervention est demandée, mais cet horaire ou cette salle a été refusé. Choisissez un autre horaire sur l’ordinateur de l’hôpital.');
    }
    return sent('The operation is booked.|L’intervention est programmée.');
  },
};

// ---------------------------------------------------------------- anaesthesia chart

const CHART = ['BOOKED', 'PRE_OP_VERIFIED', 'IN_PROCEDURE', 'RECOVERY'];
const chartEntry = (ctx: Ctx, id: string, note: string, at: string, key: string) => op(ctx, `${M}/cases/${seg(id)}/anaesthesia`, { entryKind: 'NOTE', value: note.slice(0, 500), observedAt: at }, key);
const readingLine = (ctx: Ctx, pulse: string, bp: string, spo2: string) => join(pulse && `${say('Pulse|Pouls', ctx)} ${pulse} /min`, bp && `${say('BP|TA', ctx)} ${bp} mmHg`, spo2 && `SpO₂ ${spo2} %`);
const TIME: WireField = { l: 'Time|Heure', ty: 'time', req: true };
const nowTime = () => showTime(new Date().toISOString(), 'en');
/** The typed hour on the hospital's clock: today, or yesterday evening when it is written just after midnight. Null when it is still to come. */
export function chartTime(time: string, now = new Date()): string | null {
  const at = hospitalInstant(typedDate(hospitalToday(now)), time), ahead = at ? Date.parse(at) - now.getTime() : 0, day = 24 * 3_600_000;
  if (!at || ahead <= 5 * 60_000) return at;
  return day - ahead <= 6 * 3_600_000 ? new Date(Date.parse(at) - day).toISOString() : null;
}
const notYet = (time: string): Bi[] => (time && !chartTime(time) ? ['This time is still to come. Check the time.|Cette heure n’est pas encore passée. Vérifiez l’heure.'] : []);
const chartNote: FormWire = {
  fields: [{ l: 'Patient', ty: 'select', req: true, options: async (ctx) => (await cases(ctx, CHART)).map((r) => ({ value: r.id, label: join(r.title, r.sub) })) }, TIME,
    { l: 'Drug and dose|Produit et dose', ty: 'text' }, { l: 'Pulse (per minute)|Pouls (/min)', ty: 'number' }, { l: 'Blood pressure|Tension', ty: 'text', hint: 'For example 120/80|Par exemple 120/80' }, { l: 'SpO₂ (%)|SpO₂ (%)', ty: 'number' }],
  initial: (): Values => ({ 1: nowTime() }),
  check: (v) => [...ranges(v, [[3, 'Pulse|Pouls', 20, 300], [5, 'SpO₂', 1, 100]]), ...pressureProblem(v[4]), ...notYet(v[1]), ...([2, 3, 4, 5].some((i) => v[i]?.trim()) ? [] : ['Write a drug or a reading.|Saisissez un produit ou une mesure.' as Bi])],
  submit: async ({ values: v, key, ctx }) => { await chartEntry(ctx, v[0], join(v[2], readingLine(ctx, v[3], pressure(v[4])?.join('/') ?? '', v[5])), chartTime(v[1]) ?? todayAt(v[1])!, key); return sent('Added to the chart.|Ajouté à la fiche.'); },
};
const observation: FormWire = {
  fields: [{ l: 'BP top (mmHg)|TA systolique (mmHg)', ty: 'number', req: true }, { l: 'BP bottom (mmHg)|TA diastolique (mmHg)', ty: 'number', req: true }, { l: 'Pulse (per minute)|Pouls (/min)', ty: 'number', req: true }, { l: 'SpO₂ (%)|SpO₂ (%)', ty: 'number', req: true }, { l: 'Drugs given or events|Produits donnés ou événements', ty: 'textarea' }, TIME],
  initial: (): Values => ({ 5: nowTime() }),
  check: (v) => [...ranges(v, [[0, 'BP top|TA systolique', 20, 300], [1, 'BP bottom|TA diastolique', 10, 200], [2, 'Pulse|Pouls', 10, 300], [3, 'SpO₂', 1, 100]]),
    ...((num(v[0] ?? '') ?? 999) <= (num(v[1] ?? '') ?? 0) ? ['The top blood pressure must be higher than the bottom one.|La systolique doit être plus haute que la diastolique.' as Bi] : []), ...notYet(v[5])],
  submit: async ({ values: v, row, key, ctx }) => { await chartEntry(ctx, row!.id, join(readingLine(ctx, v[2], `${v[0]}/${v[1]}`, v[3]), v[4]), chartTime(v[5]) ?? todayAt(v[5])!, key); return sent('Added to the chart.|Ajouté à la fiche.'); },
};

/** The score alone, under the service's reserved entry ALDRETE. The person judges whether it is enough; the service checks it again at the handover. */
const recoveryScore: FormWire & { when?: (row: WireRow) => boolean } = {
  title: 'Recovery score|Score de réveil', submitLabel: 'Save|Enregistrer', when: inState('RECOVERY'),
  fields: [{ l: 'Aldrete score (0–10)|Score d’Aldrete (0–10)', ty: 'number', req: true }, { l: 'Ready to leave recovery?|Peut quitter le réveil ?', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }, { l: 'Note', ty: 'textarea' }],
  check: (v) => (v[0] && !/^(10|\d)$/.test(v[0].trim()) ? ['Score: write a whole number from 0 to 10.|Score : écrivez un nombre entier de 0 à 10.'] : []),
  submit: async ({ values: v, row, key, ctx }) => {
    await op(ctx, `${M}/cases/${seg(row!.id)}/recovery`, { criterionCode: 'ALDRETE', met: v[1] === 'Yes', aldreteScore: Number(v[0]), ...(v[2]?.trim() ? { observation: v[2].replace(/\s+/g, ' ').trim().slice(0, 500) } : {}) }, key);
    return sent('Recovery score saved.|Score de réveil enregistré.');
  },
};

// ---------------------------------------------------------------- instrument sets and sterilisers

const SET: Record<string, [Bi, Tone, string?]> = {
  DIRTY: ['Used|À nettoyer', 'warn', 'Used'], CLEAN: ['Cleaned|Nettoyée', 'info'], PACKED: ['Packed|Emballée', 'info'], LOADED: ['In steriliser|Au stérilisateur', 'info'],
  STERILE: ['Sterile|Stérile', 'ok', 'Sterile'], ISSUED: ['In theatre|Au bloc', 'plain', 'Issued'], QUARANTINE: ['Set aside|Mise de côté', 'bad'],
};
const sets = async () => rows((await get(`${C}/sets`)).items);
/** A sterile set without a date, or past it, is refused by the service: it is never shown as sterile and goes back to cleaning. */
const stale = (s: Raw) => str(s.state) === 'STERILE' && (!s.sterileUntil || str(s.sterileUntil).slice(0, 10) < hospitalToday());
const setState = (s: Raw): [Bi, Tone, string?] | undefined => (!stale(s) ? SET[str(s.state)] : [s.sterileUntil ? 'Date passed|Date dépassée' : 'Not sterile|Non stérile', 'bad']);
const setRows = async (ctx: Ctx): Promise<WireRow[]> => (await sets()).map((s): WireRow => {
  const x = setState(s);
  return { id: str(s.setId), title: str(s.name), sub: join(str(s.code), say(`${int(s.pieces)} pieces|${int(s.pieces)} pièces`, ctx)), raw: s, status: { label: x?.[0] ?? 'Other|Autre', tone: x?.[1] ?? 'plain' }, tags: x?.[2] ? [x[2]] : [],
    facts: [['Number|Numéro', str(s.code)], ['Pieces|Pièces', int(s.pieces)], ['Sterile until|Stérile jusqu’au', showDate(str(s.sterileUntil), ctx.lang)]] };
});
const NEXT: Record<string, string> = { DIRTY: 'Cleaned', CLEAN: 'Packed', STERILE: 'Issued to theatre', ISSUED: 'Used', QUARANTINE: 'Used', STALE: 'Used' };
/** Value "set~version~pieces~state": a repeat sends exactly what was read. */
const setOptions = async (ctx: Ctx): Promise<Option[]> => (await sets()).filter((s) => NEXT[str(s.state)]).map((s) => ({ value: [s.setId, s.version, s.pieces, stale(s) ? 'STALE' : s.state, s.reservedCaseId ? 'reserved' : ''].join('~'), label: join(str(s.name), str(s.code), say(setState(s)![0], ctx)) }));
const stateOf = (v: Values) => (v[0] ?? '').split('~')[3] ?? '';
const to = (name: string) => (v: Values) => v[1] === name;
const move: FormWire = {
  note: 'A set goes into the steriliser with “Start a cycle”, and becomes sterile when the cycle is accepted. A set that was set aside, or whose date has passed, goes to “Used” to be cleaned again.|Une boîte entre au stérilisateur par « Lancer un cycle » et devient stérile quand le cycle est accepté. Une boîte mise de côté ou dont la date est dépassée passe à « Utilisée » pour être nettoyée.',
  fields: [
    { l: 'Set|Boîte', ty: 'select', req: true, options: setOptions }, { l: 'To|Vers', ty: 'select', req: true, o: ['Cleaned|Nettoyée', 'Packed|Emballée', 'Issued to theatre|Sortie au bloc', 'Used|Utilisée'] },
    { l: 'How was it cleaned?|Comment a-t-elle été nettoyée ?', ty: 'select', req: true, o: ['By hand|À la main', 'Washer|Laveur-désinfecteur', 'Ultrasonic bath|Bac à ultrasons'], when: to('Cleaned') }, { l: 'It is clean and dry|Elle est propre et sèche', ty: 'checkbox', req: true, when: to('Cleaned') },
    { l: 'Pieces counted|Pièces comptées', ty: 'number', req: true, when: to('Packed') }, { l: 'The indicator is inside|L’indicateur est dedans', ty: 'checkbox', req: true, when: to('Packed') },
    { l: 'For which operation|Pour quelle intervention', ty: 'select', req: true, options: async (ctx) => (await cases(ctx, USES_SETS)).map((r) => ({ value: r.id, label: join(r.title, r.sub) })), when: (v) => to('Issued to theatre')(v) && !(v[0] ?? '').endsWith('~reserved') },
    { l: 'Condition|État', ty: 'select', req: true, o: ['Complete|Complète', 'A piece is missing|Il manque une pièce', 'A piece is damaged|Une pièce est abîmée'], when: to('Used') }, { l: 'What is missing or damaged|Ce qui manque ou est abîmé', ty: 'text', req: true, when: (v) => to('Used')(v) && !!v[7] && v[7] !== 'Complete' },
  ],
  check: (v) => {
    const next = NEXT[stateOf(v)], pieces = Number((v[0] ?? '').split('~')[2]), label = move.fields![1].o!.find((o) => o.split('|')[0] === next);
    return [...(next && v[1] !== next && label ? [`The next step for this set is: ${label.split('|')[0]}.|La prochaine étape de cette boîte est : ${label.split('|')[1]}.` as Bi] : []),
      ...(v[1] === 'Packed' && v[4] && num(v[4]) !== pieces ? [`This set must have ${pieces} pieces. Do not pack it until they are all there.|Cette boîte doit avoir ${pieces} pièces. Ne l’emballez pas avant qu’elles y soient toutes.` as Bi] : [])];
  },
  submit: async ({ values: v, key, ctx }) => {
    const [id, version] = v[0].split('~');
    const body: Raw = v[1] === 'Cleaned' ? { to: 'CLEAN', method: v[2] === 'By hand' ? 'MANUAL' : v[2] === 'Washer' ? 'WASHER_DISINFECTOR' : 'ULTRASONIC', cleanDry: true }
      : v[1] === 'Packed' ? { to: 'PACKED', countOk: true, piecesCounted: num(v[4]), indicatorPlaced: true }
      : v[1] === 'Used' ? { to: 'DIRTY', condition: v[7] === 'Complete' ? 'COMPLETE' : v[7] === 'A piece is missing' ? 'PIECE_MISSING' : 'PIECE_DAMAGED', ...(v[8] ? { note: v[8] } : {}) }
      : { to: 'ISSUED', ...(v[6] ? { caseId: v[6] } : {}) };
    await op(ctx, `${C}/sets/${seg(id)}/advance`, { ...body, expectedVersion: Number(version) }, key);
    return sent('The set is moved.|La boîte a changé d’étape.');
  },
};
/** The ceiling of the database. The hospital may set a lower one (cssd_set_max_pieces); when that cannot be read the service still refuses. */
const PIECES = 500;
const piecesWord = (most: number): Bi => `Pieces: write a whole number from 1 to ${most}.|Pièces : écrivez un nombre entier de 1 à ${most}.`;
const mostPieces = async (): Promise<number> => {
  const list = rows((await get(`${M}/facility-settings`).catch(() => null))?.settings), most = Number(list.find((x) => x.key === 'cssd_set_max_pieces')?.value);
  return most >= 1 ? Math.min(most, PIECES) : PIECES;
};
const newSet: FormWire = {
  fields: [{ l: 'Name|Nom', ty: 'text', req: true }, { l: 'Pieces|Pièces', ty: 'number', req: true }], check: (v) => (v[1] && !(/^[1-9]\d{0,2}$/.test(v[1].trim()) && Number(v[1]) <= PIECES) ? [piecesWord(PIECES)] : []),
  submit: async ({ values: v, key, ctx }) => {
    const most = await mostPieces();
    if (Number(v[1]) > most) throw new ApiError(422, say(piecesWord(most), ctx));
    await op(ctx, `${C}/sets`, { name: v[0], pieces: Number(v[1]) }, key); return sent('Set created.|Boîte créée.');
  },
};
const outNow = (s: Raw) => str(s.state) === 'OUT_OF_SERVICE';
const machines = async (ctx: Ctx, keep: (s: Raw) => boolean): Promise<Option[]> => {
  const all = rows((await get(`${C}/sterilisers`)).items), list = all.filter(keep).map((s) => ({ value: str(s.sterilizerId), label: join(str(s.name), outNow(s) && say('out of service|hors service', ctx)) }));
  return some(ctx, list, all.length ? 'Every steriliser is out of service. The theatre manager puts one back on the hospital computer.|Tous les stérilisateurs sont hors service. Le responsable du bloc en remet un en service sur l’ordinateur de l’hôpital.' : NONE_SET_UP.STERILISER);
};
const sterilisers = (ctx: Ctx) => machines(ctx, () => true), inService = (ctx: Ctx) => machines(ctx, (s) => !outNow(s));
const PROGRAMME: Record<string, Bi> = { PREVAC_134: '134 °C, with vacuum|134 °C, avec vide', PREVAC_121: '121 °C, with vacuum|121 °C, avec vide', GRAVITY_121: '121 °C, gravity|121 °C, gravité' };
const setField = (i: number): WireField => ({ l: `Set ${i}|Boîte ${i}`, ty: 'select', req: i === 1, options: async () => (await sets()).filter((s) => str(s.state) === 'PACKED').map((s) => ({ value: str(s.setId), label: join(str(s.name), str(s.code)) })), ...(i > 1 ? { when: (v: Values) => !!v[i] } : {}) });
const startCycle: FormWire = {
  note: 'Only packed sets can be loaded.|Seules les boîtes emballées peuvent être chargées.',
  // Fields 2 to 7 are the sets: the next one appears once the one before is chosen.
  fields: [{ l: 'Steriliser|Stérilisateur', ty: 'select', req: true, options: inService }, { l: 'Programme', ty: 'select', req: true, options: async (ctx) => ((await get(`${C}/cycles`)).programmes as (string | { code: string; en: string; fr: string })[] ?? []).map((p) => (typeof p === 'string' ? { value: p, label: PROGRAMME[p] ? say(PROGRAMME[p], ctx) : words(p) } : { value: p.code, label: by(ctx, p.en, p.fr) })) },
    ...[1, 2, 3, 4, 5, 6].map(setField)],
  submit: async ({ values: v, key, ctx }) => {
    await op(ctx, `${C}/cycles`, { sterilizerId: v[0], programmeCode: v[1], setIds: [...new Set([2, 3, 4, 5, 6, 7].map((i) => v[i]).filter(Boolean))] }, key);
    return sent('The cycle is started.|Le cycle est lancé.');
  },
};
const test: FormWire = {
  fields: [{ l: 'Steriliser|Stérilisateur', ty: 'select', req: true, options: sterilisers }, { l: 'Test', ty: 'select', req: true, o: ['Daily|Quotidien', 'Biological|Biologique'] }, { l: 'Result|Résultat', ty: 'select', req: true, o: ['Pass|Réussi', 'Fail|Échoué'] }, { l: 'Note', ty: 'textarea' }],
  check: (v) => ((v[3] ?? '').trim().length > 500 ? ['Note: 500 characters at most.|Note : 500 caractères au plus.'] : []),
  submit: async ({ values: v, key, ctx }) => {
    const note = (v[3] ?? '').trim(), body = { result: v[2] === 'Pass' ? 'PASS' : 'FAIL', ...(note ? { note } : {}) };
    const r = v[1] === 'Daily' ? await op(ctx, `${C}/sterilisers/${seg(v[0])}/daily-test`, body, key) : await op(ctx, `${C}/biological-tests`, { sterilizerId: v[0], ...body }, key);
    // The service answers with the note it kept. An older hospital server keeps none: never say that it did.
    if (note && !r.note) return sent('Test recorded, but the note was not kept. Write it in the paper register.|Test enregistré, mais la note n’a pas été gardée. Écrivez-la dans le registre papier.');
    return sent('Test recorded.|Test enregistré.');
  },
};
const outOfService: FormWire = {
  fields: [{ l: 'Steriliser|Stérilisateur', ty: 'select', req: true, options: inService }, { l: 'Why|Motif', ty: 'text', req: true }], check: (v) => ((v[1] ?? '').trim().length < 3 ? ['Say why in a few words.|Dites pourquoi en quelques mots.'] : []),
  submit: async ({ values: v, key, ctx }) => { await op(ctx, `${C}/sterilisers/${seg(v[0])}/service`, { inService: false, note: v[1] }, key); return sent('Out of service.|Mis hors service.'); },
};

const CYCLE: Record<string, [Bi, Tone]> = { RUNNING: ['Running|En cours', 'info'], CHECK: ['To accept|À accepter', 'warn'], RELEASED: ['Passed|Réussi', 'ok'], FAILED: ['Failed|Échoué', 'bad'], RECALLED: ['Recalled|Rappelé', 'bad'] };
async function cycles(ctx: Ctx): Promise<WireRow[]> {
  const [r, all] = await Promise.all([get(`${C}/cycles`), orNone(sets(), [])]);
  return rows(r.items).map((c): WireRow => {
    const s = CYCLE[str(c.state)], p = str(c.programme), loaded = ((c.setIds as string[] | null) ?? []).map((id) => str(all.find((x) => x.setId === id)?.name)).filter(Boolean).join(', ');
    return { id: str(c.cycleId), title: join(str(c.sterilizerName), str(c.code)), sub: join(showDateTime(str(c.startedAt), ctx.lang), PROGRAMME[p] ? say(PROGRAMME[p], ctx) : words(p), loaded), raw: c, status: { label: s?.[0] ?? 'Open|Ouvert', tone: s?.[1] ?? 'plain' },
      facts: [['Started|Début', showDateTime(str(c.startedAt), ctx.lang)], ['Sets|Boîtes', loaded], ['Temperature|Température', c.temperatureC != null ? `${c.temperatureC} °C` : ''], ['Pressure|Pression', c.pressureBar != null ? `${c.pressureBar} bar` : ''], ['Time held|Durée du plateau', c.holdingMinutes != null ? `${c.holdingMinutes} min` : '']] };
  });
}
const running = (v: Values) => v.state === 'RUNNING';
const result: FormWire = {
  note: 'First the readings of the machine are written. Then the load is accepted or refused: by another person, unless your hospital lets one person do both.|D’abord on note les valeurs de l’appareil. Ensuite la charge est acceptée ou refusée : par une autre personne, sauf si votre hôpital laisse une seule personne faire les deux.',
  fields: [
    { l: 'Indicator|Indicateur', ty: 'select', req: true, o: ['Passed|Conforme', 'Failed|Non conforme'] }, { l: 'Temperature (°C)|Température (°C)', ty: 'number', req: true, when: running }, { l: 'Pressure (bar)|Pression (bar)', ty: 'number', req: true, when: running },
    { l: 'Time held (minutes)|Durée du plateau (minutes)', ty: 'number', req: true, when: running }, { l: 'Note', ty: 'textarea', req: true, when: (v) => !running(v) && v[0] === 'Failed' },
  ],
  initial: (_c, row): Values => ({ state: str(rawOf(row).state) }),
  submit: async ({ values: v, row, key, ctx }) => {
    const path = `${C}/cycles/${seg(row!.id)}`, ok = v[0] === 'Passed';
    if (rawOf(row).state === 'RUNNING') {
      await op(ctx, `${path}/values`, { temperatureC: num(v[1]), pressureBar: num(v[2]), holdingMinutes: num(v[3]), indicator: ok ? 'PASS' : 'FAIL' }, key);
      return sent('Saved. The load now waits to be accepted.|Enregistré. La charge attend maintenant d’être acceptée.');
    }
    await op(ctx, `${path}/release`, { decision: ok ? 'RELEASE' : 'FAIL', ...(v[4] ? { note: v[4] } : {}) }, key);
    return sent(ok ? 'Accepted: the sets are sterile.|Accepté : les boîtes sont stériles.' : 'Refused: the sets go back.|Refusé : les boîtes repartent.');
  },
};

/** The doctors' drawing of "Wards and beds" has two papers more than the ward's own page. */
const doctorsBeds: ScreenMap[string] = { ...WARD['w-ward-beds'], actions: { ...WARD['w-ward-beds'].actions, 'Theatre list': listPaper,
  'Death record': missing('A death record belongs to one patient and carries the doctor’s signature and stamp. Print it from the patient’s record on the hospital computer.|Un constat de décès concerne un seul patient et porte la signature et le cachet du médecin. Imprimez-le depuis son dossier sur l’ordinateur de l’hôpital.') } };
export const THEATRE: ScreenMap = {
  'doctor:w-ward-beds': doctorsBeds, 'obstetrician:w-ward-beds': doctorsBeds, 'pediatrician:w-ward-beds': doctorsBeds,
  'w-theatre-list': { list: { load: (ctx) => cases(ctx, OPEN, today), empty: 'No operation is planned today.|Aucune intervention prévue aujourd’hui.' }, rowActions: { 'Open full profile': profile, 'Consent form': consentForm, 'Operation and anaesthesia record': operationRecord, 'Pre-theatre checklist': beforeTheatre, 'Sign in': { ...checklist, when: inState('BOOKED', 'PRE_OP_VERIFIED') } } },
  'w-sterilisation': { list: { load: cycles, empty: 'No cycle recorded.|Aucun cycle enregistré.' }, rowActions: { 'Record result': { ...result, when: inState('RUNNING', 'CHECK') } } },
  'w-anaesthesia-records': { list: { load: (ctx) => cases(ctx, CHART), empty: 'No operation is open.|Aucune intervention en cours.' }, actions: { 'Add a chart note': chartNote }, rowActions: { 'Open full profile': profile, 'Record observation': observation, 'Recovery score|Score de réveil': recoveryScore, 'Send to the ward|Transférer en salle': sendToWard, 'Operation and anaesthesia record': operationRecord } },
  'w-th-booking': { list: { load: (ctx) => cases(ctx), empty: 'No operation is booked.|Aucune intervention programmée.' }, actions: { 'Book a procedure': book, 'Readiness check': checklist, 'Print theatre list': listPaper }, rowActions: { 'Readiness check|Vérifier la préparation': checklist, 'Open full profile|Ouvrir le dossier': profile } },
  'w-th-sets': { list: { load: setRows, empty: 'No instrument set yet.|Aucune boîte pour l’instant.' }, actions: { 'Move a set': move, 'New set': newSet, 'Start a cycle': startCycle, 'Record a test': test, 'Take out of service': outOfService } },
};
export const theatreHome: HomeWire = () => lines([
  { label: 'In theatre now|Au bloc maintenant', screen: 'w-in-theatre-now', tone: 'info', count: async () => (await listCases({ state: 'IN_PROCEDURE' })).length },
  { label: 'Loads to accept|Charges à accepter', screen: 'w-sterilisation', tone: 'warn', count: async () => rows((await get(`${C}/cycles`)).items).filter((c) => c.state === 'CHECK').length },
  { label: 'Sets to clean|Boîtes à nettoyer', screen: 'w-th-sets', tone: 'warn', count: async () => (await sets()).filter((s) => s.state === 'DIRTY').length },
]);
