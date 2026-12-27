/** Batches, places, returns, waste and counts. Every change of quantity is proposed here and counts only when it is approved: by a second person, unless the hospital lets one person do both. */
import { heldBy } from '../../../medicuria/permissions';
import { getSession } from '../../../shell/session';
import type { Ctx, DocData, FormWire, Option, ScreenMap, Tone, WireField, WireRow } from '../types';
import { hospitalToday, isoDate, join, showDate, showDateTime, stepKey } from '../util';
import { nameOf, people, refusalCode } from '../money/kit';
import { pharmacyWord, stockGroups, unitWord } from '../../../pharmacy/words';
import { codeWords, done, lotKey, lotOf, isMedicine, medicines, namer, n, oneMedicine, onePersonForStock, ownChanges, placeName, placeOptions, qty, quantity, quarantineOptions, rawOf, read, reasonOptions, refuse, readOne, rowsOf, s, say, seg, send, type Medicine, type Rec } from './kit';

/** The pharmacy gives a batch until the day before its expiry (batches.expiry_date > today). */
const expiredOn = (day: string) => !!day && day <= hospitalToday();
const PROPOSED = 'Asked. The stock changes when it is approved.|Demandé. Le stock change après approbation.';
const SOON_DAYS = 90;
const soon = () => new Date(Date.parse(`${hospitalToday()}T00:00:00Z`) + SOON_DAYS * 86_400_000).toISOString().slice(0, 10);

/** The state of a batch: set aside and expired come before low and expiring, because they must not be given. */
function state(b: Rec, low: Set<string>): { label: string; tone: Tone; tags: string[] } {
  const day = s(b.expiryDate).slice(0, 10), has = n(b.onHand) > 0, tags = [...(has && b.status === 'ACTIVE' && !expiredOn(day) ? ['In stock'] : []), ...(low.has(s(b.productCode)) ? ['Low'] : [])];
  if (b.status === 'RECALLED') return { label: 'Recalled|Rappelé', tone: 'bad', tags: [...tags, 'Quarantined'] };
  if (b.status === 'QUARANTINED') return { label: 'Set aside|Isolé', tone: 'bad', tags: [...tags, 'Quarantined'] };
  if (expiredOn(day)) return { label: 'Expired|Périmé', tone: 'bad', tags: [...tags, 'Expired'] };
  if (day && day <= soon()) return { label: 'Expires soon|Bientôt périmé', tone: 'warn', tags: [...tags, 'Expiring'] };
  if (!has) return { label: 'Empty|Vide', tone: 'plain', tags };
  return low.has(s(b.productCode)) ? { label: 'Low|Bas', tone: 'warn', tags } : { label: 'In stock|En stock', tone: 'ok', tags };
}
async function batches(ctx: Ctx, keep: (b: Rec) => boolean = () => true): Promise<WireRow[]> {
  const [all, low, med] = await Promise.all([read('stock'), read('low-stock').catch(() => []), namer(ctx)]), few = new Set(low.map((l) => s(l.productCode)));
  return all.filter(keep).map((b): WireRow => {
    const st = state(b, few), unit = unitWord(b.unit, ctx.lang);
    return {
      id: lotKey(b), title: med(b.productCode), sub: join(`${say(ctx, 'Batch', 'Lot')} ${s(b.batchNo)}`, showDate(s(b.expiryDate), ctx.lang), `${qty(b.onHand, ctx) || '0'} ${unit}`, b.useFirst === true && say(ctx, 'use first', 'à utiliser en premier')), status: { label: st.label, tone: st.tone },
      facts: [['Place|Endroit', b.locationCode ? placeName(b.locationCode, ctx) : ''], ['In stock|En stock', `${qty(b.onHand, ctx) || '0'} ${unit}`], ['Reserved|Réservé', n(b.reserved) ? qty(b.reserved, ctx) : ''], ['Free|Disponible', qty(b.available, ctx)], ['Minimum|Minimum', qty(b.reorderLevel, ctx)], ['Use first|À utiliser en premier', b.useFirst === true ? s(b.useFirstReason) || 'Yes|Oui' : '']],
      tags: st.tags, raw: { ...b, medicine: med(b.productCode) },
    };
  }).sort((a, b) => s(rawOf(a).expiryDate).localeCompare(s(rawOf(b).expiryDate)));
}
/** May still be given: only such a batch travels to a ward or a cupboard. */
const usable = (b: Rec) => b.status === 'ACTIVE' && !expiredOn(s(b.expiryDate).slice(0, 10));
/** Stock under the drawn categories. A group nobody entered, or that cannot be read, leaves the list whole, without empty tabs. */
async function byCategory(ctx: Ctx): Promise<WireRow[]> {
  const [list, ref] = await Promise.all([batches(ctx, (b) => n(b.onHand) > 0), readOne('medicine-reference/active').catch((): Rec => ({}))]);
  const book = await medicines().catch(() => null), idOf = (code: unknown) => book?.by.get(s(code).toUpperCase())?.id ?? s(code).toUpperCase();
  const group = new Map(((ref.references ?? []) as Rec[]).map((r) => [idOf(r.productCode), stockGroups(r.medicineClass)]));
  return list.map((r) => ({ ...r, tags: group.get(idOf(rawOf(r).productCode)) ?? [] }));
}
const inPlace = (b: Rec) => !!s(b.locationCode) && n(b.onHand) > 0;
const lots = (keep: (b: Rec) => boolean = inPlace) => async (ctx: Ctx): Promise<Option[]> => (await batches(ctx, keep)).map((b) => ({ value: b.id, label: join(b.title, b.sub, placeName(rawOf(b).locationCode, ctx)) }));
/** One line per batch, whatever its places. */
/** A recalled batch stays recalled: the service takes no further step on it. */
const wholeBatches = async (ctx: Ctx): Promise<Option[]> => { const seen = new Map<string, Option>(); for (const b of await batches(ctx, (x) => x.status !== 'RECALLED')) { const id = s(rawOf(b).batchId); if (!seen.has(id)) seen.set(id, { value: id, label: join(b.title, b.sub?.split(' · ').slice(0, 2).join(' · '), b.status?.label.split('|')[ctx.lang === 'fr' ? 1 : 0]) }); } return [...seen.values()]; };
const LOT: WireField = { l: 'Batch|Lot', ty: 'select', req: true, options: lots() };
const QTY: WireField = { l: 'Quantity|Quantité', ty: 'number', req: true };
const TO: WireField = { l: 'To|Vers', ty: 'select', req: true, options: placeOptions };
const WHY: WireField = { l: 'Reason|Motif', ty: 'textarea', req: true };
const movement = async (ctx: Ctx, type: string, lot: string, q: string, sourceRef: string, reasonCode: string, key: string, extra: Rec = {}) => { await send(ctx, 'movements', { movementType: type, ...lotOf(lot), quantity: quantity(ctx, q), sourceRef: sourceRef.trim().slice(0, 120), reasonCode, ...extra }, key); return done(PROPOSED); };
const transfer = async (ctx: Ctx, lot: string, to: string, q: string, reason: string, key: string) => {
  const { batchId, locationCode } = lotOf(lot);
  await send(ctx, 'transfers', { batchId, sourceLocationCode: locationCode, destinationLocationCode: to, quantity: quantity(ctx, q), reason: reason.trim() }, key);
  return done(PROPOSED);
};

/** Counts started here whose figures were not taken yet: the next try finishes the same count. */
const counting = new Map<string, string>();
/**
 * Counts one batch where it stands. The hospital counts a medicine in a place as a whole, so this is offered only where that is this one batch:
 * otherwise the count would stay open with lines nobody filled in.
 */
async function count(ctx: Ctx, lot: string, typed: string, key: string) {
  const q = quantity(ctx, typed, true), { batchId, locationCode } = lotOf(lot), all = await read('stock'), b = all.find((x) => lotKey(x) === lot);
  if (!b) return refuse(ctx, 'This batch is no longer in this place. Refresh the list.', 'Ce lot n’est plus à cet endroit. Actualisez la liste.');
  if (all.filter((x) => s(x.productCode) === s(b.productCode) && s(x.locationCode) === locationCode).length > 1) return refuse(ctx, 'Several batches of this medicine are in this place. They are counted together, on the pharmacy computer.', 'Plusieurs lots de ce médicament sont à cet endroit. Ils se comptent ensemble, sur l’ordinateur de la pharmacie.');
  const mine = `${ctx.userId ?? ''}/${lot}`, id = counting.get(mine) ?? s((await send(ctx, 'counts', { productCode: s(b.productCode), locationCode }, stepKey(key, 1))).countId);
  counting.set(mine, id);
  const r = await send(ctx, `counts/${seg(id)}/submit`, { lines: [{ batchId, locationCode, countedQuantity: q }] }, key).catch((e: unknown) => {
    // This count can no longer be finished here: the next try starts a new one.
    if (['invalid_transition', 'counter_must_be_starter', 'count_lines_incomplete', 'not_found'].includes(refusalCode(e))) counting.delete(mine);
    throw e;
  });
  counting.delete(mine);
  if (r.status === 'NEEDS_REASONS') return done('Count sent. It differs from the stock list: write the reason under “Medicine stock”, “Explain a count”. Then it is approved.|Comptage envoyé. Il diffère de la liste du stock : écrivez le motif sous « Expliquer comptage ». Le comptage est ensuite approuvé.');
  return done('Count sent. A difference is applied when it is approved.|Comptage envoyé. Un écart est appliqué après approbation.');
}

/** 'own': the counts the reader started. 'decide': those the reader may decide, their own only where one person is enough. */
const openCounts = (state: string, which: 'own' | 'decide') => async (ctx: Ctx): Promise<Option[]> => {
  const [all, med, may] = await Promise.all([read('counts'), namer(ctx), which === 'decide' ? ownChanges() : null]);
  const shown = (c: Rec) => (s(c.startedBy) === ctx.userId ? !may || may(c.productCode) : which === 'decide');
  return all.filter((c) => c.status === state && shown(c)).map((c) => ({ value: s(c.countId), label: join(c.productCode ? med(c.productCode) : s(c.scopeLabel), showDateTime(s(c.startedAt), ctx.lang), n(c.differenceCount) ? say(ctx, 'with a difference', 'avec un écart') : say(ctx, 'no difference', 'sans écart')) }));
};
/** The hospital's own reasons for a count; when it has set none, the usual ones. */
const COUNT_WHY = ['MISCOUNT|Miscount|Erreur de comptage', 'DAMAGED|Damaged|Abîmé', 'EXPIRED|Expired|Périmé', 'NOT_RECORDED|Movement not recorded|Mouvement non enregistré', 'MISSING|Missing|Manquant'];
const countReasons = async (ctx: Ctx): Promise<Option[]> => {
  const cfg = (await read('config/COUNT_REASONS')).find((c) => c.status === 'ACTIVE'), codes = (cfg?.body as Rec | undefined)?.codes as string[] | undefined;
  return codes ? codes.map((c) => ({ value: c, label: pharmacyWord(c, ctx.lang) })) : COUNT_WHY.map((w) => { const [value, en, fr] = w.split('|'); return { value, label: say(ctx, en, fr) }; });
};
const DECISION: WireField[] = [{ l: 'Decision|Décision', ty: 'select', req: true, o: ['Approve|Accorder', 'Refuse|Refuser'] }, { ...WHY, when: (v) => v[1] === 'Refuse' }];
const decision = (v: Record<string, string>): Rec => ({ approve: v[1] === 'Approve', note: v[1] === 'Refuse' ? v[2].trim() : undefined });
const decided = (v: Record<string, string>) => done(v[1] === 'Approve' ? 'Approved. The stock is up to date.|Accordé. Le stock est à jour.' : 'Refused.|Refusé.');

/** Batches registered by this phone for a delivery: when the receipt that follows is refused, the next try uses the same batch. */
const made = new Map<string, string>();
const registerBatch = async (ctx: Ctx, m: Medicine, batchNo: string, day: string, unit: string, key: string): Promise<string> => s((await send(ctx, 'batches', { productCode: m.id.toUpperCase(), batchNo, expiryDate: day, unit }, key)).batchId);
/** The batch a delivery goes into: the one on the list when it is the same box, else a new one. A batch number is never registered twice. */
async function batchFor(ctx: Ctx, medicine: string, batchNo: string, expiry: string, unit: string, key: string): Promise<string> {
  const m = await oneMedicine(ctx, medicine), no = batchNo.trim(), day = isoDate(expiry)!, mark = [m.id, no, day, unit].join('/');
  const there = (await read('stock')).find((b) => s(b.batchNo) === no && [b.productCode, ...((b.medicineCodes ?? []) as unknown[])].some((c) => isMedicine(c, m)));
  if (there) {
    const day0 = s(there.expiryDate).slice(0, 10), unit0 = s(there.unit);
    if (day0 !== day || unit0.toLowerCase() !== unit.toLowerCase()) return refuse(ctx, `This batch is already on the list, in ${unitWord(unit0, 'en')}, with the expiry ${showDate(day0, 'en')}. Check the box.`, `Ce lot est déjà sur la liste, en ${unitWord(unit0, 'fr')}, avec la péremption ${showDate(day0, 'fr')}. Vérifiez la boîte.`);
    return s(there.batchId);
  }
  const known = made.get(mark);
  if (known) return known;
  const id = await registerBatch(ctx, m, no, day, unit, key);
  made.set(mark, id);
  return id;
}
const MEDICINE: WireField = { l: 'Medicine|Médicament', ty: 'text', req: true, hint: 'Name and form, as on the medicine list|Nom et forme, comme sur la liste des médicaments' };
const BATCH_NO: WireField = { l: 'Batch|Lot', ty: 'text', req: true }, EXPIRY: WireField = { l: 'Expiry|Péremption', ty: 'date', req: true };
const UNIT: WireField = { l: 'Unit|Unité', ty: 'select', req: true, o: ['Tablet|Comprimé', 'Capsule|Gélule', 'Vial|Flacon', 'Ampoule|Ampoule', 'Inhaler|Inhalateur', 'Sachet|Sachet'] };
const notPast: FormWire['check'] = (v) => { const d = isoDate(v[2] ?? ''); return d && expiredOn(d) ? ['This batch has expired. Check the box.|Ce lot est périmé. Vérifiez la boîte.'] : []; };

const expiryDoc = async (ctx: Ctx): Promise<DocData> => ({
  head: ['Medicine|Médicament', 'Batch|Lot', 'Expiry|Péremption', 'In stock|En stock'],
  lines: (await batches(ctx, (b) => n(b.onHand) > 0 && s(b.expiryDate).slice(0, 10) <= soon())).map((b) => { const r = rawOf(b); return [b.title, s(r.batchNo), showDate(s(r.expiryDate), ctx.lang), qty(r.onHand, ctx)]; }),
});
const restockDoc = async (ctx: Ctx): Promise<DocData> => { const [low, med] = await Promise.all([read('low-stock'), namer(ctx)]); return { lines: low.map((l) => [med(l.productCode), qty(l.available, ctx), qty(l.reorderLevel, ctx), String(Math.max(0, n(l.reorderLevel) - n(l.available)))]) }; };

// ---------------------------------------------------------------- returns and waste

const DECIDED: Record<string, { label: string; tone: Tone }> = { PROPOSED: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, APPROVED: { label: 'Approved|Accordé', tone: 'ok' }, REJECTED: { label: 'Refused|Refusé', tone: 'bad' } };
const MOVE: Record<string, string> = { RECEIPT: 'Delivery|Réception', RETURN: 'Return from a patient|Retour d’un patient', ADJUST_IN: 'Added|Ajout', ADJUST_OUT: 'Taken out|Sortie' };
/** Batches that must leave the shelves, then the movements asked for. */
async function returns(ctx: Ctx): Promise<WireRow[]> {
  const [may, bad, moves, med] = await Promise.all([ownChanges(), batches(ctx, (b) => inPlace(b) && (b.status !== 'ACTIVE' || s(b.expiryDate).slice(0, 10) <= soon())), read('movements'), namer(ctx)]);
  return [...bad, ...moves.slice(0, 200).map((x): WireRow => ({
    id: s(x.movementId), title: med(x.productCode), sub: join((MOVE[s(x.movementType)] ?? codeWords(x.movementType)).split('|')[ctx.lang === 'fr' ? 1 : 0], qty(x.quantity, ctx), `${say(ctx, 'batch', 'lot')} ${s(x.batchNo)}`), status: DECIDED[s(x.status)] ?? { label: codeWords(x.status) },
    facts: [['Reason|Motif', pharmacyWord(x.reasonCode, ctx.lang)], ['Note|Note', s(x.sourceRef)], ['Place|Endroit', placeName(x.locationCode, ctx)], ['After a return|Après un retour', x.returnOutcome === 'DESTROY' ? 'To destroy|À détruire' : x.returnOutcome === 'BACK_TO_STOCK' ? 'Back to stock|Retour au stock' : ''], ['Asked|Demandé le', showDateTime(s(x.proposedAt), ctx.lang)]], raw: { ...x, move: true, mayDecide: s(x.proposedBy).toLowerCase() !== (ctx.userId ?? '').toLowerCase() || may(x.productCode) },
  }))];
}
const isLot = (r: WireRow) => rawOf(r).move !== true;
/** Who decides, as the hospital set it; when that cannot be read, what holds everywhere. */
const whoDecides = async (): Promise<string> => {
  const one = await onePersonForStock();
  if (one === true) return 'In this hospital the person who asked may also decide, except for a controlled medicine.|Dans cet hôpital, la personne qui a demandé peut aussi décider, sauf pour un médicament contrôlé.';
  return one === false ? 'The person who asked cannot decide.|La personne qui a demandé ne peut pas décider.' : 'The person who asked cannot decide, unless your hospital lets one person do both.|La personne qui a demandé ne peut pas décider, sauf si votre hôpital permet à une seule personne de faire les deux.';
};
const decideMove = (approve: boolean): FormWire & { when: (r: WireRow) => boolean } => ({
  when: (r) => rawOf(r).move === true && rawOf(r).status === 'PROPOSED' && rawOf(r).mayDecide === true, fields: approve ? [] : [WHY], noteRead: whoDecides,
  submit: async ({ values, row, key, ctx }) => { await send(ctx, `movements/${seg(row!.id)}/decision`, { approve, note: values[0]?.trim() }, key); return done(approve ? 'Approved. The stock is up to date.|Accordé. Le stock est à jour.' : 'Refused.|Refusé.'); },
});
/** Medicines handed over, for a return: the service checks the batch and that no more comes back than was given. */
async function given(ctx: Ctx): Promise<{ option: Option; d: Rec }[]> {
  const [all, med] = await Promise.all([read('dispenses'), namer(ctx)]), list = all.filter((d) => ['HANDED_OVER', 'RECONCILED'].includes(s(d.status))).slice(0, 200), who = await people(list.map((d) => d.patientRef));
  return list.map((d) => ({ d, option: { value: s(d.dispenseId), label: join(nameOf(who, d.patientRef, ctx), med(d.productCode), `${say(ctx, 'batch', 'lot')} ${s(d.batchNo)}`, qty(d.quantity, ctx)) } }));
}

/** Release is a pharmacist's step (`pharmacy.stock.approve`): it is not offered to someone the service refuses. */
const batchSteps = ({ lang }: Ctx): Option[] => [['Quarantine', 'Isoler'], ['Recall', 'Rappeler'], ...(heldBy(getSession()).includes('pharmacy.stock.approve') ? [['Release', 'Libérer']] : [])]
  .map(([value, fr]) => ({ value, label: lang === 'fr' ? fr : value }));

export const SCREENS: ScreenMap = {
  stock: { list: { load: byCategory, empty: 'No medicine in stock.|Aucun médicament en stock.' } },
  'w-stock-expiry': {
    list: { load: (ctx) => batches(ctx, inPlace), empty: 'No batch in stock.|Aucun lot en stock.' },
    rowActions: {
      'Use first': { when: (r) => rawOf(r).status === 'ACTIVE' && rawOf(r).useFirst !== true, submit: async ({ values, row, key, ctx }) => { await send(ctx, `batches/${seg(s(rawOf(row).batchId))}/use-first`, { useFirst: true, reason: values[0].trim().slice(0, 200) }, key); return done('Marked to be used first.|Marqué à utiliser en premier.'); } },
      'Transfer to another point': { fields: [{ ...TO, options: (ctx, row) => (row && !usable(rawOf(row)) ? quarantineOptions(ctx) : placeOptions(ctx)) }, QTY, WHY], submit: ({ values: v, row, key, ctx }) => transfer(ctx, row!.id, v[0], v[1], v[2], key) },
      'Count this batch': { submit: ({ values, row, key, ctx }) => count(ctx, row!.id, values[0], key) },
    },
  },
  'w-returns-waste': {
    list: { load: returns, empty: 'Nothing to return or destroy.|Rien à retourner ni à détruire.' },
    actions: {
      'Record a return': {
        fields: [{ l: 'Medicine given to the patient|Médicament remis au patient', ty: 'select', req: true, options: async (ctx) => (await given(ctx)).map((g) => g.option) }, QTY, { l: 'Condition|État', ty: 'select', req: true, o: ['Sealed, back to stock|Scellé, retour au stock', 'Opened, destroy|Ouvert, à détruire'] }, { l: 'Place|Endroit', ty: 'select', req: true, options: placeOptions }, { l: 'Reason|Motif', ty: 'select', req: true, options: reasonOptions('RETURN') }],
        submit: async ({ values: v, key, ctx }) => {
          const g = await readOne(`dispenses/${seg(v[0])}`), stock = await read('stock'), b = stock.find((x) => s(x.batchId) === s(g.batchId)) ?? stock.find((x) => s(x.batchNo) === s(g.batchNo) && s(x.productCode) === s(g.productCode));
          if (!b) return refuse(ctx, 'The batch of this medicine is not in the stock list. Do this on the pharmacy computer.', 'Le lot de ce médicament n’est pas dans la liste du stock. Faites-le sur l’ordinateur de la pharmacie.');
          return movement(ctx, 'RETURN', `${s(b.batchId)}/${v[3]}`, v[1], say(ctx, 'Return from the patient', 'Retour du patient'), v[4], key, { dispenseId: v[0], returnOutcome: v[2].startsWith('Sealed') ? 'BACK_TO_STOCK' : 'DESTROY' });
        },
      },
    },
    rowActions: {
      'Return to supplier': {
        when: (r) => isLot(r) && rawOf(r).status !== 'RECALLED', fields: [{ l: 'Supplier|Fournisseur', ty: 'text', req: true }, QTY, { l: 'Kind of reason|Type de motif', ty: 'select', req: true, options: reasonOptions('ADJUST_OUT') }, WHY],
        submit: async ({ values: v, row, key, ctx }) => { const { batchId, locationCode } = lotOf(row!.id); await send(ctx, `batches/${seg(batchId)}/return-to-supplier`, { quantity: quantity(ctx, v[1]), locationCode, supplierRef: v[0].trim().slice(0, 120), reasonCode: v[2], reason: v[3].trim() }, key); return done(PROPOSED); },
      },
      'Record destruction': {
        when: isLot, fields: [QTY, { l: 'Kind of reason|Type de motif', ty: 'select', req: true, options: reasonOptions('ADJUST_OUT') }, { l: 'Note|Note', ty: 'textarea', req: true }],
        // A witness approves the line, unless the hospital lets one person do both; not read: the second person, as shipped.
        noteRead: async () => ((await onePersonForStock()) === true ? 'It leaves the stock when this line is approved. In this hospital you may approve it yourself, except for a controlled medicine.|La sortie du stock se fait quand cette ligne est approuvée. Dans cet hôpital, vous pouvez l’approuver vous-même, sauf pour un médicament contrôlé.' : 'The witness confirms from their own sign-in: they approve this line, and only then does it leave the stock.|Le témoin confirme avec sa propre connexion : il approuve cette ligne, et alors seulement elle sort du stock.'),
        submit: ({ values: v, row, key, ctx }) => movement(ctx, 'ADJUST_OUT', row!.id, v[0], `${say(ctx, 'Destruction', 'Destruction')}: ${v[2].trim()}`, v[1], key),
      },
      'Approve|Accorder': decideMove(true), 'Refuse|Refuser': decideMove(false),
    },
  },
  'w-inventory': {
    list: { load: (ctx) => batches(ctx), empty: 'No batch yet.|Aucun lot pour l’instant.' },
    actions: {
      'Receive delivery': {
        fields: [MEDICINE, BATCH_NO, EXPIRY, UNIT, QTY, { l: 'Supplier|Fournisseur', ty: 'text', req: true }, { l: 'Place|Endroit', ty: 'select', req: true, options: placeOptions }, { l: 'Reason|Motif', ty: 'select', req: true, options: reasonOptions('RECEIPT') }], check: notPast,
        submit: async ({ values: v, key, ctx }) => { quantity(ctx, v[4]); const id = await batchFor(ctx, v[0], v[1], v[2], v[3], stepKey(key, 1)); return movement(ctx, 'RECEIPT', `${id}/${v[6]}`, v[4], v[5], v[7], key); },
      },
      'Register a batch': { fields: [MEDICINE, BATCH_NO, EXPIRY, UNIT], check: notPast, note: 'The supplier and the price are kept by the stock office.|Le fournisseur et le prix sont tenus par le service des stocks.', submit: async ({ values: v, key, ctx }) => { await registerBatch(ctx, await oneMedicine(ctx, v[0]), v[1].trim(), isoDate(v[2])!, v[3], key); return done('Batch registered.|Lot enregistré.'); } },
      'Adjust stock': {
        fields: [{ ...LOT, options: lots((b) => !!s(b.locationCode)) }, { l: 'Change|Écart', ty: 'select', req: true, o: ['Add|Ajouter', 'Take out|Retirer'] }, QTY, { l: 'Reason for adding|Motif de l’ajout', ty: 'select', req: true, options: reasonOptions('ADJUST_IN'), when: (v) => v[1] === 'Add' }, { l: 'Reason for taking out|Motif de la sortie', ty: 'select', req: true, options: reasonOptions('ADJUST_OUT'), when: (v) => v[1] === 'Take out' }, { l: 'Why|Pourquoi', ty: 'textarea', req: true }],
        submit: ({ values: v, key, ctx }) => (v[1] === 'Add' ? movement(ctx, 'ADJUST_IN', v[0], v[2], v[5], v[3], key) : movement(ctx, 'ADJUST_OUT', v[0], v[2], v[5], v[4], key)),
      },
      'Move between stores': { fields: [LOT, QTY, TO, WHY], submit: ({ values: v, key, ctx }) => transfer(ctx, v[0], v[2], v[1], v[3], key) },
      'Stock count': { fields: [{ ...LOT, options: lots((b) => !!s(b.locationCode)) }, { l: 'Counted|Compté', ty: 'number', req: true }], submit: ({ values: v, key, ctx }) => count(ctx, v[0], v[1], key) },
      'Explain a count|Expliquer comptage': {
        fields: [{ l: 'Count|Comptage', ty: 'select', req: true, options: openCounts('NEEDS_REASONS', 'own') }, { l: 'Kind of reason|Type de motif', ty: 'select', req: true, options: countReasons }, { l: 'What happened|Ce qui s’est passé', ty: 'textarea', req: true }],
        check: (v) => ((v[2] ?? '').trim().length < 5 ? ['Write at least 5 letters.|Écrivez au moins 5 lettres.'] : []),
        submit: async ({ values: v, key, ctx }) => {
          const c = await readOne(`counts/${seg(v[0])}`), lines = rowsOf(c.lines).filter((l) => n(l.variance) !== 0);
          await send(ctx, `counts/${seg(v[0])}/reasons`, { lines: lines.map((l) => ({ batchId: s(l.batchId), locationCode: s(l.locationCode), reasonCode: v[1], reasonNote: v[2].trim() })) }, key);
          return done('The reason is recorded. The count now waits for approval.|Le motif est enregistré. Le comptage attend une approbation.');
        },
      },
      'Approve a count|Approuver comptage': { fields: [{ l: 'Count|Comptage', ty: 'select', req: true, options: openCounts('WAITING_APPROVAL', 'decide') }, ...DECISION], submit: async ({ values: v, key, ctx }) => { await send(ctx, `counts/${seg(v[0])}/decision`, decision(v), key); return decided(v); } },
      'Approve a transfer|Approuver transfert': {
        fields: [{ l: 'Transfer|Transfert', ty: 'select', req: true, options: async (ctx) => {
          const [all, med, may] = await Promise.all([read('transfers'), namer(ctx), ownChanges()]);
          return all.filter((t) => t.status === 'PROPOSED' && (s(t.proposedBy) !== ctx.userId || may(t.productCode))).map((t) => ({ value: s(t.transferId), label: join(med(t.productCode), s(t.batchNo), qty(t.quantity, ctx), `${placeName(t.sourceLocationCode, ctx)} → ${placeName(t.destinationLocationCode, ctx)}`) }));
        } }, ...DECISION], submit: async ({ values: v, key, ctx }) => { await send(ctx, `transfers/${seg(v[0])}/decision`, decision(v), key); return decided(v); },
      },
      'Quarantine or recall': {
        fields: [{ l: 'Batch|Lot', ty: 'select', req: true, options: wholeBatches }, { l: 'Action|Action', ty: 'select', req: true, options: async (ctx) => batchSteps(ctx) }, { l: 'Why|Motif', ty: 'textarea', req: true }],
        note: 'A batch set aside or recalled is no longer given. The pharmacy releases a batch set aside; a recall is final.|Un lot isolé ou rappelé n’est plus remis. La pharmacie libère un lot isolé ; un rappel est définitif.',
        submit: async ({ values: v, key, ctx }) => { await send(ctx, `batches/${seg(v[0])}/${v[1] === 'Quarantine' ? 'quarantine' : v[1] === 'Recall' ? 'recall' : 'quarantine-release'}`, { reason: v[2].trim().slice(0, 200) }, key); return done(v[1] === 'Release' ? 'Batch released.|Lot libéré.' : 'Batch set aside.|Lot isolé.'); },
      },
      'Print restock list': { kind: 'doc', load: restockDoc }, 'Print expiry list': { kind: 'doc', load: expiryDoc },
    },
  },
};
export const stockRows = async () => (await read('stock')).filter(inPlace);
export const isExpired = (b: Rec) => expiredOn(s(b.expiryDate).slice(0, 10));
