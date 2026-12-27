/** Small pieces shared by the office desks' wiring: reading pages, people and job lists, plain words for codes and refusals. */
import { ApiError } from '../../../api/client';
import { mx, seg, type Service } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, Lang, MissingWire, Option, Outcome, Tone, WireField, WireRow } from '../types';
import { fcfa, isoDate, join, num, showAs, showDate, showDateTime, showNumber } from '../util';
import { unreadOf } from '../unread';

/** A record as the service sent it; every value is read through t() or n(). */
export type Rec = { id: string; version: number; [k: string]: unknown };
export type PageOf<T = Rec> = { items?: T[]; page?: number; size?: number; total?: number };

export const t = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
export const n = (v: unknown): number | null => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));
export const raw = (row: WireRow | null): Rec => (row?.raw ?? {}) as Rec;
export const bi = (s: Bi, lang: Lang) => { const [a, b] = s.split('|'); return lang === 'fr' ? b ?? a : a; };
export const day = (v: unknown, lang: Lang) => showDate(t(v) || null, lang);
/** A pay month is kept as its first day; people read "November 2026". */
export const monthName = (v: unknown, lang: Lang) => showAs(t(v) || null, { month: 'long', year: 'numeric' }, lang);
export const when = (v: unknown, lang: Lang) => showDateTime(t(v) || null, lang);
export const fullName = (r: Rec) => join2(t(r.givenName), t(r.familyName)) || t(r.staffNumber);
const join2 = (...x: string[]) => x.filter(Boolean).join(' ');
/** Amounts are in the hospital's own currency; another currency is always named. */
export const money = (v: unknown, lang: Lang, currency: unknown = 'XAF') => (n(v) === null ? '' : t(currency) && t(currency) !== 'XAF'
  ? `${showNumber(Number(v), lang)} ${t(currency)}` : fcfa(Number(v), lang));

/** Codes become words. A code this version does not know is said to be unknown, never printed. */
export type Words = Record<string, [Bi, Tone?]>;
export const status = (words: Words, code: unknown) => { const w = words[t(code)]; return w ? { label: w[0], tone: w[1] ?? 'plain' as Tone } : t(code) ? { label: 'Other state|Autre état', tone: 'plain' as Tone } : undefined; };
export const word = (words: Record<string, Bi>, code: unknown): Bi => words[t(code)] ?? (t(code) ? 'Other|Autre' : '');
/** Names the hospital chose itself for its own lists (leave types, shifts): "ANNUAL_LEAVE" is read "Annual leave". */
export const own = (known: Record<string, Bi>, code: unknown): Bi => known[t(code)] ?? t(code).replace(/[_-]+/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());

export const field = (l: Bi, ty: string, more: Partial<WireField> = {}): WireField => ({ l, ty, req: true, ...more });
export const maybe = (l: Bi, ty: string, more: Partial<WireField> = {}): WireField => ({ l, ty, ...more });
export const sent = (message?: Bi, open?: string): Outcome => ({ kind: 'sent', ...(message ? { message } : {}), ...(open ? { open } : {}) });
export const missing = (why: Bi): MissingWire => ({ kind: 'missing', why });
/** A date typed by the person, already checked by the form. */
export const iso = (v: string) => isoDate(v) ?? undefined;
/** Pay amounts travel as text ("25000"). */
export const amount = (v: string) => { const x = num(v); return x === null ? undefined : String(Math.abs(x)); };
/** The services keep 300 letters of a reason or a note; a longer one is said before it is sent. */
export const short = (v: string | undefined, max = 300): Bi[] => ((v ?? '').trim().length <= max ? [] : [`Shorten the text (${max} letters at most).|Raccourcissez le texte (${max} lettres au plus).`]);
/** `amount` drops the minus sign, so a form that takes no minus stops it first. Empty answers are the form's own check. */
export const notNegative = (...v: (string | undefined)[]): Bi[] => (v.some((x) => (num(x ?? '') ?? 0) < 0) ? ['A number cannot be below zero.|Un nombre ne peut pas être négatif.'] : []);
export const aboveZero = (...v: (string | undefined)[]): Bi[] => (v.some((x) => (num(x ?? '') ?? 1) <= 0) ? ['Write an amount above zero.|Indiquez un montant supérieur à zéro.'] : []);
export const opt = (v: string) => (v.trim() ? v.trim() : undefined);
export const yes = (v: string) => v === 'Yes' || v === 'yes';

/* ---------------------------------------------------------------- refusals in plain words */
const OWN = 'You cannot decide on your own request or record. Another authorised person must do it.|Vous ne pouvez pas décider pour vous-même. Une autre personne autorisée doit le faire.';
const SAME = 'You prepared or recorded this yourself. Another authorised person must approve it.|Vous l’avez préparé ou enregistré vous-même. Une autre personne autorisée doit l’approuver.';
const REFUSALS: Record<string, Bi> = {
  decider_is_subject: OWN, decider_must_be_independent: OWN, self_approval_refused: SAME, approver_must_be_independent: SAME, reviewer_must_be_independent: SAME,
  confirmer_must_be_independent: SAME, checker_must_be_independent: SAME, verifier_must_be_independent: 'You declared or handled this incident. Another person must confirm that it is solved.|Vous avez déclaré ou traité cet incident. Une autre personne doit confirmer qu’il est résolu.',
  independent_checker_required: 'You opened this request. Another person must close it.|Vous avez ouvert cette demande. Une autre personne doit la clore.',
  editor_must_be_independent: 'You cannot change your own record here. Use your profile, or ask a colleague in human resources.|Vous ne pouvez pas modifier votre propre dossier ici. Utilisez votre profil ou demandez à un collègue des ressources humaines.',
  second_person_no_account: 'Another person must approve this. One person alone can do it only when your own staff file and this file both have a linked account, so that nobody approves their own.|Une autre personne doit approuver. Une seule personne ne suffit que si votre propre dossier et celui-ci ont chacun un compte lié, pour que personne n’approuve le sien.',
  self_delegation_refused: 'You cannot name yourself.|Vous ne pouvez pas vous désigner vous-même.',
  reason_required: 'Write a reason (at least five letters).|Indiquez un motif (cinq lettres au moins).',
  evidence_required: 'Write how you checked that it works again (at least five letters).|Indiquez comment vous avez vérifié que tout fonctionne (cinq lettres au moins).',
  duplicate_record: 'This is already recorded and still open. Check the list.|Ceci est déjà enregistré et encore ouvert. Vérifiez la liste.',
  contract_missing: 'This person has no active contract. Record and approve the contract first.|Cette personne n’a pas de contrat actif. Enregistrez et faites approuver le contrat d’abord.',
  period_locked: 'This pay month is closed. Choose an open month.|Ce mois de paie est clos. Choisissez un mois ouvert.',
  run_already_live: 'This month is already calculated. For the change to count, the calculation must first be refused, then done again.|Ce mois est déjà calculé. Pour que le changement compte, le calcul doit d’abord être refusé, puis refait.',
  rules_not_approved: 'The pay rates for this month are not approved yet.|Les taux de paie de ce mois ne sont pas encore approuvés.',
  setting_not_approved: 'A pay setting needed for this is not set yet by the hospital.|Un réglage de paie nécessaire n’est pas encore fixé par l’établissement.',
  negative_net: 'The deductions are larger than the pay of one person. Check the changes of the month.|Les retenues dépassent la paie d’une personne. Vérifiez les changements du mois.',
  own_pay_waiting: 'The only pay left in this run is that of the person who approved it. Another person must approve that pay on the hospital computer first.|Il ne reste dans cette paie que celle de la personne qui l’a approuvée. Une autre personne doit d’abord l’approuver sur l’ordinateur de l’hôpital.',
  assistant_required: 'This department has no assistant head yet, and the hospital asks for one before the rota is sent. Name the assistant on the hospital computer.|Ce service n’a pas encore d’adjoint au chef, et l’établissement en demande un avant l’envoi du planning. Désignez l’adjoint sur l’ordinateur de l’hôpital.',
  own_pay_unknown: 'Your sign-in is not linked to a staff record, so the system cannot tell if this pay run pays you. Open the pay run again and say whether your own pay is in it.|Votre compte n’est pas relié à un dossier du personnel : le système ne sait pas si cette paie vous concerne. Rouvrez la paie et indiquez si votre propre salaire s’y trouve.',
  evidence_mismatch: 'The lines of this pay run no longer match its calculation. Refuse it, then calculate the month again.|Les lignes de cette paie ne correspondent plus à son calcul. Refusez-la, puis recalculez le mois.',
  invalid_state: 'This has already been decided. Go back to the list.|Ceci a déjà été décidé. Revenez à la liste.',
  invalid_answer: 'Write an answer of 2 to 2,000 letters.|Écrivez une réponse de 2 à 2 000 lettres.',
  payment_exists: 'The payments of this month are already prepared.|Les paiements de ce mois sont déjà préparés.',
  payment_method_missing: 'Some staff have no approved bank or mobile money account.|Certains agents n’ont pas de compte bancaire ou mobile approuvé.',
  insufficient_leave: 'Not enough leave days are left for this request.|Il ne reste pas assez de jours de congé pour cette demande.',
  attendance_overlap: 'These hours overlap another record of the same person.|Ces heures chevauchent un autre pointage de la même personne.',
  invalid_attendance: 'The hours are not complete. Correct the time in and the time out first.|Les heures sont incomplètes. Corrigez d’abord l’entrée et la sortie.',
  roster_conflict: 'This person already has a shift at that time.|Cette personne a déjà une garde à cette heure.',
  coverage_gap: 'Some shifts do not have enough staff yet.|Certaines gardes n’ont pas encore assez de personnel.',
  rest_violation: 'There is not enough rest between two shifts.|Le repos entre deux gardes est insuffisant.',
  hire_date_to_confirm: 'Confirm the start date on the staff record first.|Confirmez d’abord la date de début sur le dossier.',
  effective_date_conflict: 'Check the date: it does not fit the changes already recorded.|Vérifiez la date : elle ne s’accorde pas avec les changements déjà enregistrés.',
  amount_has_decimals: 'Write the amount without decimals, for example 25000 or 25 000. A point is not used for thousands.|Écrivez le montant sans décimales, par exemple 25000 ou 25 000. Le point ne sert pas pour les milliers.',
  invalid_advance: 'The amount or the number of months is above what the hospital allows, or the court reference is missing.|Le montant ou le nombre de mois dépasse ce que l’établissement autorise, ou la référence du tribunal manque.',
  invalid_settlement: 'Check the days, the notice and the years of service of this settlement.|Vérifiez les jours, le préavis et les années de service de ce solde.',
  staff_record_not_linked: 'Your sign-in is not linked to a staff record.|Votre compte n’est pas relié à un dossier du personnel.',
  backup_not_verified: 'Only a checked backup can be used for a restore test.|Seule une sauvegarde vérifiée peut servir à un test de restauration.',
  invalid_time: 'Check the times: the service cannot be back before it stopped.|Vérifiez les heures : le service ne peut pas être rétabli avant l’arrêt.',
  invalid_setting_value: 'This value is outside what is allowed for this setting.|Cette valeur est hors des limites de ce réglage.',
  setting_order_invalid: 'The warning level must stay below the critical level.|Le seuil d’alerte doit rester sous le seuil critique.',
  leaving_steps_open: 'Some steps of the clearance are not done yet. Finish them first.|Des étapes du quitus ne sont pas encore faites. Terminez-les d’abord.',
  leaving_access_not_closed: 'The access of this person is not closed yet. It must be closed first.|Les accès de cette personne ne sont pas encore fermés. Il faut d’abord les fermer.',
  leaving_employment_not_ended: 'The end of employment has not taken effect yet.|La fin de l’emploi n’a pas encore pris effet.',
  invalid_credential: 'Check the dates: the new expiry date must be later than the one already recorded.|Vérifiez les dates : la nouvelle expiration doit être postérieure à celle déjà enregistrée.',
  invalid_part_month: 'Check the pay and the days: the days worked cannot be more than the working days.|Vérifiez le salaire et les jours : les jours travaillés ne peuvent pas dépasser les jours ouvrables.',
  invalid_restore_request: 'Write a reason (5 to 300 letters).|Indiquez un motif (5 à 300 lettres).',
  invalid_audience: 'This group is not in the hospital’s list.|Ce groupe n’est pas dans la liste de l’établissement.',
  invalid_period: 'Check the two dates: the end is before the start, or the period is too long.|Vérifiez les deux dates : la fin précède le début, ou la période est trop longue.',
};
const CHECK_FIRST: Bi = 'This pay run must be checked by a second person before it is approved.|Cette paie doit être contrôlée par une deuxième personne avant d’être approuvée.';
/** A date the staff service refuses: its detail says which rule. */
const DATE_REFUSED: Record<string, Bi> = {
  TOO_FAR_AHEAD: 'This date is further ahead than your hospital allows. Choose an earlier date.|Cette date est plus lointaine que votre hôpital ne le permet. Choisissez une date plus proche.',
  BEFORE_HIRE: 'This date is before the person’s start date.|Cette date précède la date de début de la personne.',
  BEFORE_LAST_CHANGE: 'This date is earlier than the last change recorded for this person.|Cette date précède le dernier changement enregistré pour cette personne.',
  REHIRE_NOT_AFTER_TERMINATION: 'The new start must be after the day the person left.|Le nouveau début doit être après le jour du départ.',
};
export const refusalCode = (e: unknown): string => (e instanceof ApiError ? t((e.data as { error?: unknown } | null | undefined)?.error) : '');
/** The words for a refusal the service names by a code; undefined when the code is not known here. */
export function refusalFor(e: unknown): Bi | undefined {
  const code = refusalCode(e), details = e instanceof ApiError ? (e.data as { details?: unknown } | null | undefined)?.details : undefined;
  if (code === 'invalid_transition' && Array.isArray(details) && details.includes('CHECK_REQUIRED')) return CHECK_FIRST;
  if (code === 'contract_missing' && Array.isArray(details) && details.some((x) => t(x).startsWith('NO_ACCOUNT'))) return REFUSALS.payment_method_missing;
  if (code === 'effective_date_conflict' && Array.isArray(details)) for (const x of details) if (DATE_REFUSED[t(x)]) return DATE_REFUSED[t(x)];
  return REFUSALS[code] ?? (/_must_be_independent$/.test(code) ? SAME : undefined);
}
/** Runs a send. A refusal the service names by a code is said in words; everything else is passed on untouched, never hidden. */
export async function ask<T>(ctx: Ctx, work: () => Promise<T>): Promise<T> {
  try { return await work(); } catch (e) {
    const w = refusalFor(e);
    if (e instanceof ApiError && w && e.status >= 400 && e.status < 500) throw new ApiError(422, bi(w, ctx.lang), e.data);
    throw e;
  }
}
export const post = <T = Rec>(ctx: Ctx, service: Service, path: string, body: unknown, key: string) => ask(ctx, () => mx.command<T>(service, 'POST', path, body, key));
/** The director's register keeps the command's key in the body as well. */
export const gov = (ctx: Ctx, path: string, body: Record<string, unknown>, key: string) => post(ctx, 'operations', `operations/governance/${path}`, { commandId: key, ...body }, key);
export const refuse = (ctx: Ctx, words: Bi): never => { throw new ApiError(422, bi(words, ctx.lang)); };

/** What was read once for an entry stays the same when the entry is sent again, so a repeat is an exact repeat. */
const kept = new Map<string, Promise<unknown>>();
export function once<T>(key: string, read: () => Promise<T>): Promise<T> {
  const had = kept.get(key) as Promise<T> | undefined;
  if (had) return had;
  const p = read();
  kept.set(key, p);
  if (kept.size > 20) kept.delete(kept.keys().next().value!);
  p.catch(() => kept.delete(key));
  return p;
}

/* ---------------------------------------------------------------- reading */
export const items = async <T = Rec>(service: Service, path: string, params?: Record<string, string | number | undefined>) => (await mx.get<PageOf<T>>(service, path, params)).items ?? [];
/** Every page of a list, up to 500 lines. */
export async function every(path: string, params: Record<string, string | number | undefined> = {}, pages = 5): Promise<Rec[]> {
  const out: Rec[] = [];
  for (let page = 0; page < pages; page++) {
    const p = await mx.get<PageOf>('hr', path, { ...params, page, size: 100 });
    out.push(...(p.items ?? []));
    if ((p.items?.length ?? 0) < 100 || (p.total !== undefined && out.length >= p.total)) break;
  }
  return out;
}
/** Several lists on one page. A list this person may not read is left out; any other failure, or a refusal of all, is shown. */
export async function several<T>(reads: Promise<T[]>[]): Promise<T[]> {
  const done = await Promise.allSettled(reads);
  const bad = done.filter((x): x is PromiseRejectedResult => x.status === 'rejected').map((x) => x.reason as unknown);
  const other = bad.find((e) => !(e instanceof ApiError && e.status === 403));
  if (other) throw other;
  if (bad.length && bad.length === done.length) throw bad[0];
  return done.flatMap((x) => (x.status === 'fulfilled' ? x.value : []));
}
/** Counts for a desk's home. A line this person may not read is skipped; an error is shown only when nothing could be read for another reason. */
export async function counts(lines: { label: Bi; screen: string; tone?: Tone; count: () => Promise<number> }[]) {
  const done = await Promise.allSettled(lines.map((l) => l.count()));
  const bad = done.filter((x): x is PromiseRejectedResult => x.status === 'rejected');
  const other = bad.find((x) => !(x.reason instanceof ApiError && x.reason.status === 403));
  if (other && bad.length === lines.length) throw other.reason;
  return [...lines.flatMap((l, i) => { const x = done[i]; return x.status === 'fulfilled' && x.value > 0 ? [{ label: l.label, count: x.value, screen: l.screen, tone: l.tone }] : []; }), ...unreadOf(done)];
}
export const total = async (service: Service, path: string, params: Record<string, string | number | undefined>) => (await mx.get<PageOf>(service, path, { ...params, page: 0, size: 1 })).total ?? 0;

/* ---------------------------------------------------------------- choices read from the hospital */
export const staffOptions = async (): Promise<Option[]> => (await every('hr/staff', { status: 'ACTIVE' })).map((s) => ({ value: s.id, label: join(fullName(s), t(s.staffNumber), t(s.positionTitle)) }));
export const staffField = (l: Bi = 'Staff member|Agent'): WireField => field(l, 'select', { options: staffOptions });
type Org = { departments?: Rec[]; positions?: Rec[] };
const organisation = () => mx.get<Org>('hr', 'hr/organisation');
export const departmentOptions = async (): Promise<Option[]> => ((await organisation()).departments ?? []).map((d) => ({ value: d.id, label: t(d.name) }));
/** Where the register keeps the department's name. */
export const departmentNames = async (): Promise<Option[]> => ((await organisation()).departments ?? []).map((d) => ({ value: t(d.name), label: t(d.name) }));
export const positionOptions = async (): Promise<Option[]> => {
  const o = await organisation(), names = new Map((o.departments ?? []).map((d) => [d.id, t(d.name)]));
  return (o.positions ?? []).map((p) => ({ value: p.id, label: join(t(p.title), names.get(t(p.departmentId))) }));
};
/** Employer, country and currency of the pay rules a second person has approved: chosen, never typed. */
export const payRules = async (ctx: Ctx): Promise<Option[]> => {
  const all = new Map((await mx.get<Rec[]>('hr', 'hr/rule-sets')).filter((r) => r.status === 'APPROVED').map((r) => { const id = [t(r.employerCode), t(r.countryCode), t(r.currency)]; return [id.join('|'), id.join(' · ')] as const; }));
  return all.size ? [...all].map(([value, label]) => ({ value, label })) : refuse(ctx, 'No pay rules are approved yet. They are prepared on the hospital computer.|Aucune règle de paie n’est encore approuvée. Elles se préparent sur l’ordinateur de l’hôpital.');
};
export const ruleParts = (v: string) => { const [employerCode, countryCode, currency] = v.split('|'); return { employerCode, countryCode, currency }; };
type Person = { userRef?: string | null; displayName: string; role?: string | null; department?: string | null };
export const directory = () => items<Person>('hr', 'hr/staff-directory');
/** People who can sign in, by the reference their account has. */
export const accountOptions = async (ctx: Ctx): Promise<Option[]> => (await directory()).filter((p) => p.userRef && p.userRef !== ctx.userId).map((p) => ({ value: t(p.userRef), label: join(p.displayName, p.role, p.department) }));
/** Names for account references; without the right to read the directory the name is left out. */
export async function names(): Promise<(ref: unknown) => string> {
  const list = await directory().catch((e: unknown) => { if (e instanceof ApiError && e.status === 403) return [] as Person[]; throw e; });
  const m = new Map(list.map((p) => [t(p.userRef), p.displayName]));
  return (ref) => m.get(t(ref)) ?? '';
}
export const path = (...x: string[]) => x.map((p, i) => (i % 2 ? seg(p) : p)).join('/');
