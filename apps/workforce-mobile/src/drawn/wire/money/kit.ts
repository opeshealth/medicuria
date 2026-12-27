/**
 * Shared by the cash desk, billing, finance and insurance pages: reads and sends of the billing service (operations M19), amounts,
 * ways of paying, patient names, and the service's refusal codes in plain words.
 */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import type { Ctx, Lang, MissingWire, Option, WireField, WireRow } from '../types';
import { afterSend, hospitalInstant, num, refusalWords, showDate, showNumber } from '../util';
import { searchBody } from '../shared/registry';
import { withUnread } from '../unread';

export type Rec = Record<string, unknown>;
export const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
export const n = (v: unknown): number => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
export const say = (ctx: Ctx, en: string, fr: string) => (ctx.lang === 'fr' ? fr : en);
/** The chosen language of an "English|French" text. */
export const pick = (t: string, lang: Lang) => { const [en, fr] = t.split('|'); return lang === 'fr' ? fr ?? en : en; };
export const missing = (why: string): MissingWire => ({ kind: 'missing', why });
export const NO_PROFILE = missing('The medical record is for the care team. This page shows what concerns the bill.|Le dossier médical est réservé à l’équipe de soins. Cette page montre ce qui concerne la facture.');
export const rawOf = (row: WireRow | null): Rec => (row?.raw ?? {}) as Rec;
/** A list answer: an array, or a page with `items`. */
export const rowsOf = (r: unknown): Rec[] => (Array.isArray(r) ? r : Array.isArray((r as Rec | null)?.items) ? (r as { items: Rec[] }).items : []) as Rec[];
/** A short number people can read to each other: a claim or a refund, or a patient the registry gave no number for. */
export const short = (id: unknown) => s(id).slice(0, 8).toUpperCase();

const BILLING = 'operations/M19/billing/';
export const bill = <T = unknown>(path: string, params?: Record<string, string | number | boolean | null | undefined>) => mx.get<T>('operations', BILLING + path, params);

/** Refusals of the billing and insurance services that a person can act on. Every other refusal keeps the app's general words. */
const WORDS: Record<string, string> = {
  open_shift_required: 'Open your shift first, then take the payment.|Ouvrez d’abord votre caisse, puis encaissez.',
  shift_already_open: 'You already have an open shift.|Vous avez déjà une caisse ouverte.',
  shift_currency_mismatch: 'Your shift is in another currency than this bill.|Votre caisse est dans une autre monnaie que cette facture.',
  variance_reason_required: 'The count differs from what is expected. Explain the difference.|Le comptage diffère du montant attendu. Expliquez l’écart.',
  shift_close_needs_second_person: 'At this hospital another person closes your shift. It is waiting for them.|Dans cet hôpital, une autre personne clôture votre caisse. Elle l’attend.',
  amount_exceeds_balance: 'This is more than what is still owed on the bill.|C’est plus que ce qui reste dû sur la facture.',
  external_ref_reused: 'This transaction number is already used on another payment.|Ce numéro de transaction est déjà utilisé pour un autre paiement.',
  bill_changed: 'This bill has just changed. Go back to the list and check the new amount.|Cette facture vient de changer. Revenez à la liste et vérifiez le nouveau montant.',
  nothing_to_bill: 'There is nothing left to pay on this bill.|Il ne reste rien à payer sur cette facture.',
  draft_invoice_for_payer: 'Billing must first issue the invoice of the other payer.|La facturation doit d’abord émettre la facture de l’autre payeur.',
  maker_checker_violation: 'Another person must do this: you prepared or asked for it.|Une autre personne doit le faire : vous l’avez préparé ou demandé.',
  cash_exceeds_drawer: 'There is not enough cash in your drawer.|Il n’y a pas assez d’espèces dans votre caisse.',
  no_calculated_charges: 'There is nothing on this account that can still be discounted.|Rien sur ce compte ne peut encore recevoir une remise.',
  no_open_charges: 'There is nothing new to bill on this account.|Il n’y a rien de nouveau à facturer sur ce compte.',
  discount_already_requested: 'A discount is already waiting for a decision.|Une remise attend déjà une décision.',
  discount_exceeds_charge: 'The discount is more than the price.|La remise dépasse le prix.',
  coverage_already_exists: 'This account already has such an agreement.|Ce compte a déjà un tel accord.',
  credit_limit_above_policy: 'This is above what the hospital allows.|C’est au-dessus de ce que l’hôpital permet.',
  coverage_period_above_policy: 'The date is later than the hospital allows.|La date est plus éloignée que ce que l’hôpital permet.',
  allocation_exceeds_balance: 'This is more than what is still owed on the bill.|C’est plus que ce qui reste dû sur la facture.',
  credit_note_exceeds_balance: 'The credit note is more than what is still owed on the invoice.|L’avoir dépasse ce qui reste dû sur la facture.',
  payment_has_refund: 'A refund already exists for this payment.|Un remboursement existe déjà pour ce paiement.',
  account_already_open: 'This patient already has an open account.|Ce patient a déjà un compte ouvert.',
  visit_already_has_account: 'This visit already has an account.|Cette visite a déjà un compte.',
  draft_invoice_exists: 'A draft invoice already exists for this account.|Une facture en brouillon existe déjà pour ce compte.',
  dispute_already_open: 'A dispute is already open on this invoice.|Un litige est déjà ouvert sur cette facture.',
  invoice_not_issued: 'The invoice must be issued first.|La facture doit d’abord être émise.',
  bill_not_issued: 'The invoice must be issued first.|La facture doit d’abord être émise.',
  patient_not_admitted: 'This patient is not admitted.|Ce patient n’est pas hospitalisé.',
  patient_not_in_a_bed: 'This patient is not in a bed.|Ce patient n’occupe pas de lit.',
  deposit_tender_needs_gateway: 'This way of paying is confirmed by the operator. Take the money in cash or with a transaction number.|Ce mode est confirmé par l’opérateur. Encaissez en espèces ou avec un numéro de transaction.',
  expense_tender_needs_gateway: 'Choose a way of paying that does not go through an operator.|Choisissez un mode de paiement sans opérateur.',
  duplicate_vendor_bill: 'This supplier bill is already recorded.|Cette facture fournisseur est déjà enregistrée.',
  cash_exceeds_book: 'There is not enough cash for this payment.|Il n’y a pas assez d’espèces pour ce paiement.',
  journal_unbalanced: 'Debit and credit must be the same.|Le débit et le crédit doivent être égaux.',
  system_account_not_postable: 'One of these accounts is kept by the system and cannot be written by hand.|Un de ces comptes est tenu par le système et ne s’écrit pas à la main.',
  period_already_locked: 'This month is already closed.|Ce mois est déjà clôturé.',
  reconciliation_already_open: 'A reconciliation of this account is already open.|Un rapprochement de ce compte est déjà ouvert.',
  close_note_required: 'The bank and the books differ. Explain the difference.|La banque et les livres diffèrent. Expliquez l’écart.',
  statement_already_recorded: 'The bank balance is already recorded on this reconciliation and cannot be changed.|Le solde bancaire est déjà enregistré sur ce rapprochement et ne peut pas changer.',
  coverage_not_active: 'This cover has ended.|Cette prise en charge est terminée.',
  eligibility_not_confirmed: 'The insurer has not confirmed this cover yet.|L’assureur n’a pas encore confirmé cette prise en charge.',
  independent_checker_required: 'Another person must take this step.|Une autre personne doit faire cette étape.',
  invalid_transition: 'This step no longer fits. Check the list.|Cette étape ne convient plus. Vérifiez la liste.',
  invalid_state: 'This is not possible at its present step. Nothing was changed. Check the list.|Ce n’est pas possible à son étape actuelle. Rien n’a été modifié. Vérifiez la liste.',
  reason_required: 'Write the reason.|Écrivez le motif.',
  no_postable_charges: 'There is nothing to bill on this account.|Il n’y a rien à facturer sur ce compte.',
  discount_decision_pending: 'A discount is waiting for a decision. It must be decided first.|Une remise attend une décision. Elle doit d’abord être décidée.',
  account_closed: 'This account is closed.|Ce compte est clôturé.',
  charge_already_captured: 'This service is already on the bill.|Cet acte est déjà sur la facture.',
  charge_on_issued_invoice_use_credit_note: 'This service is on an issued invoice. Ask for a credit note instead.|Cet acte est sur une facture émise. Demandez plutôt un avoir.',
  correction_already_requested: 'This correction is already waiting for a decision.|Cette correction attend déjà une décision.',
  cancellation_already_requested: 'This cancellation is already waiting for a decision.|Cette annulation attend déjà une décision.',
  cancellation_needs_request: 'At this hospital another person decides on a cancellation. Ask for it instead.|Dans cet hôpital, une autre personne décide de l’annulation. Faites plutôt une demande.',
  self_approval_refused: 'Another person must decide: you recorded it.|Une autre personne doit décider : vous l’avez enregistré.',
  not_approved: 'This is not approved yet.|Ce n’est pas encore approuvé.',
  finance_manager_reconcile_off: 'At this hospital this job does not reconcile accounts.|Dans cet hôpital, ce poste ne fait pas les rapprochements.',
  statement_required: 'Enter the balance of the bank statement first.|Saisissez d’abord le solde du relevé bancaire.',
  account_has_several_currencies: 'This account holds several currencies. Reconcile it on the computer.|Ce compte contient plusieurs monnaies. Faites le rapprochement sur l’ordinateur.',
  reconciliation_closed: 'This reconciliation is already closed.|Ce rapprochement est déjà clôturé.',
  payment_marked_not_received: 'This money was recorded as never received.|Cet argent a été noté comme jamais reçu.',
  cash_in_open_drawer: 'This cash is still in an open drawer. The shift must be closed first.|Ces espèces sont encore dans une caisse ouverte. Elle doit d’abord être clôturée.',
  drawer_holds_cash_only: 'A drawer holds cash only.|Une caisse ne contient que des espèces.',
  transfer_money_accounts_only: 'Money moves only between cash, bank and mobile money accounts.|L’argent ne passe qu’entre comptes de caisse, de banque et de mobile money.',
  not_shift_owner: 'This is another person’s shift.|C’est la caisse d’une autre personne.',
  tender_not_configured: 'This way of paying is not set up at this hospital.|Ce mode de paiement n’est pas configuré dans cet hôpital.',
  gateway_not_configured: 'The mobile money link is not set up. Take the money in cash or with a transaction number.|La liaison mobile money n’est pas configurée. Encaissez en espèces ou avec un numéro de transaction.',
  gateway_refund_not_configured: 'This refund cannot go through the operator. Ask finance how to pay it back.|Ce remboursement ne peut pas passer par l’opérateur. Demandez à la comptabilité comment rembourser.',
  posting_account_not_configured: 'The accounting account for this is not set up yet. Finance proposes it in Billing setup, as a System account, and another person approves it.|Le compte comptable nécessaire n’est pas encore défini. La comptabilité le propose dans les paramètres de facturation, comme Compte système, et une autre personne l’approuve.',
  payer_rules_not_configured: 'This insurer has no code yet. The insurance office adds one first: Add a code.|Cet assureur n’a encore aucun code. Le bureau des assurances en ajoute d’abord un : Ajouter un code.',
  payer_active_suspend_first: 'This insurer is in use. Its codes are changed on the hospital computer.|Cet assureur est en service. Ses codes se changent sur l’ordinateur de l’hôpital.',
  duplicate_entry: 'This is already recorded.|C’est déjà enregistré.',
  deposit_amount_exceeds_held: 'This is more than what is left of the advance.|C’est plus que ce qui reste de l’avance.',
  deposit_amount_exceeds_due: 'This is more than what is still owed on the bill.|C’est plus que ce qui reste dû sur la facture.',
  deposit_refund_already_open: 'Giving back this advance is already asked.|Le remboursement de cette avance est déjà demandé.',
  print_template_not_configured: 'The hospital has not approved the model of this paper yet. Finance adds it on the hospital computer.|L’hôpital n’a pas encore approuvé le modèle de ce document. La comptabilité l’ajoute sur l’ordinateur de l’hôpital.',
  account_not_cleared: 'This account is not settled yet.|Ce compte n’est pas encore soldé.',
  payment_not_printable: 'This payment is not confirmed yet, so it has no receipt.|Ce paiement n’est pas encore confirmé ; il n’a pas de reçu.',
  tariff_not_configured: 'This service has no price yet. Billing must set it first.|Cet acte n’a pas encore de prix. La facturation doit d’abord le fixer.',
};
export const refusalCode = (e: unknown): string => (e instanceof ApiError ? s((e.data as Rec | null)?.error ?? (e.data as Rec | null)?.code) : '');
/** A refusal said in words the person can use. It stays a refusal: nothing is swallowed, and a lost answer is passed on untouched. */
export function explain(e: unknown, lang: Lang, words: Record<string, string> = WORDS): never {
  const code = refusalCode(e), w = words[code] ?? words[code.split(':')[0]];
  if (e instanceof ApiError && e.status >= 400 && e.status < 500 && w) throw new ApiError(422, pick(w, lang), e.data);
  throw e;
}
/** What went wrong, in words, for the screens that are not drawn pages. `sending`: the entry may already be recorded, and sending it again is safe. */
export function plain(e: unknown, lang: Lang, sending = false): string {
  if (!(e instanceof ApiError)) return e instanceof Error && !(e instanceof TypeError) ? e.message : pick('This did not work. Try again.|Cela n’a pas fonctionné. Réessayez.', lang);
  const known = WORDS[refusalCode(e)];
  if (known) return pick(known, lang);
  const words = refusalWords(e.status, e.message, lang === 'fr');
  return sending && afterSend(e.status) === 'unknown' ? `${words} ${pick('It may already be recorded: send the same entry again, it will not be counted twice.|C’est peut-être déjà enregistré : renvoyez la même saisie, elle ne sera pas comptée deux fois.', lang)}` : words;
}
export const refuse = (ctx: Ctx, en: string, fr: string): never => { throw new ApiError(422, say(ctx, en, fr)); };
/** One billing command. Optional values that were not filled in are left out: the service refuses unknown and empty fields. */
export async function send<T = Rec>(ctx: Ctx, path: string, body: Rec, key: string): Promise<T> {
  const full = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  try { return await mx.command<T>('operations', 'POST', BILLING + path, full, key); } catch (e) { return explain(e, ctx.lang); }
}

/** "25 000", "25,000" and "25.000" are all twenty-five thousand: a separator before exactly three digits groups thousands, as people write it here. */
export function minorOf(typed: string, decimals: number): number | null {
  const t = (typed ?? '').replace(/[\s\u00a0\u202f]/g, '');
  const v = /^\d{1,3}([.,]\d{3})+$/.test(t) && decimals < 3 ? Number(t.replace(/[.,]/g, '')) : num(t);
  if (v === null || v < 0) return null;
  const m = Math.round(v * 10 ** decimals);
  return Number.isSafeInteger(m) && Math.abs(m / 10 ** decimals - v) < 1e-9 ? m : null;
}

/**
 * The billing settings of the hospital (the same ones the cashier's pages on the computer follow), read again after a minute. A job or a hospital that cannot
 * read them gives none: every page then does what it did before the settings existed.
 */
let choices: Rec[] = [], choicesAt = 0, choicesRead: Promise<unknown> | null = null;
export async function hospitalChoices(): Promise<void> {
  if (Date.now() - choicesAt > 60_000) {
    choicesAt = Date.now();
    choicesRead = mx.get<{ settings?: Rec[] }>('operations', 'operations/M19/facility-settings').then((r) => { choices = rowsOf(r?.settings); }, () => { choices = []; });
  }
  await choicesRead;
}
/** One setting as it was last read; undefined when it was not. Call hospitalChoices first, when the page opens. */
export const choice = (key: string): unknown => choices.find((x) => x.key === key)?.value;
/** The entries of a list setting, such as the reasons of a discount, each with its code and its name in both languages. */
export const choiceList = (key: string): { code: string; en: string; fr: string }[] => { const v = choice(key); return Array.isArray(v) ? v.map((x: Rec) => ({ code: s(x.code), en: s(x.en), fr: s(x.fr) || s(x.en) })).filter((x) => x.code && x.en) : []; };
/** The name the hospital gives a currency. Without the setting, the CFA franc is FCFA as people write it here and any other currency its code. */
const currencyName = (code: string, lang: Lang) => choiceList('currency_display_names').find((x) => x.code === code)?.[lang === 'fr' ? 'fr' : 'en'] ?? (code === 'XAF' ? 'FCFA' : code);

/** Decimals of each currency, from the hospital's own list and nowhere else: XAF has none here, but that is the hospital's setting. */
let digits: Record<string, number> | null = null;
export const forgetMoney = () => { digits = null; tendersRead = null; choices = []; choicesAt = 0; };
async function currencies(): Promise<Record<string, number>> {
  if (digits) return digits;
  const out: Record<string, number> = {};
  for (const r of rowsOf(await bill('config/currencies'))) {
    const d = Number(r.minor_digits ?? r.minorDigits);
    if ((r.status === 'ACTIVE' || r.status === 'RETIRED') && Number.isInteger(d) && d >= 0 && d <= 4) out[s(r.code).trim()] = d;
  }
  digits = out;
  return out;
}
export type Money = { show(minor: unknown, currency: unknown): string; typed(minor: unknown, currency: unknown): string; minor(typed: string, currency: unknown): number | null; known(currency: unknown): boolean };
/** Shows and reads amounts. An amount whose currency is not in the hospital's list is not shown and cannot be sent. */
export async function money(ctx: Ctx): Promise<Money> {
  await hospitalChoices();
  const d = await currencies().catch((e: unknown) => { if (e instanceof ApiError && (e.status === 403 || e.status === 404 || e.status === 503)) return {} as Record<string, number>; throw e; });
  const at = (c: unknown) => d[s(c).trim()];
  const text = (minor: unknown, c: unknown) => {
    const k = at(c);
    if (k === undefined || minor === null || minor === undefined || minor === '') return '';
    return showNumber(Number(minor) / 10 ** k, ctx.lang, { min: k, max: k });
  };
  return {
    known: (c) => at(c) !== undefined,
    typed: (minor, c) => (at(c) === undefined ? '' : String(n(minor) / 10 ** at(c))),
    show: (minor, c) => { const t = text(minor, c); return t && `${t} ${currencyName(s(c).trim(), ctx.lang)}`; },
    minor: (typed, c) => {
      const k = at(c);
      return k === undefined ? null : minorOf(typed, k);
    },
  };
}
/** A typed amount as the service keeps it, or a refusal in words before anything is sent. */
export async function amount(ctx: Ctx, typed: string, currency: unknown, zero = false): Promise<number> {
  const m = await money(ctx);
  if (!m.known(currency)) return refuse(ctx, 'The hospital’s currency could not be read, so no amount is sent. Try again.', 'La monnaie de l’hôpital n’a pas pu être lue ; aucun montant n’est envoyé. Réessayez.');
  const v = m.minor(typed, currency);
  if (v === null || (!zero && v === 0)) return refuse(ctx, 'Check the amount.', 'Vérifiez le montant.');
  return v;
}
/** The one currency the hospital works in; asked only where no bill or account already says it. */
export async function currency(ctx: Ctx): Promise<string> {
  const active = rowsOf(await bill('config/currencies')).filter((r) => r.status === 'ACTIVE').map((r) => s(r.code).trim());
  if (active.length === 1) return active[0];
  if (active.includes('XAF')) return 'XAF';
  return refuse(ctx, 'The hospital’s currency is not set up.', 'La monnaie de l’hôpital n’est pas configurée.');
}

const TENDER: Record<string, string> = { CASH: 'Cash|Espèces', MOBILE_MONEY: 'Mobile money|Mobile money', CARD: 'Card|Carte', BANK_TRANSFER: 'Bank transfer|Virement bancaire', BANK: 'Bank transfer|Virement bancaire', CHEQUE: 'Cheque|Chèque', OTHER: 'Other|Autre', MTN_MOMO: 'MTN Mobile Money', ORANGE_MONEY: 'Orange Money' };
/** Words for a code this app does not know: "MAIN_SHELVES" → "Main shelves". */
export const codeWords = (code: unknown) => { const t = s(code).replace(/[_.-]+/g, ' ').trim().toLowerCase(); return t && t[0].toUpperCase() + t.slice(1); };
export const tenderName = (code: unknown, lang: Lang) => pick(TENDER[s(code)] ?? codeWords(code), lang);
export type Tender = { code: string; kind: string; requires_gateway?: boolean; status: string };
let tendersRead: Promise<Tender[]> | null = null, tendersAt = 0;
/** Read again after a minute: a way of paying the hospital adds or stops must not wait until the next sign-in. */
export async function tenders(): Promise<Tender[]> {
  if (Date.now() - tendersAt > 60_000) { tendersRead = null; tendersAt = Date.now(); }
  tendersRead ??= bill('config/tender-types').then((r) => rowsOf(r).filter((t) => t.status === 'ACTIVE') as Tender[]);
  try { return await tendersRead; } catch (e) { tendersRead = null; throw e; }
}
export const tenderOptions = async (ctx: Ctx): Promise<Option[]> => (await tenders()).map((t) => ({ value: t.code, label: tenderName(t.code, ctx.lang) }));
export const tenderOf = async (ctx: Ctx, code: string): Promise<Tender> => (await tenders()).find((t) => t.code === code) ?? refuse(ctx, 'Choose a way of paying.', 'Choisissez un mode de paiement.');
export const METHOD: WireField = { l: 'Method|Moyen', ty: 'select', req: true, options: (ctx) => tenderOptions(ctx) };
/** Refuses, in words, while the hospital has not chosen the account that holds advances: said before the cashier takes the money. A read that fails closes nothing. */
export async function advancesAccount(ctx: Ctx): Promise<void> {
  const set = await bill('config/system-accounts').then(rowsOf, () => null);
  if (set && !set.some((r) => r.role === 'PATIENT_DEPOSITS' && r.status === 'ACTIVE')) refuse(ctx, 'Do not take this money yet: the account that holds advances is not chosen. The finance manager sets it in Billing setup, under System accounts, and another person approves it.', 'N’encaissez pas encore cet argent : le compte des avances n’est pas choisi. Le responsable financier le définit dans les paramètres de facturation, sous Comptes système, et une autre personne l’approuve.');
}
export const REFERENCE: WireField = { l: 'Transaction number (not for cash)|Numéro de transaction (sauf espèces)', ty: 'text' };
/** The transaction number of a payment that is not cash: asked for, and never sent for cash. */
export function reference(ctx: Ctx, t: Tender, typed: string): string | undefined {
  const ref = typed.trim();
  if (t.kind === 'CASH') return undefined;
  const set = Number(choice('transaction_number_min_length')), least = Number.isInteger(set) && set >= 1 && set <= 40 ? set : 6;
  if (!t.requires_gateway && ref.length < least) return refuse(ctx, `Write the full transaction number (at least ${least} characters).`, `Écrivez le numéro de transaction complet (${least} caractères au moins).`);
  return ref || undefined;
}

export type Person = { name: string; born: string | null; sex: string | null; no: string };
/** Who the patients of a list are, 50 to a read. Without a name the patient number is shown; a job that may not read names gets short record numbers instead. */
export async function people(ids: unknown[]): Promise<Map<string, Person>> {
  const all = [...new Set(ids.map((x) => s(x).toLowerCase()).filter((x) => /^[0-9a-f-]{36}$/.test(x)))].slice(0, 200);
  const out = new Map<string, Person>();
  const parts: string[][] = [];
  for (let i = 0; i < all.length; i += 50) parts.push(all.slice(i, i + 50));
  for (const r of await Promise.all(parts.map((p) => mx.get<Rec>('clinical', `clinical/patients/names?ids=${p.join(',')}`).catch(() => null))))
    for (const p of rowsOf(r)) if (p.legalName || p.patientNumber) out.set(s(p.patientId).toLowerCase(), { name: s(p.legalName), no: s(p.patientNumber), born: (p.dateOfBirth as string | null) ?? null, sex: (p.administrativeSex as string | null) ?? null });
  return out;
}
export const numberOf = (who: Map<string, Person>, id: unknown) => who.get(s(id).toLowerCase())?.no || short(id);
/** Who the patients are that a billing list leaves without a name: one read for the list, and none when every row has its name. */
export const nameless = (list: Rec[]) => people(list.filter((r) => !s(r.patientName)).map((r) => r.patientRef));
export const nameOf = (who: Map<string, Person>, id: unknown, ctx: Ctx, given?: unknown) =>
  s(given) || who.get(s(id).toLowerCase())?.name || (s(id) ? `${say(ctx, 'Patient', 'Patient')} ${numberOf(who, id)}` : say(ctx, 'Patient not linked', 'Patient non lié'));

export const PATIENT: WireField = { l: 'Patient|Patient', ty: 'text', req: true, hint: 'Full name, phone number or patient number|Nom complet, téléphone ou numéro du patient' };
/** The one patient a typed name, phone or patient number (SPH-0000123, or the 8 characters on older papers) stands for. Several or none is said, never guessed. */
export async function onePatient(ctx: Ctx, typed: string): Promise<{ id: string; label: string }> {
  const t = typed.trim().replace(/\s+/g, ' ');
  const card = searchBody(t);
  const body = card && 'patientNumber' in card ? card : /^[0-9a-f]{8}$/i.test(t) ? { recordPrefix: t.toLowerCase() } : /^[+\d][\d\s().-]*$/.test(t) && t.replace(/\D/g, '').length >= 6 ? { phone: t } : t.length >= 2 && !/\d/.test(t) ? { legalName: t } : null;
  if (!body) return refuse(ctx, 'Write the patient’s full name, phone number or patient number.', 'Écrivez le nom complet, le téléphone ou le numéro du patient.');
  // A search changes nothing, so it does not use the form's key.
  const answer = await mx.command('clinical', 'POST', 'clinical/patients/search', body).catch((e: unknown) => {
    // An older service does not know the search by patient number.
    if (body === card && e instanceof ApiError && e.status === 400) return [];
    throw e;
  });
  const found = rowsOf(answer).filter((p) => p.identityStatus !== 'MERGED').map((p) => s(p.patientId)).filter(Boolean);
  if (!found.length) return refuse(ctx, 'No patient matches. Check the name, or use the patient number.', 'Aucun patient ne correspond. Vérifiez le nom ou utilisez le numéro du patient.');
  if (found.length > 1) {
    const who = await people(found.slice(0, 5));
    const list = found.slice(0, 5).map((id) => { const p = who.get(id.toLowerCase()); return [p?.name, showDate(p?.born, ctx.lang), numberOf(who, id)].filter(Boolean).join(' '); }).join('; ');
    return refuse(ctx, `Several patients match: ${list}. Write the patient number.`, `Plusieurs patients correspondent : ${list}. Écrivez le numéro du patient.`);
  }
  const one = await people(found), p = one.get(found[0].toLowerCase());
  return { id: found[0], label: [p?.name || numberOf(one, found[0]), showDate(p?.born, ctx.lang)].filter(Boolean).join(', ') };
}

/** End of a chosen day on the hospital's clock. */
export const endOfDay = (typed: string) => hospitalInstant(typed, '23:59');
export const startOfDay = (typed: string) => hospitalInstant(typed, '00:00');

/** Reads several lists at once. A list this job may not see is left out; when none could be read the last error is shown. */
export async function readable<T>(reads: Promise<T>[]): Promise<(T | null)[]> {
  let last: unknown = null, some = false; const failed: unknown[] = [];
  const out = await Promise.all(reads.map((p) => p.then((v) => { some = true; return v; }, (e: unknown) => {
    if (!(e instanceof ApiError && e.status === 403)) last = e; else last ??= e;
    failed.push(e);
    return null;
  })));
  if (!some && last) throw last;
  return withUnread(out, failed, reads.length);
}
/** An invoice, receipt or deposit number as it is printed. */
export const docNo = (prefix: 'INV' | 'RC' | 'DEP', v: unknown) => (!s(v) ? '' : /^[A-Z]+-/.test(s(v)) ? s(v) : `${prefix}-${s(v)}`);
export { seg };
