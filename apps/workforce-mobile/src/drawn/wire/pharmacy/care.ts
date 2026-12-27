/** Prescriptions, dispensing steps, review, counselling and medicine advice. Preparing and handing over happen on the working dispensing screen. */
import type { Ctx, DocData, DocWire, FormWire, ScreenMap, Tone, WireRow } from '../types';
import { hospitalToday, join, showDate, showDateTime } from '../util';
import { payment } from '../lab/common';
import { nameOf, people } from '../money/kit';
import { permittedUse, routeWord } from '../../../pharmacy/words';
import { directionsOf, MEDICINE_LABEL, PATIENT_PROFILE } from './label';
import { amount, codeWords, done, medicines, nameOfMedicine, namer, n, oneMedicine, orderOf, pairAdvice, qty, rawOf, read, readOne, refuse, rowsOf, s, say, send, seg, SEVERITY, type Rec } from './kit';

// ---------------------------------------------------------------- prescriptions

/** Where a prescription stands, in the words of the pharmacy computer. */
function stage(r: Rec): { label: string; tone: Tone } {
  if (r.stopRequested === true) return { label: 'Stop requested|Arrêt demandé', tone: 'bad' };
  if (r.holdStatus === 'ACTIVE') return { label: 'On hold|En attente', tone: 'warn' };
  const d = s(r.latestDispenseStatus);
  if (r.waiting === false) return s(r.notSuppliedReason) ? { label: 'Not supplied|Non remis', tone: 'plain' } : { label: 'Handed over|Remis', tone: 'ok' };
  if (d === 'CONSUME_PENDING') return { label: 'Result unknown|Résultat inconnu', tone: 'bad' };
  if (d === 'DENIED') return { label: 'Refused at the check|Refusé au contrôle', tone: 'bad' };
  if (d === 'RESERVED') return { label: 'To prepare|À préparer', tone: 'info' };
  if (d === 'PREPARED' || d === 'RELEASE_REQUESTED') return { label: 'Check before giving|À contrôler avant remise', tone: 'warn' };
  if (d === 'AUTHORIZED') return { label: 'Ready to hand over|Prêt à remettre', tone: 'ok' };
  return n(r.suppliedQuantity) > 0 ? { label: 'Part given|Remis en partie', tone: 'info' } : { label: 'To check|À vérifier', tone: 'info' };
}
const ALLERGY: Record<string, string> = { HAS_ALLERGIES: 'Has allergies: read them before giving|Allergies connues : à lire avant de remettre', NO_KNOWN_ALLERGIES: 'No known allergy|Aucune allergie connue', UNKNOWN: 'Not asked yet|Pas encore demandé' };
const QUESTION: Record<string, string> = { OPEN: 'Waiting for the doctor’s answer|En attente de la réponse du médecin', REPLIED: 'The doctor answered|Le médecin a répondu' };
const REVIEW: Record<string, string> = { AUTHORIZE: 'No change|Sans changement', ASK: 'Advise the doctor|Aviser le médecin', HOLD: 'On hold|En attente', CANCEL: 'Cancel|Annuler' };
async function orders(ctx: Ctx, keep: (r: Rec) => boolean): Promise<WireRow[]> {
  const [all, med] = await Promise.all([read('queue'), namer(ctx)]);
  const list = all.filter(keep).slice(0, 300), who = await people(list.map((r) => r.patientRef));
  return list.map((r) => {
    const urgent = ['STAT', 'URGENT', 'EMERGENCY'].includes(s(r.priority).toUpperCase());
    return {
      id: `${s(r.orderRef)}:${s(r.productCode)}`, title: nameOf(who, r.patientRef, ctx, r.patientLabel), sub: join(med(r.productCode), amount(r.quantity, r.unit, ctx), urgent && say(ctx, 'Urgent', 'Urgent')),
      status: urgent && r.waiting !== false && !r.stopRequested ? { ...stage(r), tone: 'bad' } : stage(r),
      facts: [['Medicine|Médicament', med(r.productCode)], ['Quantity|Quantité', amount(r.quantity, r.unit, ctx)], ['Already given|Déjà remis', n(r.suppliedQuantity) ? qty(r.suppliedQuantity, ctx) : ''], ['Prescription|Ordonnance', s(r.prescriptionNumber)], ['Allergies|Allergies', ALLERGY[s(r.allergyState)] ?? ALLERGY.UNKNOWN, s(r.allergyState) === 'HAS_ALLERGIES' ? 'bad' : s(r.allergyState) === 'NO_KNOWN_ALLERGIES' ? 'plain' : 'warn'],
        ['Allergy added after the prescription|Allergie ajoutée après l’ordonnance', r.allergyAfterOrder === true ? 'Yes|Oui' : '', 'bad'], ['Reason for the hold|Motif de l’attente', r.holdStatus === 'ACTIVE' ? s(r.holdReason) : ''], ['Question to the doctor|Question au médecin', QUESTION[s(r.questionStatus)] ?? ''], ['Pharmacist’s decision|Décision du pharmacien', REVIEW[s(r.reviewDecision)] ?? ''], ['Payment|Paiement', waiting(r) ? payment(r, ctx.lang) : ''], ['Received|Reçue le', showDateTime(s(r.receivedAt), ctx.lang)]],
      raw: { ...r, medicine: med(r.productCode) },
    };
  });
}
const waiting = (r: Rec) => r.waiting !== false;

/** What the doctors sent and this list does not hold (GET order-deliveries): the link stands still, a prescription was refused or is late, or it says no quantity. */
export type Arrivals = { still: boolean; since: string; missing: Rec[]; noQuantity: Rec[] };
/** Refused with a 404 when the hospital's system has no such list yet. */
export async function arrivals(): Promise<Arrivals> {
  const r: Rec = await readOne('order-deliveries'), since = s(r.lastCheckedAt);
  return { still: !since || Date.now() - Date.parse(since) > n(r.lateAfterMinutes) * 60_000, since, missing: rowsOf(r.items), noQuantity: rowsOf(r.quantityMissing) };
}
const missed = (d: Rec, med: (code: unknown) => string, ctx: Ctx) => join(d.kind === 'STOP' && say(ctx, 'The doctor asked to stop a medicine', 'Le médecin a demandé l’arrêt d’un médicament'), /^[0-9a-f]{8}-/i.test(s(d.patientLabel)) ? '' : s(d.patientLabel), d.productCode ? med(d.productCode) : '', showDateTime(s(d.occurredAt), ctx.lang));
/** An empty list must never be read as "no prescription" when some did not arrive: this stands above it. */
async function notArrived(ctx: Ctx): Promise<WireRow[]> {
  let a: Arrivals;
  try { a = await arrivals(); } catch (e) { return (e as { status?: number }).status === 404 ? [] : [{ id: 'arrivals-unread', notice: true, title: say(ctx, 'It could not be read whether a prescription is missing here', 'Impossible de savoir s’il manque une ordonnance ici'), sub: say(ctx, 'If a patient is waiting, ask the doctor', 'Si un patient attend, demandez au médecin') }]; }
  const med = await namer(ctx), names = (l: Rec[]) => l.slice(0, 5).map((d) => missed(d, med, ctx)).join('; ') + (l.length > 5 ? '…' : '');
  return [
    ...(a.still ? [{ id: 'arrivals-still', notice: true, title: a.since ? `${say(ctx, 'No new prescription has arrived since', 'Aucune nouvelle ordonnance n’est arrivée depuis')} ${showDateTime(a.since, ctx.lang)}` : say(ctx, 'Prescriptions are not arriving', 'Les ordonnances n’arrivent pas'), sub: say(ctx, 'Call the doctors, and tell the administrator', 'Appelez les médecins et prévenez l’administrateur') }] : []),
    ...(a.missing.length ? [{ id: 'arrivals-missing', notice: true, title: `${say(ctx, 'Not received by the pharmacy', 'Non reçues par la pharmacie')}: ${a.missing.length}`, sub: names(a.missing) }] : []),
    ...(a.noQuantity.length ? [{ id: 'arrivals-quantity', notice: true, title: `${say(ctx, 'Quantity missing, the doctor must write it', 'Quantité manquante, le médecin doit l’écrire')}: ${a.noQuantity.length}`, sub: names(a.noQuantity) }] : []),
  ];
}
const toGive = async (ctx: Ctx): Promise<WireRow[]> => { const [notices, list] = await Promise.all([notArrived(ctx), orders(ctx, waiting)]); return [...notices, ...list]; };
/** Puts a refused prescription back in line. The pharmacy checks it again as any other; one that is only late is tried again by itself. */
const sendAgain: FormWire = {
  title: 'Resend prescription|Renvoyer l’ordonnance', submitLabel: 'Send again|Renvoyer',
  note: 'Only prescriptions the pharmacy’s system refused are listed. A late one is tried again by itself.|Seules les ordonnances refusées par le système de la pharmacie sont listées. Une ordonnance en retard est renvoyée toute seule.',
  fields: [{ l: 'Prescription|Ordonnance', ty: 'select', req: true, options: async (ctx) => { const [a, med] = await Promise.all([arrivals(), namer(ctx)]); return (a?.missing ?? []).filter((d) => d.canSendAgain === true).map((d) => ({ value: s(d.deliveryId), label: missed(d, med, ctx) })); } }],
  submit: async ({ values: v, key, ctx }) => { await send(ctx, `order-deliveries/${seg(v[0])}/send-again`, {}, key); return done('Sent again. It appears in the list when it is received.|Renvoyée. Elle apparaît dans la liste dès sa réception.'); },
};
const RX: DocWire = {
  kind: 'doc',
  load: async (ctx, row): Promise<DocData> => {
    const r = rawOf(row), how = await directionsOf(r, ctx);
    return {
      number: s(r.prescriptionNumber), facts: [['Patient|Patient', row?.title ?? ''], ['Received|Reçue le', showDateTime(s(r.receivedAt), ctx.lang)], ['Directions|Posologie', how]], head: ['Medicine|Médicament', 'Qty|Qté'], lines: [[s(r.medicine), amount(r.quantity, r.unit, ctx)]],
      text: how ? [] : [say(ctx, 'The directions are on the doctor’s signed prescription.', 'La posologie est sur l’ordonnance signée du médecin.')],
    };
  },
};
/** The register of the last 31 days, as the stock ledger keeps it. A patient's page shows only that patient. */
const controlled: DocWire = {
  kind: 'doc',
  load: async (ctx, row) => {
    const to = hospitalToday(), from = new Date(Date.parse(`${to}T00:00:00Z`) - 30 * 86_400_000).toISOString().slice(0, 10), own = s(rawOf(row).patientRef);
    const [r, med] = await Promise.all([readOne(`controlled-register/${from}/${to}`), namer(ctx)]);
    const lines = rowsOf(r.medicines).flatMap((p) => rowsOf(p.lines)).filter((l) => !own || s(l.patientRef) === own), who = await people(lines.map((l) => l.patientRef));
    return { facts: [['From|Du', showDate(from, ctx.lang)], ['To|Au', showDate(to, ctx.lang)]], head: ['Patient|Patient', 'Medicine|Médicament', 'Time|Heure', 'Quantity|Quantité', 'Balance|Solde', 'Batch|Lot'], lines: lines.map((l) => [l.patientRef ? nameOf(who, l.patientRef, ctx, l.patientLabel) : say(ctx, 'Stock movement', 'Mouvement de stock'), med(l.productCode), showDateTime(s(l.at), ctx.lang), s(l.change), s(l.balance), s(l.batchNo)]) };
  },
};
const OPEN = { kind: 'open' as const, href: (row: WireRow | null) => (s(rawOf(row).orderRef) ? `/(staff)/pharmacy/${orderOf(row)}` : '/(staff)/pharmacy') };
const latest = (row: WireRow | null) => s(rawOf(row).latestDispenseId) || undefined;

/** The question is kept, but the service answered that its message did not leave (doctorTold). */
const NOT_TOLD = 'The question is saved, but the message did not reach the doctor. Call the doctor.|La question est enregistrée, mais le message n’a pas atteint le médecin. Appelez le médecin.';
const QUEUE_ACTIONS: NonNullable<ScreenMap[string]['rowActions']> = {
  Prescription: RX, 'Open full profile': PATIENT_PROFILE, 'Medicine label': MEDICINE_LABEL, 'Print medicine label': MEDICINE_LABEL,
  Verify: {
    when: (r) => waiting(rawOf(r)) && rawOf(r).stopRequested !== true,
    check: (v) => (v[0] === 'No' ? ['Check them first. If something is wrong, ask the doctor or put it on hold.|Vérifiez d’abord. En cas de problème, interrogez le médecin ou mettez en attente.'] : []),
    note: 'Read the patient’s allergies and other medicines first. The medicine is then prepared from Dispense.|Lisez d’abord les allergies et les autres médicaments du patient. Le médicament se prépare ensuite depuis Dispenser.',
    submit: async ({ values, row, key, ctx }) => { await send(ctx, `orders/${orderOf(row)}/reviews`, { decision: 'AUTHORIZE', note: values[1]?.trim(), dispenseId: latest(row) }, key); return done('Checked.|Vérifiée.'); },
  },
  'Ask the doctor': {
    when: (r) => waiting(rawOf(r)),
    fields: [{ l: 'About|À propos de', ty: 'select', req: true, o: ['Allergy|Allergie', 'Interaction|Interaction', 'Dose|Dose', 'Quantity|Quantité', 'Other|Autre'] }, { l: 'Question|Question', ty: 'textarea', req: true }, { l: 'Hold the medicine until the answer|Retenir le médicament jusqu’à la réponse', ty: 'checkbox' }],
    submit: async ({ values: v, row, key, ctx }) => { const r = await send(ctx, `orders/${orderOf(row)}/questions`, { reasonCode: v[0].toUpperCase(), message: v[1].trim(), dispenseId: latest(row), hold: v[2] === 'yes' ? true : undefined }, key); return done(r.doctorTold === false ? NOT_TOLD : 'Question sent to the doctor.|Question envoyée au médecin.'); },
  },
  'Propose a substitute': {
    when: (r) => waiting(rawOf(r)), fields: [{ l: 'Substitute|Substitut', ty: 'text', req: true, hint: 'Name and form, as on the medicine list|Nom et forme, comme sur la liste des médicaments' }, { l: 'Reason|Motif', ty: 'textarea', req: true }],
    submit: async ({ values: v, row, key, ctx }) => { const m = await oneMedicine(ctx, v[0]); await send(ctx, `orders/${orderOf(row)}/substitutions`, { substituteProductCode: m.id.toUpperCase(), reason: v[1].trim() }, key); return done(`${m.en} proposed. It is not given before it is accepted.|${m.fr} proposé. Il n’est pas remis avant d’être accepté.`); },
  },
  'Put on hold': { when: (r) => waiting(rawOf(r)) && rawOf(r).holdStatus !== 'ACTIVE', submit: async ({ values, row, key, ctx }) => { await send(ctx, `orders/${orderOf(row)}/holds`, { reason: values[0].trim(), dispenseId: latest(row) }, key); return done('On hold.|En attente.'); } },
  'Release hold': { when: (r) => rawOf(r).holdStatus === 'ACTIVE' && !!s(rawOf(r).holdId), submit: async ({ values, row, key, ctx }) => { await send(ctx, `holds/${seg(s(rawOf(row).holdId))}/release`, { reason: values[0].trim() }, key); return done('Hold released.|Attente levée.'); } },
};

// ---------------------------------------------------------------- dispensing steps

const STEP: Record<string, { label: string; tone: Tone; tag: string }> = {
  RESERVED: { label: 'To prepare|À préparer', tone: 'info', tag: 'To prepare' }, PREPARED: { label: 'Check before giving|À contrôler avant remise', tone: 'warn', tag: 'Second check' }, RELEASE_REQUESTED: { label: 'Check before giving|À contrôler avant remise', tone: 'warn', tag: 'Second check' },
  AUTHORIZED: { label: 'Ready|Prête', tone: 'ok', tag: 'Ready' }, HANDED_OVER: { label: 'Handed over|Remise', tone: 'plain', tag: 'Handed over' }, RECONCILED: { label: 'Handed over|Remise', tone: 'plain', tag: 'Handed over' }, RESERVATION_RELEASED: { label: 'Not prepared, back in stock|Non préparée, remise en stock', tone: 'plain', tag: 'Exceptions' },
  CONSUME_PENDING: { label: 'Result unknown|Résultat inconnu', tone: 'bad', tag: 'Exceptions' }, DENIED: { label: 'Refused at the check|Refusé au contrôle', tone: 'bad', tag: 'Exceptions' },
};
async function dispenses(ctx: Ctx): Promise<WireRow[]> {
  const [all, med] = await Promise.all([read('dispenses'), namer(ctx)]), list = all.slice(0, 300), who = await people(list.map((d) => d.patientRef));
  return list.map((d) => {
    const st = STEP[s(d.status)], bad = d.stopRequested === true || !!d.givenInErrorAt;
    return {
      id: s(d.dispenseId), title: nameOf(who, d.patientRef, ctx), sub: join(med(d.productCode), amount(d.quantity, d.unit, ctx), s(d.batchNo) && `${say(ctx, 'batch', 'lot')} ${s(d.batchNo)}`),
      status: d.givenInErrorAt ? { label: 'Given in error|Remis par erreur', tone: 'bad' } : d.stopRequested === true ? { label: 'Stop requested|Arrêt demandé', tone: 'bad' } : st ?? { label: codeWords(d.status) },
      facts: [['Prescription|Ordonnance', s(d.prescriptionNumber)], ['Batch|Lot', s(d.batchNo)], ['Expiry|Péremption', showDate(s(d.expiryDate), ctx.lang)], ['Handed over|Remise le', showDateTime(s(d.handedOverAt), ctx.lang)]],
      tags: [...(st ? [st.tag] : []), ...(bad && st?.tag !== 'Exceptions' ? ['Exceptions'] : [])], raw: { ...d, medicine: med(d.productCode) },
    };
  });
}
const report: FormWire = {
  fields: [
    { l: 'Dispensing|Dispensation', ty: 'select', req: true, options: async (ctx) => (await dispenses(ctx)).filter((d) => !['HANDED_OVER', 'RECONCILED', 'RESERVATION_RELEASED'].includes(s(rawOf(d).status))).map((d) => ({ value: d.id, label: join(d.title, d.sub) })) },
    { l: 'What happened|Ce qui s’est passé', ty: 'select', req: true, o: ['Out of stock|Rupture', 'Stop requested|Arrêt demandé', 'Patient did not come|Patient absent', 'Wrong item|Erreur d’article'] }, { l: 'Note|Note', ty: 'textarea', req: true },
  ],
  submit: async ({ values: v, key, ctx }) => { await send(ctx, 'exceptions', { dispenseId: v[0], evidence: `${v[1]}: ${v[2].trim()}`.slice(0, 1000) }, key); return done('Reported.|Signalé.'); },
};

// ---------------------------------------------------------------- medicine advice

const pairs = async (ctx: Ctx): Promise<WireRow[]> => {
  const [r, med] = await Promise.all([readOne('medicine-reference/active'), namer(ctx)]);
  return ((r.interactions ?? []) as Rec[]).map((p) => {
    const [en, fr] = SEVERITY(p.severity);
    return { id: `${s(p.productCode)}:${s(p.otherCode)}`, title: `${med(p.productCode)} + ${med(p.otherCode)}`, sub: join(s(p.action), s(p.advice)), status: { label: `${en}|${fr}`, tone: /CONTRA|MAJOR|SEVERE/i.test(s(p.severity)) ? 'bad' : 'warn' }, facts: [['What to do|Conduite à tenir', s(p.action)], ['Advice|Conseil', s(p.advice)]], raw: p };
  });
};
const BOX = 'yes';

export const SCREENS: ScreenMap = {
  dispense: { list: { load: toGive, empty: 'No medicine is waiting.|Aucun médicament en attente.' }, rowActions: { 'Open full profile': PATIENT_PROFILE, Prescription: RX, 'Medicine label': MEDICINE_LABEL, 'Controlled medicines register': controlled, Dispense: OPEN } },
  'w-prescription-queue': {
    list: { load: toGive, empty: 'No prescription is waiting.|Aucune ordonnance en attente.' },
    actions: { 'Resend prescription|Renvoyer l’ordonnance': sendAgain }, rowActions: QUEUE_ACTIONS,
  },
  'w-patient-medications': {
    list: { load: (ctx) => orders(ctx, () => true), empty: 'No prescription yet.|Aucune ordonnance pour l’instant.' },
    rowActions: { 'Open full profile': PATIENT_PROFILE, 'Controlled medicines register': controlled, 'Add a pharmacy note': { submit: async ({ values, row, key, ctx }) => { await send(ctx, `orders/${orderOf(row)}/notes`, { note: values[0].trim().slice(0, 1000) }, key); return done('Note saved.|Note enregistrée.'); } } },
  },
  'w-medication-review': {
    list: { load: (ctx) => orders(ctx, waiting), empty: 'No treatment to review.|Aucun traitement à revoir.' },
    rowActions: {
      'Open full profile': PATIENT_PROFILE, 'Controlled medicines register': controlled,
      'Record decision': { submit: async ({ values: v, row, key, ctx }) => { const r = await send(ctx, `orders/${orderOf(row)}/reviews`, { decision: v[0] === 'No change' ? 'AUTHORIZE' : 'ASK', note: v[1].trim(), dispenseId: latest(row) }, key); return done(r.doctorTold === false ? NOT_TOLD : 'Decision recorded.|Décision enregistrée.'); } },
    },
  },
  'w-counselling': {
    list: {
      empty: 'No counselling is waiting.|Aucun conseil à donner.',
      load: async (ctx) => {
        const [list, med] = await Promise.all([read('counselling'), namer(ctx)]), who = await people(list.map((c) => c.patientRef));
        return list.map((c) => ({ id: s(c.recordId), title: nameOf(who, c.patientRef, ctx), sub: join(!!c.productCode && med(c.productCode), /^[A-Z][A-Z0-9_]+$/.test(s(c.topic)) ? codeWords(c.topic) : s(c.topic)), status: c.status === 'DONE' ? { label: 'Done|Fait', tone: 'ok' as Tone } : { label: 'To do|À faire', tone: 'warn' as Tone }, facts: [['Note|Note', s(c.note)], ['Done|Fait le', showDateTime(s(c.doneAt), ctx.lang)], ['What was said|Ce qui a été dit', s(c.doneNote)]], raw: c }));
      },
    },
    rowActions: {
      'Open full profile': PATIENT_PROFILE, 'Medicine label': MEDICINE_LABEL,
      'Record counselling': {
        when: (r) => rawOf(r).status === 'WAITING',
        fields: [{ l: 'Dose, duration and side effects explained|Dose, durée et effets expliqués', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }, { l: 'Language used|Langue utilisée', ty: 'text', req: true }, { l: 'The patient explained it back in their own words|Le patient l’a réexpliqué avec ses propres mots', ty: 'checkbox', req: true }],
        check: (v) => (v[0] === 'No' ? ['Explain them first.|Expliquez-les d’abord.'] : []),
        submit: async ({ values: v, row, key, ctx }) => {
          if (v[2] !== BOX) return refuse(ctx, 'The patient must first explain it back.', 'Le patient doit d’abord le réexpliquer.');
          await send(ctx, `counselling/${seg(row!.id)}/done`, { note: `${say(ctx, 'Language', 'Langue')}: ${v[1].trim()}`, explainedBack: true }, key);
          return done('Counselling recorded.|Conseil enregistré.');
        },
      },
    },
  },
  'w-drug-information': {
    list: {
      empty: 'The hospital’s medicine list is empty.|La liste des médicaments de l’hôpital est vide.',
      load: async (ctx) => {
        const [{ all }, ref] = await Promise.all([medicines(), readOne('medicine-reference/active').catch((): Rec => ({}))]), notes = (ref.references ?? []) as Rec[], by = new Map(notes.map((r) => [s(r.productCode).toUpperCase(), r]));
        return all.map((m) => { const r = by.get(m.id.toUpperCase()) ?? by.get(m.code.toUpperCase()); return { id: m.id, title: nameOfMedicine(m, ctx), sub: join(s(r?.strength), s(r?.medicineClass)), facts: [['Usual adult dose|Dose adulte usuelle', s(r?.usualAdultDose)], ['Caution|Précaution', s(r?.caution)], ['Route|Voie', routeWord(m.route, ctx.lang)], ['Use at this hospital|Usage dans cet hôpital', permittedUse(m.use)]], raw: m }; });
      },
    },
    rowActions: { 'Check an interaction': { submit: async ({ values, row, ctx }) => { const { by } = await medicines(), own = by.get(row!.id.toUpperCase()) ?? refuse(ctx, 'This medicine is no longer on the list.', 'Ce médicament n’est plus sur la liste.'); return pairAdvice(ctx, own, await oneMedicine(ctx, values[0])); } } },
  },
  'w-drug-interactions': {
    list: { load: pairs, empty: 'The hospital has not entered any interaction yet.|L’hôpital n’a encore saisi aucune interaction.' },
    rowActions: { 'Check two medicines': { submit: async ({ values: v, ctx }) => pairAdvice(ctx, await oneMedicine(ctx, v[0]), await oneMedicine(ctx, v[1])) } },
    actions: { 'Check two medicines|Vérifier deux médicaments': { fields: [{ l: 'First medicine|Premier médicament', ty: 'text', req: true }, { l: 'Second medicine|Second médicament', ty: 'text', req: true }], submit: async ({ values: v, ctx }) => pairAdvice(ctx, await oneMedicine(ctx, v[0]), await oneMedicine(ctx, v[1])) } },
  },
  'w-dispensing': {
    list: { load: dispenses, empty: 'No dispensing yet.|Aucune dispensation pour l’instant.' },
    actions: {
      Prepare: OPEN, 'Second check': OPEN, 'Hand over': OPEN, 'Report an exception': report,
      'Print dispensing register': { kind: 'doc', load: async (ctx) => ({ lines: (await dispenses(ctx)).filter((d) => ['HANDED_OVER', 'RECONCILED'].includes(s(rawOf(d).status))).map((d) => { const r = rawOf(d); return [d.title, s(r.medicine), s(r.batchNo), qty(r.quantity, ctx)]; }) }) },
    },
    rowActions: { 'Open this dispensing|Ouvrir cette dispensation': OPEN },
  },
};
export const waitingOrders = async () => (await read('queue')).filter(waiting);
