/** Shared by the pharmacy pages: medicine names, quantities, stock rows and refusals in plain words. */
import { mx, seg } from '../../../medicuria/gateway';
import type { Ctx, Option, Outcome, WireRow } from '../types';
import { join, num } from '../util';
import { formWord, pharmacyWord, unitWord } from '../../../pharmacy/words';
import { codeWords, explain, n, rawOf, refuse, rowsOf, s, say, type Rec } from '../money/kit';

export { codeWords, n, rawOf, refuse, rowsOf, s, say, seg, type Rec };
export const read = async (path: string) => rowsOf(await mx.get('pharmacy', `pharmacy/${path}`));
export const readOne = (path: string) => mx.get<Rec>('pharmacy', `pharmacy/${path}`);
export const done = (message: string): Outcome => ({ kind: 'sent', message });

/** Refusals of the pharmacy a person can act on; every other one keeps the app's general words. */
const WORDS: Record<string, string> = {
  return_details_required: 'Choose what was given and to whom, and the state of the medicine.|Choisissez ce qui a été remis, à qui, et l’état du médicament.', return_not_for_stock: 'This medicine cannot go back to stock.|Ce médicament ne peut pas retourner en stock.',
  count_scope_too_large: 'There is too much here for one count. Count a smaller place.|Il y a trop d’articles pour un seul comptage. Comptez un lieu plus petit.',
  order_not_active: 'The doctor has stopped this prescription.|Le médecin a arrêté cette ordonnance.', stop_requested: 'The doctor asked to stop this medicine.|Le médecin a demandé l’arrêt de ce médicament.',
  order_on_hold: 'This prescription is on hold.|Cette ordonnance est en attente.', order_already_on_hold: 'This prescription is already on hold.|Cette ordonnance est déjà en attente.',
  reason_not_configured: 'This reason is not on the hospital’s list.|Ce motif n’est pas sur la liste de l’hôpital.', movement_reasons_not_configured: 'The hospital has not set its reasons for this stock movement yet.|L’hôpital n’a pas encore défini ses motifs pour ce mouvement.',
  controlled_needs_two_people: 'A controlled medicine always needs a second person.|Un médicament contrôlé exige toujours une seconde personne.',
  approver_must_be_independent: 'Another person must decide: you asked for it.|Une autre personne doit décider : vous l’avez demandé.', insufficient_unreserved_stock: 'There is not enough free stock in this place.|Il n’y a pas assez de stock libre à cet endroit.',
  duplicate_record: 'This is already recorded.|C’est déjà enregistré.', return_more_than_given: 'This is more than what was given.|C’est plus que ce qui a été remis.', batch_expired: 'This batch has expired.|Ce lot est périmé.',
  batch_recalled: 'This batch is recalled.|Ce lot est rappelé.', batch_quarantined: 'This batch is set aside.|Ce lot est isolé.', transfer_same_location: 'Choose another place.|Choisissez un autre endroit.',
  counselling_explained_back_required: 'The patient must first explain it back.|Le patient doit d’abord le réexpliquer.', substitution_same_product: 'This is the same medicine.|C’est le même médicament.', no_stock_to_count: 'There is nothing to count here.|Il n’y a rien à compter ici.',
  medicine_code_ambiguous: 'Several medicines share this code. Do this on the pharmacy computer.|Plusieurs médicaments partagent ce code. Faites-le sur l’ordinateur de la pharmacie.', pharmacist_required: 'A pharmacist must do this.|Un pharmacien doit le faire.',
  invalid_transition: 'This was already done or decided. Refresh the list.|C’est déjà fait ou décidé. Actualisez la liste.', invalid_quantity: 'Check the quantity.|Vérifiez la quantité.', invalid_text: 'A text is too short or too long: write at least 3 letters and keep it short.|Un texte est trop court ou trop long : écrivez au moins 3 lettres, en restant bref.',
  counter_must_be_starter: 'Another person started this count and must finish it.|Une autre personne a commencé ce comptage et doit le terminer.', count_lines_incomplete: 'Other batches were counted in this place in the meantime. Finish this count on the pharmacy computer.|D’autres lots sont entrés dans ce comptage entre-temps. Terminez-le sur l’ordinateur de la pharmacie.',
  integrity_violation: 'The hospital’s system could not save this. Nothing has changed. Do it on the pharmacy computer.|Le système de l’hôpital n’a pas pu enregistrer ceci. Rien n’a changé. Faites-le sur l’ordinateur de la pharmacie.',
  not_handed_over: 'This medicine was not handed over yet.|Ce médicament n’a pas encore été remis.', return_batch_mismatch: 'This is not the batch that was given.|Ce n’est pas le lot qui a été remis.', unit_mismatch: 'The unit does not match this medicine.|L’unité ne correspond pas à ce médicament.',
};
/** One pharmacy command. Empty optional values are left out. */
export async function send(ctx: Ctx, path: string, body: Rec, key: string): Promise<Rec> {
  const full = Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  try { return await mx.command<Rec>('pharmacy', 'POST', `pharmacy/${path}`, full, key); } catch (e) { return explain(e, ctx.lang, WORDS); }
}

// ---------------------------------------------------------------- medicines

export type Medicine = { id: string; code: string; en: string; fr: string; form: string; route: string; use: string; approved: boolean };
type Book = { all: Medicine[]; by: Map<string, Medicine> };
let book: { at: number; read: Promise<Book> } | null = null;
export const forgetMedicines = () => { book = null; };
const PAGES = 12;
/** The hospital's medicine list, read whole (100 a page, at most 12 pages) and kept for ten minutes. A failed read is tried again next time. */
export function medicines(): Promise<Book> {
  if (book && Date.now() - book.at < 600_000) return book.read;
  const read = (async () => {
    const page = (p: number) => mx.get<Rec>('content', 'content/formulary', { size: 100, page: p });
    const first = await page(0), more = Math.min(PAGES, Math.ceil(n(first.total) / 100)) - 1;
    const rest = await Promise.all(Array.from({ length: Math.max(0, more) }, (_, i) => page(i + 1)));
    const all = [first, ...rest].flatMap(rowsOf).map((e): Medicine => ({ id: s(e.id), code: s(e.productCode), en: s(e.productDisplayEn) || s(e.productDisplayFr) || s(e.productCode), fr: s(e.productDisplayFr) || s(e.productDisplayEn) || s(e.productCode), form: s(e.formulation), route: s(e.route), use: s(e.permittedUse), approved: s(e.status) === 'APPROVED' }));
    const by = new Map<string, Medicine>();
    for (const m of all) { by.set(m.id.toUpperCase(), m); if (m.approved && m.code) by.set(m.code.toUpperCase(), m); }
    return { all: all.filter((m) => m.approved), by };
  })();
  book = { at: Date.now(), read };
  read.catch(() => { book = null; });
  return read;
}
/** Whether one person may ask for a stock change and decide it (setting m13.secondPerson.stock); null when it could not be read. */
export async function onePersonForStock(): Promise<boolean | null> {
  const rule = (await readOne('second-person').catch((): Rec => ({}))).stock as Rec | undefined;
  return rule?.required === false ? true : rule?.required === true ? false : null;
}
/**
 * Of which medicines the reader may decide their own stock change: none while a second person is needed or the rules cannot be read, and never one that is or was
 * controlled here. The service decides, and also refuses the medicines of the fixed controlled list.
 */
export async function ownChanges(): Promise<(code: unknown) => boolean> {
  if ((await onePersonForStock()) !== true) return () => false;
  try {
    const [rules, book] = await Promise.all([read('config/PRODUCT_CONTROL'), medicines()]), idOf = (code: unknown) => (book.by.get(s(code).toUpperCase())?.id ?? s(code)).toUpperCase();
    const controlled = new Set(rules.filter((r) => (r.body as Rec | undefined)?.controlled === true).map((r) => idOf(r.configKey)));
    return (code) => !controlled.has(idOf(code));
  } catch { return () => false; }
}
export const nameOfMedicine = (m: Medicine, ctx: Ctx) => join(ctx.lang === 'fr' ? m.fr : m.en, formWord(m.form, ctx.lang));
/** The service keeps four decimals (94.0000): people read 94, or 0.5 and 0,5. */
export const qty = (q: unknown, ctx: Ctx) => { const t = s(q).trim(); if (!/^-?\d+(\.\d+)?$/.test(t)) return t; const v = String(Number(t)); return ctx.lang === 'fr' ? v.replace('.', ',') : v; };
/** "21 gélule": a quantity with its unit in the reader's language. */
export const amount = (q: unknown, unit: unknown, ctx: Ctx) => [qty(q, ctx), unitWord(unit, ctx.lang)].filter(Boolean).join(' ');
export type Namer = (code: unknown) => string;
/** Batches and prescriptions carry the list's entry or its product code. An unknown code is shown short, never as another medicine. */
export async function namer(ctx: Ctx): Promise<Namer> {
  const b = await medicines().catch(() => null);
  return (code) => { const m = b?.by.get(s(code).toUpperCase()); return m ? nameOfMedicine(m, ctx) : /^[0-9a-f]{8}-/i.test(s(code)) ? `${say(ctx, 'Medicine', 'Médicament')} ${s(code).slice(0, 8).toUpperCase()}` : codeWords(code); };
}
const flat = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9%]+/g, ' ').trim();
/** The one medicine a typed name stands for. Two possible medicines are never guessed between. */
export async function oneMedicine(ctx: Ctx, typed: string): Promise<Medicine> {
  const words = flat(typed).split(' ').filter(Boolean), { all } = await medicines();
  const hits = all.filter((m) => { const t = ` ${flat(`${m.en} ${m.fr} ${m.form} ${formWord(m.form, 'en')} ${formWord(m.form, 'fr')} ${m.code}`)}`; return words.length > 0 && words.every((w) => t.includes(` ${w}`)); });
  const same = hits.filter((m) => [m.en, m.fr, m.code, nameOfMedicine(m, ctx)].some((x) => flat(x) === flat(typed))), pick = same.length === 1 ? same : hits;
  if (pick.length === 1) return pick[0];
  if (!pick.length) return refuse(ctx, `"${typed.trim()}" is not on the hospital’s medicine list.`, `« ${typed.trim()} » n’est pas sur la liste des médicaments de l’hôpital.`);
  const list = pick.slice(0, 5).map((m) => nameOfMedicine(m, ctx)).join('; ');
  return refuse(ctx, `Several medicines match: ${list}. Write the full name and form.`, `Plusieurs médicaments correspondent : ${list}. Écrivez le nom complet et la forme.`);
}
export const isMedicine = (code: unknown, m: Medicine) => [m.id, m.code].some((x) => !!x && x.toUpperCase() === s(code).toUpperCase());

/** What the hospital's own list says about two medicines. No line there is never said to be safe. */
export async function pairAdvice(ctx: Ctx, a: Medicine, b: Medicine): Promise<Outcome> {
  const r = await readOne('medicine-reference/active');
  const hits = ((r.interactions ?? []) as Rec[]).filter((p) => (isMedicine(p.productCode, a) && isMedicine(p.otherCode, b)) || (isMedicine(p.productCode, b) && isMedicine(p.otherCode, a)));
  const names = (lang: 'en' | 'fr') => `${lang === 'fr' ? a.fr : a.en} + ${lang === 'fr' ? b.fr : b.en}`;
  if (!hits.length) return done(`${names('en')}: the hospital’s list has no advice on these two. This does not mean they are safe together.|${names('fr')} : la liste de l’hôpital n’a pas de conseil sur ces deux médicaments. Cela ne veut pas dire qu’ils sont sûrs ensemble.`);
  const line = (lang: 'en' | 'fr') => hits.map((h) => join(SEVERITY(h.severity)[lang === 'fr' ? 1 : 0], s(h.action), s(h.advice)).replace(/\|/g, '/')).join(' / ');
  return done(`${names('en')}: ${line('en')}|${names('fr')} : ${line('fr')}`);
}
const LEVEL: Record<string, string> = { CONTRAINDICATED: 'Do not give together|Ne pas associer', MAJOR: 'Major|Majeure', SEVERE: 'Severe|Grave', MODERATE: 'Moderate|Modérée', MINOR: 'Minor|Mineure' };
export const SEVERITY = (v: unknown) => (LEVEL[s(v).toUpperCase()] ?? `${codeWords(v)}|${codeWords(v)}`).split('|');

// ---------------------------------------------------------------- stock

/** The pharmacy keeps quantities as decimal text above zero, four decimals at most. "1,000" could be one or one thousand: the person writes it again. */
export function quantity(ctx: Ctx, typed: string, zero = false): string {
  if (/^[1-9]\d{0,2}([.,]\d{3})+$/.test(typed.replace(/[\s\u00a0\u202f]/g, ''))) return refuse(ctx, 'Write the quantity without a comma or point between the thousands, for example 1000.', 'Écrivez la quantité sans virgule ni point entre les milliers, par exemple 1000.');
  const v = num(typed);
  return v === null || v < 0 || (!zero && v === 0) || !/^\d{1,14}(\.\d{1,4})?$/.test(String(v)) ? refuse(ctx, 'Check the quantity.', 'Vérifiez la quantité.') : String(v);
}
const PLACES: Record<string, string> = { MAIN_SHELVES: 'Main shelves|Rayons principaux', FRIDGE: 'Fridge|Réfrigérateur', QUARANTINE: 'Quarantine|Quarantaine' };
/** Where a medicine that may be given is kept. */
const SHELVES = ['MAIN_SHELVES', 'FRIDGE'];
export const placeName = (code: unknown, ctx: Ctx) => (PLACES[s(code)] ?? `${codeWords(code)}|${codeWords(code)}`).split('|')[ctx.lang === 'fr' ? 1 : 0];
export async function placeOptions(ctx: Ctx): Promise<Option[]> {
  const used = (await read('stock')).map((b) => s(b.locationCode)).filter(Boolean);
  return [...new Set([...SHELVES, ...used])].map((c) => ({ value: c, label: placeName(c, ctx) }));
}
/** The only places an expired, recalled or quarantined batch may go to: the hospital's setting, or the pharmacy's own default. */
export async function quarantineOptions(ctx: Ctx): Promise<Option[]> {
  const cfg = (await read('config/DISPENSING')).find((c) => c.status === 'ACTIVE' && c.configKey === 'QUARANTINE_PLACES'), codes = (cfg?.body as Rec | undefined)?.codes as string[] | undefined;
  return (codes?.length ? codes : ['QUARANTINE']).map((c) => ({ value: c, label: placeName(c, ctx) }));
}
/** The hospital's own reasons for one kind of movement. */
export const reasonOptions = (kind: 'RECEIPT' | 'RETURN' | 'ADJUST_IN' | 'ADJUST_OUT') => async (ctx: Ctx): Promise<Option[]> => {
  const cfg = (await read('config/MOVEMENT_REASONS')).find((c) => c.status === 'ACTIVE' && c.configKey === kind);
  return (((cfg?.body as Rec | undefined)?.codes ?? []) as string[]).map((c) => ({ value: c, label: pharmacyWord(c, ctx.lang) }));
};
export const lotKey = (b: Rec) => `${s(b.batchId)}/${s(b.locationCode)}`;
export const lotOf = (v: string) => ({ batchId: v.slice(0, v.indexOf('/')), locationCode: v.slice(v.indexOf('/') + 1) });
export const orderOf = (row: WireRow | null) => seg(s(rawOf(row).orderRef));
