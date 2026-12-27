/**
 * Shared by the supply pages (stock office, purchasing, kitchen, biomedical). Paths and field names follow the Java handlers of
 * services/operations-core; every command carries commandId = the form's own key, so a second send never records twice.
 */
import { ApiError, currentRequestLanguage } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { CODES } from '../../../stores/codes';
import { createItem as create, oneLine, REF, settingCodes, transitionItem as transition } from '../../../stores/ops';
import type { Bi } from '../../spec';
import type { Ctx, DocData, FormWire, Lang, MissingWire, Option, Outcome, ScreenWire, Tone, Values, WireField, WireRow } from '../types';
import { rememberRow } from '../rows';
import { explain, minorOf, refusalCode } from '../money/kit';
import { fcfa, join, num, showDate, showNumber } from '../util';

export type Rec = Record<string, unknown>;
export const S = 'operations/M22/stores', SO = `${S}/office`, P = 'operations/M21/procurement', PO = `${P}/office`, PF = `${P}/forms`;

export const get = <T = Rec[]>(path: string, params?: Record<string, string | number | boolean | undefined>) => mx.get<T>('operations', path, params);
/** The stores' own refusals in plain words. Three of them speak of a reload, which only the older screens do. */
const REFUSED: Record<string, string> = {
  ...Object.fromEntries(Object.entries(CODES).map(([k, w]) => [k, `${w.en}|${w.fr}`])),
  stale_version: 'Someone else changed this in the meantime. Go back to the list and check it.|Quelqu’un d’autre l’a modifié entre-temps. Revenez à la liste et vérifiez.',
  transition_denied: 'This step is no longer possible. Go back to the list and check it.|Cette étape n’est plus possible. Revenez à la liste et vérifiez.',
  quotation_mismatch: 'The chosen quotation and the purchase request do not have the same total. Record a quotation for the same total, or ask for the purchase again with the new price.|Le devis choisi et la demande d’achat n’ont pas le même total. Saisissez un devis du même total, ou refaites la demande avec le nouveau prix.',
  loan_already_decided: 'This loan was already approved or cancelled. Check the list.|Ce prêt est déjà approuvé ou annulé. Vérifiez la liste.',
  loan_not_open: 'This loan is not open: it was already returned or cancelled, or is not approved yet. Check the list.|Ce prêt n’est pas ouvert : il est déjà rendu ou annulé, ou pas encore approuvé. Vérifiez la liste.',
  mortuary_or_resource_integrity_conflict: 'The record has changed in the meantime. Nothing was saved. Check the list.|Le dossier a changé entre-temps. Rien n’a été enregistré. Vérifiez la liste.',
};
/** Refusals that really are about who the person is. */
const ACCESS = /denied|grant|permission|identity|tenant|capability|authori[sz]/;
/** The service answers most refusals with 403, also for a wrong entry: without its words the person would read "no permission". */
function refused(e: unknown): never {
  const lang = currentRequestLanguage();
  if (e instanceof ApiError && e.status === 403 && /^invalid_/.test(refusalCode(e)) && !REFUSED[refusalCode(e)]) throw new ApiError(422, say('This entry was not accepted. Check the fields.|Cette saisie n’a pas été acceptée. Vérifiez les champs.', lang), e.data);
  const code = refusalCode(e);
  if (e instanceof ApiError && e.status === 403 && code && !REFUSED[code] && !REFUSED[code.split(':')[0]] && !ACCESS.test(code)) throw new ApiError(422, say('The hospital did not accept this step. Nothing was saved. Refresh the list and check the record.|L’hôpital n’a pas accepté cette étape. Rien n’a été enregistré. Actualisez la liste et vérifiez le dossier.', lang), e.data);
  return explain(e, lang, REFUSED);
}
export const post = (path: string, body: Rec, key: string) => mx.command<Rec>('operations', 'POST', path, { ...oneLine(body), commandId: key }, key).catch(refused);
/** For the few steps whose body has no commandId (the key still travels in the header). */
export const postPlain = (path: string, body: Rec, key: string) => mx.command<Rec>('operations', 'POST', path, body, key).catch(refused);
export const transitionItem: typeof transition = (module, item, action, fields, key) => transition(module, item, action, fields, key).catch(refused);
export const createItem: typeof create = (module, type, fields, key) => create(module, type, fields, key).catch(refused);
export { seg };

export const text = (r: Rec | null | undefined, k: string): string => { const v = r?.[k]; return v === null || v === undefined ? '' : String(v); };
export const amount = (r: Rec | null | undefined, k: string): number | null => { const v = text(r, k); return v === '' ? null : num(v); };
export const rec = (row: WireRow | null): Rec => (row?.raw ?? {}) as Rec;
export const say = (b: Bi, lang: Lang): string => { const [en, fr] = b.split('|'); return lang === 'fr' ? fr ?? en : en; };
export const sent = (message: Bi): Outcome => ({ kind: 'sent', message });
export const missing = (why: Bi): MissingWire => ({ kind: 'missing', why });
/** Money of the hospital: whole francs in FCFA, any other currency by its own name. */
export const money = (n: unknown, currency: unknown, lang: Lang): string => {
  if (n === null || n === undefined || n === '') return '';
  const cur = String(currency ?? '').trim();
  return cur && cur !== 'XAF' ? `${showNumber(Number(n), lang)} ${cur}` : fcfa(String(n), lang);
};

export type Words = Record<string, { label: Bi; tone?: Tone }>;
export const state = (words: Words, code: string): WireRow['status'] => words[code] ?? (code ? { label: 'Other state|Autre état', tone: 'plain' } : undefined);

/** Department names by code. Names only: when they cannot be read the short code is shown instead. */
export async function unitNames(lang: Lang): Promise<(code: string) => string> {
  const rows = await get(`${SO}/forms/departments`).catch(() => [] as Rec[]);
  const m = new Map(rows.map((u) => [text(u, 'unitCode'), text(u, lang) || text(u, 'en')]));
  return (code) => m.get(code) ?? code;
}
export const unitOptions = async (ctx: Ctx): Promise<Option[]> => (await get(`${SO}/forms/departments`)).map((u) => ({ value: text(u, 'unitCode'), label: text(u, ctx.lang) || text(u, 'en') }));

/** Reads a long list page by page, up to `max` rows. Only for the lists that take offset. */
export async function pages(path: string, params: Record<string, string | number> = {}, max = 600): Promise<Rec[]> {
  const out: Rec[] = [];
  for (let offset = 0; offset < max; offset += 200) {
    const r = await get<Rec[] | { items: Rec[] }>(path, { ...params, limit: 200, offset });
    const rows = Array.isArray(r) ? r : r.items;
    out.push(...rows);
    if (rows.length < 200) break;
  }
  return out;
}
export const items = () => pages(`${SO}/items-overview`);
export const itemTitle = (r: Rec, lang: Lang) => (lang === 'fr' && text(r, 'titleFr')) || text(r, 'title');
export const itemOptions = async (ctx: Ctx): Promise<Option[]> => (await items()).filter((i) => i.retired !== true).map((i) => ({ value: text(i, 'itemId'), label: join(itemTitle(i, ctx.lang), text(i, 'unit')) }));
export async function itemNames(lang: Lang): Promise<(id: string) => string> {
  const m = new Map((await items().catch(() => [] as Rec[])).map((i) => [text(i, 'itemId'), itemTitle(i, lang)]));
  return (id) => m.get(id) || (lang === 'fr' ? 'Article' : 'Item');
}
/** A batch on a shelf, as one choice: item, batch and bin travel together so they can never be mixed up. */
export const batchValue = (r: Rec) => [text(r, 'itemId'), text(r, 'lot'), text(r, 'bin')].join('|');
export const batchOf = (v: string) => { const [itemId = '', lot = '', bin = ''] = v.split('|'); return { itemId, lot, bin }; };
export const batches = (q?: string) => pages(`${SO}/batches`, q ? { view: 'ALL', q } : { view: 'ALL' });
export const batchLabel = (r: Rec, lang: Lang) => join(text(r, 'title'), `${lang === 'fr' ? 'Lot' : 'Batch'} ${text(r, 'lot')}`, `${lang === 'fr' ? 'Case' : 'Bin'} ${text(r, 'bin')}`,
  `${text(r, 'available')} ${lang === 'fr' ? 'disponibles' : 'available'}`, text(r, 'expiryDate') && showDate(text(r, 'expiryDate'), lang));
export const batchOptions = async (ctx: Ctx): Promise<Option[]> => (await batches()).map((r) => ({ value: batchValue(r), label: batchLabel(r, ctx.lang) }));
export const binOptions = async (): Promise<Option[]> => (await pages(`${SO}/stores-bins`)).filter((b) => b.retired !== true && b.storeRetired !== true).map((b) => ({ value: text(b, 'bin'), label: join(text(b, 'bin'), text(b, 'store')) }));
export const supplierOptions = async (): Promise<Option[]> => (await get(`${PO}/suppliers`, { limit: 200 })).map((r) => ({ value: text(r, 'supplierId'), label: text(r, 'title') }));
export const goodSupplierOptions = async (): Promise<Option[]> => (await get(`${PO}/suppliers`, { limit: 200 })).filter((r) => r.status === 'SUPPLIER_QUALIFIED').map((r) => ({ value: text(r, 'supplierId'), label: text(r, 'title') }));
/** A second person: everybody with a current access, except the person signed in. */
export const witnessOptions = async (ctx: Ctx): Promise<Option[]> => (await get(`${SO}/forms/staff-options`)).filter((r) => text(r, 'actorId') !== ctx.userId).map((r) => ({ value: text(r, 'actorId'), label: text(r, 'label') }));
export const codeOptions = (module: 'M22' | 'M23', key: string, leave: string[] = []) => async (ctx: Ctx): Promise<Option[]> =>
  (await settingCodes(module, key)).filter((c) => !leave.includes(c.code)).map((c) => ({ value: c.code, label: ctx.lang === 'fr' ? c.fr : c.en }));

/** The hospital's own rules of the stores (FacilitySettings M22), read fresh. null when they could not be read: nothing is then claimed about them. */
export type Rules = { key: string; value: unknown }[];
export const storeRules = (): Promise<Rules | null> => get<{ settings?: Rules }>('operations/M22/facility-settings').then((v) => v.settings ?? null, () => null);
export const ruleNumber = (rules: Rules | null, key: string): number | null => { const v = rules?.find((x) => x.key === key)?.value; return typeof v === 'number' ? v : null; };

/** May one person do both steps? true or false from the hospital's rules (1 = two people, 0 = one person), null when they could not be read, the server does not know a rule yet, or two rules differ. */
export const onePersonMay = async (module: 'M21' | 'M22', ...keys: string[]): Promise<boolean | null> => {
  const rules = module === 'M22' ? await storeRules() : await get<{ settings?: Rules }>('operations/M21/facility-settings').then((v) => v.settings ?? null, () => null);
  const found = keys.map((k) => ruleNumber(rules, k));
  return found.every((n) => n === 0) ? true : found.every((n) => n === 1) ? false : null;
};
export const ONE_PERSON: Bi = 'At this hospital one person may do both steps.|Dans cet hôpital, une seule personne peut faire les deux étapes.';
/** The note about the second person, as the hospital set it. Without an answer it says what holds in every hospital. `who` carries no full stop. */
export const personNote = (module: 'M21' | 'M22', who: Bi, ...keys: string[]) => async (): Promise<Bi> => {
  const one = await onePersonMay(module, ...keys), [en, fr] = who.split('|');
  if (one === true) return ONE_PERSON;
  return one === false ? `${en}.|${fr}.` : `${en}, unless the hospital lets one person do both.|${fr}, sauf si l’hôpital permet à une seule personne de faire les deux.`;
};

export const tick = (l: Bi): WireField => ({ l, ty: 'checkbox', req: true });
export const REASON_SHORT: Bi = 'Write a reason of at least 5 letters.|Écrivez un motif d’au moins 5 lettres.';
export const reasonAt = (i: number) => (v: Values): Bi[] => ((v[i] ?? '').trim().length < 5 ? [REASON_SHORT] : []);
export const WHOLE: Bi = 'Write a whole number of 1 or more.|Écrivez un nombre entier, 1 ou plus.';
/** "1,000" and "1.000" are one thousand, as people write it here; "0,500" is a half and no whole number. */
export const whole = (v: string | undefined, min = 1): number | null => { const x = /^\s*0+[.,]/.test(v ?? '') ? null : minorOf(v ?? '', 0); return x !== null && x >= min ? x : null; };
export const quantityAt = (i: number, min = 1) => (v: Values): Bi[] => (whole(v[i], min) === null ? [min === 0 ? 'Write a whole number.|Écrivez un nombre entier.' : WHOLE] : []);
export const BAD_REF: Bi = 'A number may hold letters, figures, - . / : and _ only, without spaces.|Un numéro ne contient que des lettres, des chiffres et - . / : _, sans espace.';
export const refAt = (i: number) => (v: Values): Bi[] => (v[i] && !REF.test(v[i].trim()) ? [BAD_REF] : []);
/** A reference made from the form's own key: the same after a retry. */
export const refFrom = (prefix: string, key: string) => `${prefix}-${key.replace(/-/g, '').slice(0, 12).toUpperCase()}`;

/** One tick or nothing to fill, then one command. */
export const step = (path: (r: Rec) => string, body: (r: Rec) => Rec, message: Bi, more: Partial<FormWire> = {}): FormWire => ({
  fields: [], ...more, submit: async ({ row, key }) => { const r = rec(row); await post(path(r), body(r), key); return sent(message); },
});

/**
 * A paper of one record, asked for from a page's button: the person chooses the record, then its own paper opens. `screen` and `button` say which
 * paper; the choices are the lines of `page` that have it, or `rows` when they come from elsewhere. Nothing is sent to the hospital.
 */
export const paperOf = (screen: string, button: string, what: Bi, page: () => ScreenWire, rows?: (ctx: Ctx) => Promise<WireRow[]>): FormWire => {
  const load = async (ctx: Ctx): Promise<WireRow[]> => {
    if (rows) return rows(ctx);
    const w = page(), when = Object.entries(w.rowActions ?? {}).find(([k]) => k.split('|')[0] === button)?.[1].when;
    return (await w.list!.load(ctx)).filter((r) => !r.notice && (!when || when(r)));
  };
  return {
    title: 'Choose the paper|Choisir le document', submitLabel: 'Show paper|Voir le document',
    fields: [{ l: what, ty: 'select', req: true, options: async (ctx) => (await load(ctx)).map((r) => ({ value: r.id, label: join(r.title, r.sub) })) }],
    submit: async ({ values: v, ctx }) => {
      const row = (await load(ctx)).find((r) => r.id === v[0]);
      if (!row) throw new Error(say('This line is no longer in the list. Choose again.|Cette ligne n’est plus dans la liste. Choisissez de nouveau.', ctx.lang));
      rememberRow(row);
      return { kind: 'sent', message: 'The paper is ready to see and print.|Le document est prêt à voir et à imprimer.', open: `/(staff)/desk/doc?screen=${encodeURIComponent(screen)}&a=${encodeURIComponent(button)}&of=record&row=${encodeURIComponent(row.id)}` };
    },
  };
};

/** What we owe a supplier: totals per currency and the payments recorded. */
export async function supplierStatement(supplierId: string, title: string, lang: Lang): Promise<DocData> {
  const r = await get<{ balances: Rec[]; payments: Rec[] }>(`${SO}/supplier-balance`, { supplierId });
  const of = (b: Rec, k: string) => money(b[k], b.currency, lang);
  return {
    facts: [['Supplier|Fournisseur', title]],
    head: ['Payment|Paiement', 'Invoice|Facture', 'Date|Date', 'Amount|Montant'],
    lines: r.payments.map((p) => [text(p, 'paymentRef'), text(p, 'invoiceRef'), showDate(text(p, 'paidOn'), lang), money(p.amountMinor, p.currency, lang)]),
    totals: r.balances.flatMap((b): [Bi, string][] => [
      ['Invoiced|Facturé', of(b, 'invoicedMinor')], ['Credit notes|Avoirs', of(b, 'creditedMinor')], ['Paid|Payé', of(b, 'paidMinor')], ['We owe|Nous devons', of(b, 'owedMinor')],
      ...(b.statementMinor === null || b.statementMinor === undefined ? [] : [['Their statement|Leur relevé', of(b, 'statementMinor')], ['Difference|Écart', of(b, 'differenceMinor')]] as [Bi, string][]),
    ]),
  };
}
/** A goods received note, as the hospital recorded it. */
export async function goodsReceived(itemId: string, receiptRef: string, lang: Lang): Promise<DocData> {
  const [d, order] = await Promise.all([get<Rec & { lines: Rec[] }>(`${P}/${seg(itemId)}/goods-receipt-document/${seg(receiptRef)}`), get<{ lines: Rec[] }>(`${P}/${seg(itemId)}`)]);
  const line = new Map(order.lines.map((l) => [text(l, 'lineNo'), l]));
  return {
    number: receiptRef,
    facts: [['Order|Commande', text(d, 'purchaseRef')], ['Received on|Reçu le', showDate(text(d, 'receivedAt'), lang)]],
    lines: d.lines.map((l) => { const o = line.get(text(l, 'lineNo')); return [text(o, 'description'), text(o, 'quantity'), text(l, 'quantityReceived'), join(text(l, 'lot'), showDate(text(l, 'expiryDate'), lang))]; }),
  };
}
