/**
 * Papers of the operation and of the emergency, made only from what the hospital has recorded. A part that cannot be read stops the paper
 * (the failure is shown), so no paper is ever incomplete without saying so; a step nobody recorded is printed as not recorded.
 */
import { mx, seg } from '../../../medicuria/gateway';
import { casualtyBoard, DISPOSITION_TEXT, DISPOSITIONS, KIND_TEXT, LEVEL_TEXT, statusGet, statusHistory, TAG_TEXT, TAGS } from '../../../emergency/api';
import { getCase, getConfig, phaseDone, PHASES, type ConfigRow, type Details, type Phase } from '../../../theatre/api';
import { getStaffDirectory } from '../../../ward/api';
import type { Bi } from '../../spec';
import { by, doc, int, people, rawOf, refuse, rows, say, str, words, type Raw } from '../doctor/common';
import { recordNo } from '../shared/common';
import type { Ctx, DocData, WireRow } from '../types';
import { join, showDateTime, showTime } from '../util';
import { orNone } from './common';

type Fact = NonNullable<DocData['facts']>[number];
const NOT_RECORDED: Bi = 'Not recorded|Non enregistré';
const yesNo = (v: unknown): Bi => (v === true ? 'Yes|Oui' : 'No|Non');
/** Names of colleagues; without the directory the paper says so instead of leaving a gap. */
async function colleagues(): Promise<(id: unknown, ctx: Ctx) => string> {
  const all = await orNone(getStaffDirectory(), []);
  return (id, ctx) => (id ? all.find((s) => s.userRef?.toLowerCase() === str(id).toLowerCase())?.displayName ?? say('Name not available|Nom indisponible', ctx) : '');
}
/** Entries that a later entry corrects are left out: the correction stands. */
const standing = (list: Raw[], id: string, corrects: string) => { const old = new Set(list.map((x) => str(x[corrects])).filter(Boolean)); return list.filter((x) => !old.has(str(x[id]))); };

// ---------------------------------------------------------------- the operation

const PHASE: Record<Phase, Bi> = { SIGN_IN: 'Sign in|Avant induction', TIME_OUT: 'Time out|Avant incision', SIGN_OUT: 'Sign out|Avant sortie' };
const PLAN: Record<string, Bi> = { GENERAL: 'General|Générale', SPINAL: 'Spinal|Rachianesthésie', EPIDURAL: 'Epidural|Péridurale', REGIONAL_BLOCK: 'Regional block|Bloc régional', LOCAL: 'Local|Locale', SEDATION: 'Sedation|Sédation' };
const SIDE: Record<string, Bi> = { LEFT: 'Left|Gauche', RIGHT: 'Right|Droite', BILATERAL: 'Both sides|Deux côtés', MIDLINE: 'Middle|Milieu', NOT_APPLICABLE: 'Not applicable|Sans objet' };
const label = (config: ConfigRow[], ctx: Ctx, kind: string, code: string | null) => { const c = config.find((x) => x.kind === kind && x.code === code); return c ? by(ctx, c.labelEn, c.labelFr) : words(code); };
type Full = Details & { anaesthesia?: Raw[]; wardPreparation?: Raw[] };
const part = (id: string, leaf: string) => mx.get<Raw>('operations', `operations/M14/cases/${seg(id)}/${leaf}`);

async function operation(ctx: Ctx, row: WireRow | null) {
  const id = str(rawOf(row).caseId), [d, config, name] = await Promise.all([getCase(id) as Promise<Full>, getConfig(), colleagues()]), c = d.case, p = (await people([c.patientRef], ctx))(c.patientRef);
  const facts: Fact[] = [['Patient', p.name], ['Record number|N° de dossier', recordNo(str(c.patientRef).toLowerCase())], ['Age and sex|Âge et sexe', p.line], ['Operation|Intervention', label(config, ctx, 'PROCEDURE', c.procedureCode)],
    ['Side|Côté', SIDE[c.laterality] ?? words(c.laterality)], ['Surgeon|Chirurgien', name(c.surgeonId, ctx)], ['Planned for|Prévu le', c.displacedAt ? 'Needs a new time|À reprogrammer' : showDateTime(c.scheduledStart, ctx.lang)]];
  return { id, d, config, name, facts };
}
const consentLine = (d: Full, ctx: Ctx): string => {
  const now = Date.now(), live = (d.consentProofs as (Details['consentProofs'][number] & { givenBy?: string; givenByName?: string; givenByRelationship?: string })[]).filter((x) => !x.revokedAt && (!x.validUntil || Date.parse(x.validUntil) > now)).at(-1);
  if (!live) return say('No signed consent recorded|Aucun consentement signé enregistré', ctx);
  return join(say('Signed consent recorded|Consentement signé enregistré', ctx), showDateTime(live.validFrom, ctx.lang), live.givenBy === 'NEXT_OF_KIN' ? join(live.givenByName, live.givenByRelationship) : live.givenBy === 'PATIENT' && say('by the patient|par le patient', ctx));
};

/** To be signed by hand: whom, for what, by whom, and what the hospital already holds. */
export const consentForm = doc(async (ctx, row) => { const { d, facts } = await operation(ctx, row); return { facts: [...facts, ['Consent|Consentement', consentLine(d, ctx)]] }; });

const TICKS: [string, Bi][] = [['nameBand', 'Name band on|Bracelet d’identité posé'], ['consentSigned', 'Consent signed|Consentement signé'], ['siteMarked', 'Site marked|Site marqué'], ['allergiesWritten', 'Allergies written|Allergies notées'],
  ['jewelleryRemoved', 'Jewellery and dentures removed|Bijoux et prothèses retirés'], ['vitalsTaken', 'Vital signs taken|Constantes prises']];
export const beforeTheatre = doc(async (ctx, row) => {
  const { id, d, facts, name } = await operation(ctx, row), a = rows((await part(id, 'preop-assessments')).items)[0], w = rows(d.wardPreparation)[0], ready = d.readiness.at(-1), when = (v: unknown) => showDateTime(str(v), ctx.lang) || NOT_RECORDED;
  return { facts, lines: [
    ...TICKS.map(([k, l]) => [l, w?.[k] === true ? 'Yes|Oui' : NOT_RECORDED]),
    ['Last food|Dernier repas', when(w?.lastFoodAt ?? a?.lastFoodAt)], ['Last drink|Dernière boisson', when(w?.lastDrinkAt)],
    ['Prepared on the ward by|Préparé dans le service par', w ? join(name(w.recordedBy, ctx), showDateTime(str(w.recordedAt), ctx.lang)) : NOT_RECORDED],
    ['Consent|Consentement', consentLine(d, ctx)],
    ['Anaesthetist’s assessment|Évaluation de l’anesthésiste', a ? join(`ASA ${str(a.asaClass)}${a.emergency === true ? 'E' : ''}`, PLAN[str(a.plannedAnaesthesia)] ? say(PLAN[str(a.plannedAnaesthesia)], ctx) : words(a.plannedAnaesthesia), name(a.recordedBy, ctx)) : NOT_RECORDED],
    ...(a ? [['Airway|Voies aériennes', str(a.airway)], ['Blood reserved|Sang réservé', yesNo(a.bloodReserved)], ['Results seen|Résultats vus', yesNo(a.resultsSeen)]] : []),
    ['Theatre confirms the patient is ready|Le bloc confirme que le patient est prêt', ready ? join(name(ready.reviewerId, ctx), showDateTime(ready.reviewedAt, ctx.lang)) : NOT_RECORDED],
  ] };
});

export const operationRecord = doc(async (ctx, row) => {
  const { id, d, config, facts, name } = await operation(ctx, row);
  const [notes, given, times] = await Promise.all([part(id, 'operative-notes'), part(id, 'medications'), part(id, 'times')]);
  const note = standing(rows(notes.items), 'noteId', 'correctsId')[0], drugs = standing(rows(given.items), 'entryId', 'correctsId'), chart = standing(rows(d.anaesthesia), 'entryId', 'correctsEntryId').filter((e) => str(e.value)), t = (times.current ?? {}) as Raw;
  const at = (v: unknown) => showDateTime(str(v), ctx.lang), head = (b: Bi) => say(b, ctx).toUpperCase();
  return {
    facts: [...facts, ['Anaesthesia start|Début de l’anesthésie', at(t.anaesthesiaStart)], ['Incision', at(t.incision)], ['Closure|Fermeture', at(t.closure)], ['Anaesthesia end|Fin de l’anesthésie', at(t.anaesthesiaEnd)],
      ...(note ? [['Done|Réalisé', str(note.procedureDone)], ['Findings|Constatations', str(note.findings)], ['Blood loss|Pertes sanguines', `${int(note.bloodLossMl)} ml`], ['Counted at closing|Compte vérifié à la fermeture', yesNo(note.countedAtClosing)], ['Orders after the operation|Consignes après l’intervention', str(note.postOpOrders)],
        ['Written by|Rédigé par', join(name(note.recordedBy, ctx), at(note.recordedAt))], ['Signed|Signé', note.signedAt ? join(name(note.signedBy, ctx), at(note.signedAt)) : 'Not signed yet|Pas encore signé']] as Fact[]
        : [['Operation record|Compte rendu opératoire', 'Not written yet|Pas encore rédigé']] as Fact[])],
    text: [...(chart.length ? [head('Anaesthesia chart|Fiche d’anesthésie'), ...chart.map((e) => join(showTime(str(e.observedAt), ctx.lang), !!e.fieldCode && label(config, ctx, 'MONITORING_FIELD', str(e.fieldCode)), str(e.value)))] : []),
      ...(drugs.length ? [head('Medicines and fluids given|Médicaments et solutés donnés'), ...drugs.map((m) => join(showTime(str(m.givenAt), ctx.lang), str(m.name), str(m.dose), str(m.route), name(m.givenBy, ctx)))] : [])],
    lines: PHASES.flatMap((ph) => {
      const said = d.checklist.filter((x) => x.phase === ph), done = phaseDone(d.phaseStatus[ph]);
      return [[PHASE[ph], done ? 'Yes|Oui' : 'Not complete|Incomplet', done ? showTime(said.at(-1)?.recordedAt, ctx.lang) : ''],
        ...said.map((x) => [`– ${label(config, ctx, 'CHECKLIST_ITEM', x.itemCode)}`, x.result === 'CONFIRMED' ? 'Yes|Oui' : join(say('Not applicable|Sans objet', ctx), x.note), showTime(x.recordedAt, ctx.lang)])];
    }),
  };
});

// ---------------------------------------------------------------- the emergency

export const RESULT: Record<string, Bi> = { STABILISED: 'Stable', TRANSFERRED_THEATRE_OR_ICU: 'To theatre or intensive care|Vers le bloc ou la réanimation', DIED: 'Died|Décédé' };
/** Read again when it is printed: a resuscitation goes on while the list is open. */
export const resuscitationRecord = doc(async (ctx, row) => {
  const r = rawOf(row), got = (await mx.get<Raw>('clinical', `triage/emergency/files/${seg(str(r.caseId))}/resuscitation`)).record as Raw | null;
  const x = got ?? refuse(ctx, 'No resuscitation is recorded for this patient.|Aucune réanimation n’est enregistrée pour ce patient.');
  const [who, name] = await Promise.all([people([x.patientId], ctx), colleagues()]), p = who(x.patientId), result = RESULT[str(x.result)];
  return { facts: [['Patient', p.name], ['Record number|N° de dossier', recordNo(str(x.patientId).toLowerCase())], ['Age and sex|Âge et sexe', p.line], ['Led by|Dirigée par', name(x.leaderStaffId, ctx)], ['Started|Début', showDateTime(str(x.startedAt), ctx.lang)],
    ['Ended|Fin', x.running ? 'In progress|En cours' : showDateTime(str(x.endedAt), ctx.lang)], ['Result|Résultat', result], ['Earlier resuscitations|Réanimations précédentes', int(x.earlierEpisodes) || '']],
  head: ['Time|Heure', 'What was done|Ce qui a été fait', 'By|Par'], lines: rows(x.entries).map((e) => [showTime(str(e.at), ctx.lang), str(e.note), name(e.by, ctx)]) };
});

export const incidentReport = doc(async (ctx) => {
  const now = await statusGet();
  if (now.level === 'NORMAL') refuse(ctx, 'No incident is declared now, so there is no report to print.|Aucun incident n’est déclaré : il n’y a pas de rapport à imprimer.');
  const [{ changes }, board, name] = await Promise.all([statusHistory(), orNone(casualtyBoard(), null), colleagues()]);
  // Newest first: this incident is everything since the hospital was last at normal.
  const over = changes.findIndex((c) => c.level === 'NORMAL'), these = over < 0 ? changes : changes.slice(0, over), first = over < 0 ? undefined : these.at(-1), last = these[0], n = board?.casualties.length ?? 0;
  const count = (list: readonly string[], text: Record<string, string>, of: (c: NonNullable<typeof board>['casualties'][number]) => string) => list.map((k) => [text[k], (board?.casualties ?? []).filter((c) => of(c) === k).length] as const).filter(([, x]) => x).map(([t, x]) => `${t}: ${x}`).join(', ');
  const L = ctx.lang, lines: [Bi, string | undefined | null][] = [
    ['What|Quoi', now.incident], ['Kind|Type', now.kind && KIND_TEXT[L][now.kind]], ['Where|Où', now.location],
    ['Declared|Déclaré', first && join(showDateTime(first.recordedAt, L), name(first.actorId, ctx))], ['Reason|Motif', last?.reason], ['Status now|État actuel', join(LEVEL_TEXT[L][now.level], showDateTime(now.changedAt, L))],
    ['Casualties expected|Victimes attendues', now.expectedCasualties == null ? '' : String(now.expectedCasualties)],
    ['Casualties recorded|Victimes enregistrées', board ? String(n) : say('Your job cannot read them|Votre poste ne peut pas les lire', ctx)],
    ['By priority|Par priorité', count(TAGS, TAG_TEXT[L], (c) => c.triageTag)], ['Where they are|Où elles sont', count(DISPOSITIONS, DISPOSITION_TEXT[L], (c) => c.disposition)],
  ];
  return { lines: lines.filter(([, v]) => v).map(([l, v]) => [l, String(v)]) };
});
