/**
 * Papers the hospital's system itself numbers, counts and keeps (operations-core PrintApi): the phone asks for one copy, receives that very copy and
 * hands it to the phone's print page. Nothing on the paper is made here. The same entry sent again is the same copy, never a further one.
 */
import * as PrintModule from 'expo-print';
import { Platform } from 'react-native';
import { ApiError } from '../../../api/client';
import type { Ctx, FormWire, Option, Outcome, Values, WireField, WireRow } from '../types';
import { hospitalInstant, hospitalToday, isoDate, join, typedDate } from '../util';
import { bill, money, n, rawOf, refuse, rowsOf, s, seg, send } from './kit';

/** The phone's own print page; the tests put a stand-in here. */
export const printer = { print: (html: string): Promise<unknown> => PrintModule.printAsync({ html }) };

/** Asks for one numbered copy (`path` after print/) and opens the print page with it. */
export async function numberedCopy(ctx: Ctx, path: string, body: Record<string, unknown>, key: string): Promise<Outcome> {
  // A browser prints the page on the screen instead of the paper: no copy may be counted for that.
  if (Platform.OS === 'web') return refuse(ctx, 'Print this from a phone, or on the hospital computer.', 'Imprimez ceci depuis un téléphone ou sur l’ordinateur de l’hôpital.');
  const copy = await send(ctx, `print/${path}`, { locale: ctx.lang, ...body }, key);
  const html = s(copy.html);
  if (!html) return refuse(ctx, 'The hospital sent no paper. Print it on the hospital computer.', 'L’hôpital n’a pas envoyé de document. Imprimez-le sur l’ordinateur de l’hôpital.');
  // The copy is already counted. An answer "unknown" keeps the key, so trying again prints this same copy and counts no other.
  try { await printer.print(html); } catch { throw new ApiError(0, 'not printed'); }
  const no = n(copy.copyNo), again = copy.duplicate === true, draft = copy.official === false;
  return {
    kind: 'sent',
    message: `${join(`Copy ${no} opened for printing`, again && 'marked as a duplicate', draft && 'not official: the hospital has not approved its model yet')}.|${join(`Exemplaire ${no} ouvert pour l’impression`, again && 'marqué comme duplicata', draft && 'non officiel : l’hôpital n’a pas encore approuvé son modèle')}.`,
  };
}

const NOTE = 'The hospital’s system numbers and keeps this copy. A further copy is marked as a duplicate.|Le système de l’hôpital numérote et garde cet exemplaire. Tout autre exemplaire est marqué comme duplicata.';
type Ask = { fields?: WireField[]; note?: string; when?: (row: WireRow) => boolean; initial?: FormWire['initial']; check?: FormWire['check'] };
/** A button that prints one numbered copy, after the person confirms it. */
export const numbered = (title: string, path: (row: WireRow | null, values: Values, ctx: Ctx, key: string) => string | [string, Record<string, unknown>] | Promise<string>, more: Ask = {}): FormWire & { when?: (row: WireRow) => boolean } => ({
  title, submitLabel: 'Print|Imprimer', fields: more.fields ?? [], note: more.note ?? NOTE, when: more.when, initial: more.initial, check: more.check,
  submit: async ({ values, row, key, ctx }) => { const p = await path(row, values, ctx, key); return typeof p === 'string' ? numberedCopy(ctx, p, {}, key) : numberedCopy(ctx, p[0], p[1], key); },
});

// ---------------------------------------------------------------- the cashier's books

const dayAfter = (iso: string) => new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
/** Today's book ends now. The same entry sent again must name the same moment, or the service would take it for another request. */
const ends = new Map<string, string>();
const nowOf = (key: string) => { const t = ends.get(key) ?? new Date().toISOString(); ends.set(key, t); return t; };
export const CASH_BOOK = numbered('Cash book|Brouillard de caisse', (_row, v, _ctx, key) => {
  const day = isoDate(v[0])!;
  return ['cash-book', { from: hospitalInstant(v[0], '00:00'), until: day === hospitalToday() ? nowOf(key) : hospitalInstant(typedDate(dayAfter(day)), '00:00') }];
}, {
  fields: [{ l: 'Day|Jour', ty: 'date', req: true }],
  note: 'Every movement of the hospital’s cash, bank and mobile money accounts on this day, not only this till. The hospital’s system numbers and keeps the copy.|Tous les mouvements des comptes de caisse, de banque et de mobile money de l’hôpital ce jour-là, pas seulement cette caisse. Le système de l’hôpital numérote et garde l’exemplaire.',
  initial: (_ctx, row) => { const at = s(rawOf(row).openedAt); return { 0: typedDate(at ? hospitalToday(new Date(at)) : hospitalToday()) }; },
  check: (v) => ((isoDate(v[0]) ?? '') > hospitalToday() ? ['This day has not come yet.|Ce jour n’est pas encore arrivé.'] : []),
});
export const COUNT_SHEET = numbered('Denomination count sheet|Billetage', (row) => `billetage/${seg(row!.id)}`, {
  when: (r) => rawOf(r).status !== 'CLOSED',
  note: 'A sheet with the notes and coins of the hospital, to fill in by hand. The total counted is then typed under “Cash up and close”.|Une feuille avec les billets et pièces de l’hôpital, à remplir à la main. Le total compté se saisit ensuite dans « Arrêter la caisse ».',
});
export const SHIFT_SLIP = numbered('Bank or mobile money deposit slip|Bordereau de versement', (row) => `deposit-slips/${seg(row!.id)}`, {
  // An open till without a recorded deposit has no amount to print yet.
  when: (r) => rawOf(r).status === 'CLOSED',
  note: 'Shows the deposits recorded for this shift. When none is recorded, it shows the cash above the opening float and leaves the accounts to write by hand.|Indique les versements enregistrés pour cette caisse. Sans versement enregistré, il indique les espèces au-delà du fond de caisse et laisse les comptes à écrire à la main.',
});

// ---------------------------------------------------------------- insurers

/** Named as the accounts name the insurer, which is not always the name on a claim: chosen, never guessed. */
const insurers = async (ctx: Ctx): Promise<Option[]> => {
  const r = await bill<Record<string, unknown>>('ledger/subledger', { kind: 'INSURERS' }), m = await money(ctx);
  return rowsOf(r).filter((p) => n(p.settledMinor) > 0).map((p) => ({ value: s(p.payerRef), label: join(s(p.payerRef), m.show(p.settledMinor, r.currency)) }));
};
export const REMITTANCE = numbered('Insurer remittance|Avis de règlement assureur', (_row, v) => ['remittances', { payerRef: v[0] }], {
  fields: [{ l: 'Insurer|Assureur', ty: 'select', req: true, options: insurers }],
  note: 'Lists the parts of bills this insurer has paid, as the accounts hold them. Only insurers with a recorded payment are offered.|Liste les parts de factures payées par cet assureur, telles qu’en comptabilité. Seuls les assureurs avec un paiement enregistré sont proposés.',
});

// ---------------------------------------------------------------- receipts

export const isAdvance = (row: WireRow | null) => !!s(rawOf(row).depositId) && !s(rawOf(row).paymentId);
/** A receipt of a payment, or of money left in advance. */
export const receiptPath = (row: WireRow | null) => `${isAdvance(row) ? 'deposits' : 'receipts'}/${seg(row!.id)}`;
