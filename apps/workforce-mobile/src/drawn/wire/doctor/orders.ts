/** Orders and prescriptions, and referrals. */
import { offerNow, readOffer } from '../../../bloodBank/options';
import { labCatalogue, orderLabTests } from '../../../consult/orders';
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, FormWire, Option, ScreenMap, Tone, WireField, WireRow } from '../types';
import { join, showDate, showDateTime, stepKey } from '../util';
import { doc, int, missing, opens, PATIENT, people, profile, rawOf, readOnce, refuse, rows, say, sent, status, str, told, visitPicked, VISIT, words, YES_NO, type Raw } from './common';
import { lookBack, orderSearch, type OrderKind } from './clinic';
import { productName, quiet } from './ward';

const STATES: Record<string, [Bi, Tone]> = {
  DRAFT: ['Draft, not sent|Brouillon, non envoyée', 'warn'], AUTHORIZED: ['Sent to the pharmacy|Envoyée à la pharmacie', 'info'], HELD: ['On hold|Suspendue', 'warn'], COMPLETED: ['Finished|Terminée', 'plain'], DISCONTINUED: ['Stopped|Arrêtée', 'plain'],
  REQUESTED: ['Sent|Envoyée', 'info'], ACCEPTED: ['Accepted|Acceptée', 'info'], COLLECTED: ['Sample taken|Prélevé', 'info'], RECEIVED: ['At the laboratory|Au laboratoire', 'info'], PROCESSED: ['Being analysed|En analyse', 'info'], RECOLLECT_REQUIRED: ['New sample needed|Nouveau prélèvement', 'bad'],
  SCHEDULED: ['Planned|Programmée', 'info'], ACQUIRED: ['Images taken|Images réalisées', 'info'], REPORTED: ['Report being checked|Compte rendu en validation', 'info'], VERIFIED: ['Result ready|Résultat prêt', 'ok'], DECLINED: ['Declined|Refusée', 'bad'],
  ACKNOWLEDGED: ['Seen by the blood bank|Vue par la banque de sang', 'info'], CROSSMATCHED: ['Matched|Compatible', 'info'], RESERVED: ['Blood kept ready|Sang réservé', 'ok'], ISSUED: ['Blood given out|Sang délivré', 'ok'], CLOSED: ['Finished|Terminée', 'plain'], REFUSED: ['Cannot be supplied|Non disponible', 'bad'], CANCELLED: ['Cancelled|Annulée', 'plain'],
};
type Kind = OrderKind | 'blood';
const TAG: Record<Kind, string> = { lab: 'Laboratory', imaging: 'Imaging', blood: 'Blood', medication: 'Medicines' };
const bloodRequests = () => mx.get<Raw[] | { items?: Raw[] }>('operations', 'operations/M15/requests').then((r) => rows(Array.isArray(r) ? r : r.items));
/** The question the pharmacy waits for an answer to, by prescription. One whose words cannot be read is left out: nobody answers what they have not read. */
async function pharmacyAsks(mine: Set<string>): Promise<Map<string, { questionId: string; question: string }>> {
  const open = (await quiet(mx.get<Raw[]>('pharmacy', 'pharmacy/questions/open').then(rows), [])).map((q) => str(q.orderRef).toLowerCase()), out = new Map<string, { questionId: string; question: string }>();
  await Promise.all([...new Set(open)].filter((id) => mine.has(id)).slice(0, 30).map(async (id) => {
    const q = (await quiet(mx.get<Raw[]>('pharmacy', `pharmacy/orders/${seg(id)}/questions`).then(rows), [])).find((x) => str(x.status) === 'OPEN');
    if (q && str(q.message)) out.set(id, { questionId: str(q.questionId), question: str(q.message) });
  }));
  return out;
}
const answerPharmacy: FormWire & { when: (r: WireRow) => boolean } = {
  when: (row) => !!rawOf(row).questionId,
  check: (v) => ((v[0] ?? '').trim().length < 3 || v[0].trim().length > 1000 ? ['Write an answer of 3 to 1000 letters.|Écrivez une réponse de 3 à 1000 lettres.'] : []),
  async submit({ values, row, key, ctx }) {
    await told(ctx, () => mx.command('pharmacy', 'POST', `pharmacy/questions/${seg(str(rawOf(row).questionId))}/reply`, { reply: values[0].trim() }, key));
    return sent('Answer sent to the pharmacy. It does not change the prescription.|Réponse envoyée à la pharmacie. Elle ne modifie pas l’ordonnance.');
  },
};
async function orderRows(ctx: Ctx): Promise<WireRow[]> {
  const days = await lookBack(), read = (kind: OrderKind) => orderSearch(kind, days);
  const [meds, labs, images, blood] = await Promise.all([read('medication'), quiet(read('lab'), []), quiet(read('imaging'), []), quiet(bloodRequests(), [])]);
  const all = [
    ...[...meds, ...labs, ...images].map((r) => ({ ...r, kind: str(r.kind) as Kind, id: str(r.orderId), patientId: r.patientId, at: str(r.orderedAt), name: str(r.display) || words(r.code) })),
    ...blood.map((r) => ({ ...r, kind: 'blood' as Kind, id: str(r.requestId), patientId: r.patientRef, at: str(r.createdAt), name: `${productName(r.product, ctx)} × ${int(r.units)}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)) as (Raw & { kind: Kind; id: string; at: string; name: string })[];
  const [who, asks] = await Promise.all([people(all.map((r) => r.patientId), ctx), pharmacyAsks(new Set(meds.map((r) => str(r.orderId).toLowerCase())))]);
  return all.map((r) => { const ask = r.kind === 'medication' ? asks.get(r.id.toLowerCase()) : undefined; return {
    id: `${r.kind}-${r.id}`, title: r.name, sub: join(who(r.patientId).name, showDate(r.at, ctx.lang)), status: ask ? { label: 'Pharmacy asks|Question de la pharmacie', tone: 'bad' as const } : status(STATES, r.status), tags: [TAG[r.kind] ?? 'Medicines'],
    facts: [['Question of the pharmacy|Question de la pharmacie', ask?.question, 'warn'], ['Patient|Patient', who(r.patientId).name], ['Ordered|Demandé le', showDateTime(r.at, ctx.lang)], ['Why|Motif', str(r.indication)], ['Answer of the blood bank|Réponse de la banque de sang', str(r.refusalReason)]], raw: { ...r, ...ask },
  }; });
}

const URGENT: Bi[] = ['Routine|Normale', 'Urgent|Urgente'];
const labOrder: FormWire = {
  fields: [
    VISIT, { l: 'Test|Examen', ty: 'select', req: true, options: async () => (await labCatalogue()).map((x) => ({ value: x.testCode, label: x.display || words(x.testCode) })) },
    { l: 'Priority|Priorité', ty: 'select', req: true, o: URGENT }, { l: 'Clinical note|Renseignement clinique', ty: 'textarea' },
  ],
  async submit({ values, key, ctx }) {
    await told(ctx, () => orderLabTests(visitPicked(values[0]), [values[1]], values[2] === 'Urgent' ? 'URGENT' : 'ROUTINE', values[3], undefined, key));
    return sent('Order sent to the laboratory.|Demande envoyée au laboratoire.');
  },
};
/** Forms paused before the list came from the hospital's settings carry these words. */
const COMPONENT: Record<string, string> = { 'Red cells': 'PACKED_RED_CELLS', Plasma: 'PLASMA', Platelets: 'PLATELETS' };
const bloodOrder: FormWire = {
  fields: [
    PATIENT, { l: 'Component|Produit', ty: 'select', req: true, options: async (ctx) => (await readOffer()).products.map((p) => ({ value: p.code, label: ctx.lang === 'fr' ? p.fr : p.en })) }, { l: 'Units|Poches', ty: 'number', req: true },
    { l: 'Priority|Priorité', ty: 'select', req: true, o: ['Routine|Normale', 'Urgent|Urgente', 'Emergency|Urgence vitale'] }, { l: 'Why|Indication', ty: 'textarea', req: true }, { l: 'Consent obtained|Consentement obtenu', ty: 'select', req: true, o: YES_NO },
    { l: 'Why it cannot wait|Pourquoi cela ne peut pas attendre', ty: 'text', req: true, when: (v) => v[3] === 'Emergency' },
  ],
  check: (v) => { const n = Number(v[2]); const most = offerNow().maxUnits; return Number.isInteger(n) && n >= 1 && n <= most ? [] : [`Give between 1 and ${most} units.|Indiquez entre 1 et ${most} poches.`]; },
  async submit({ values, key, ctx }) {
    await told(ctx, () => mx.command('operations', 'POST', 'operations/M15/requests', {
      commandId: key, patientRef: values[0], product: COMPONENT[values[1]] ?? values[1], units: Number(values[2]), urgency: values[3].toUpperCase(), indication: values[4].trim(), consentRecorded: values[5] === 'Yes', ...(values[6]?.trim() ? { emergencyReason: values[6].trim() } : {}),
    }, key));
    return sent('Request sent to the blood bank.|Demande envoyée à la banque de sang.');
  },
};
const DECISION: Bi[] = ['Continue|Poursuivre', 'Change|Modifier', 'Stop|Arrêter'];
const ALSO: Bi[] = ['Others to continue|Autres à poursuivre', 'Others to change|Autres à modifier', 'Others to stop|Autres à arrêter'];
const decided = (i: number) => DECISION[i].split('|')[0];
const reconcile: FormWire = {
  fields: [
    VISIT, { l: 'Medicines taken before today|Traitements pris avant ce jour', ty: 'textarea', req: true, hint: 'One medicine per line, with the dose.|Un médicament par ligne, avec la dose.' },
    { l: 'Decision|Décision', ty: 'select', req: true, o: DECISION },
    ...ALSO.map((l, i): WireField => ({ l, ty: 'textarea', when: (v) => !!v[2] && v[2] !== decided(i) })),
  ],
  // The hospital keeps one open list per patient until it is checked, so every decision goes in the same list.
  note: 'The decision applies to the first list. Write medicines with another decision below it. Send everything at once.|La décision vaut pour la première liste. Notez en dessous les médicaments avec une autre décision. Envoyez tout en une fois.',
  async submit({ values, key, ctx }) {
    const { patientId, encounterId } = visitPicked(values[0]);
    const part = (text: string | undefined, decision: string) => (text ?? '').split('\n').map((x) => x.trim()).filter(Boolean).map((x) => ({ sourceType: 'REPORTED', reportedText: x.slice(0, 400), discrepancy: false, disposition: decision.toUpperCase() }));
    const lines = [...part(values[1], values[2]), ...ALSO.flatMap((_, i) => (decided(i) === values[2] ? [] : part(values[i + 3], decided(i))))];
    if (lines.length > 50) refuse(ctx, 'Write at most 50 medicines.|Notez au plus 50 médicaments.');
    await told(ctx, () => mx.command('clinical', 'POST', `medication/patients/${seg(patientId)}/reconciliations`, { commandId: key, encounterId, lines }, key));
    return sent('Previous medicines recorded.|Traitements précédents enregistrés.');
  },
};
const STOP: [string, Bi][] = [
  ['CLINICAL_DECISION', 'Doctor’s decision|Décision du médecin'], ['ADVERSE_REACTION', 'Bad reaction|Effet indésirable'], ['PATIENT_REFUSED', 'Patient refuses|Refus du patient'],
  ['PRESCRIBING_ERROR', 'Ordered by mistake|Demandé par erreur'], ['DUPLICATE_ORDER', 'Already ordered|Déjà demandé'],
];
const STOPPABLE: Record<Kind, string[]> = {
  medication: ['DRAFT', 'AUTHORIZED', 'HELD'], lab: ['REQUESTED', 'ACCEPTED', 'RECOLLECT_REQUIRED'], imaging: ['REQUESTED', 'SCHEDULED'], blood: ['REQUESTED', 'ACKNOWLEDGED', 'CROSSMATCHED', 'RESERVED'],
};
const stopOrder: FormWire & { when: (r: WireRow) => boolean } = {
  when: (row) => { const r = rawOf(row); return (STOPPABLE[str(r.kind) as Kind] ?? []).includes(str(r.status)); },
  fields: [{ l: 'Reason|Motif', ty: 'select', req: true, o: STOP.map(([, l]) => l) }], submitLabel: 'Stop this order|Arrêter cette demande',
  async submit({ values, row, key, ctx }) {
    const r = rawOf(row), kind = str(r.kind) as Kind, id = str(r.id), [reasonCode, label] = STOP.find(([, l]) => l.startsWith(`${values[0]}|`))!;
    await told(ctx, async () => {
      if (kind === 'medication') {
        const { ifVersion, effectiveAt } = await readOnce(key, async () => ({ ifVersion: int((rows((await mx.get<{ items?: Raw[] }>('clinical', `medication/patients/${seg(str(r.patientId))}/orders`)).items).find((x) => str(x.orderId) === id) ?? refuse(ctx, 'This prescription is no longer in the record.|Cette prescription n’est plus au dossier.')).version), effectiveAt: new Date().toISOString() }));
        await mx.command('clinical', 'POST', `medication/orders/${seg(id)}/transition`, { commandId: key, ifVersion, action: str(r.status) === 'DRAFT' ? 'CANCEL' : 'DISCONTINUE', reasonCode, effectiveAt }, key);
      } else if (kind === 'blood') await mx.command('operations', 'POST', `operations/M15/requests/${seg(id)}/decision`, { commandId: key, expectedVersion: int(r.version), action: 'CANCEL', reason: say(label, ctx) }, key);
      else await mx.command('clinical', 'POST', kind === 'lab' ? `clinical/lab/orders/${seg(id)}/cancel` : `imaging/requests/${seg(id)}/cancel`, { commandId: key, reasonCode, expectedVersion: int((await mx.get<Raw>('clinical', kind === 'lab' ? `clinical/lab/orders/${seg(id)}` : `imaging/requests/${seg(id)}`)).version) }, key);
    });
    return sent('Order stopped.|Demande arrêtée.');
  },
};

// ---------------------------------------------------------------- referrals

const REF: Record<string, [Bi, Tone]> = {
  NEW: ['To sign and send|À signer et envoyer', 'warn'], DRAFT: ['To sign and send|À signer et envoyer', 'warn'], PENDING: ['Signed, to send|Signée, à envoyer', 'warn'], AUTHORIZED: ['Signed, to send|Signée, à envoyer', 'warn'],
  SENT: ['Sent|Envoyée', 'info'], ACCEPTED: ['Accepted|Acceptée', 'ok'], REJECTED: ['Refused|Refusée', 'bad'], TRANSFERRED: ['Patient left|Patient parti', 'info'], ATTENDED: ['Patient seen there|Patient vu sur place', 'ok'], CLOSED: ['Finished|Terminée', 'plain'], CANCELLED: ['Cancelled|Annulée', 'plain'], WITHDRAWN: ['Withdrawn|Retirée', 'plain'],
};
const fieldsOf = (r: Raw): Raw => { if (typeof r.fields !== 'string') return (r.fields ?? {}) as Raw; try { return JSON.parse(r.fields) as Raw; } catch { return {}; } };
export const hospitals = () => mx.get<Raw[]>('referrals', 'referrals/registers/hospitals').then(rows);
async function referralRows(ctx: Ctx): Promise<WireRow[]> {
  const [forms, sentOn, places] = await Promise.all([
    mx.get<Raw[]>('referrals', 'referrals/registers/rprep', { limit: 100 }).then(rows), quiet(mx.get<{ items?: Raw[] }>('referrals', 'referrals/page', { limit: 100 }).then((r) => rows(r.items)), []), quiet(hospitals(), []),
  ]), who = await people([...forms, ...sentOn].map((r) => r.patient_ref), ctx);
  const place = (id: unknown) => { const h = places.find((x) => str(x.hospitalId) === str(id)); return h ? join(str(h.name), str(h.town)) : ''; };
  return [
    ...forms.map((r): WireRow => { const f = fieldsOf(r); return {
      id: str(r.id), title: r.patient_ref ? who(r.patient_ref).name : str(f.f0), sub: join(str(f.f1), str(f.f2)), status: status(REF, r.status),
      facts: [['To|Vers', str(f.f1)], ['Reason|Motif', str(f.f2)], ['Summary|Résumé', str(f.f3)], ['Current treatment|Traitement en cours', str(f.f4)], ['Written|Rédigée le', showDateTime(str(r.created_at), ctx.lang)],
        ...(r.consent_missing === true ? [['Consent|Consentement', say('No recorded consent for this hospital: have it recorded, or go on.|Aucun consentement enregistré pour cet hôpital : faites-le enregistrer, ou continuez.', ctx)] as [Bi, string]] : [])], raw: { ...r, form: f },
    }; }),
    ...sentOn.map((r): WireRow => ({
      id: str(r.id), title: who(r.patient_ref).name, sub: join(place(r.recipient_facility), words(r.reason_code)), status: status(REF, r.status),
      facts: [['To|Vers', place(r.recipient_facility)], ['Reason|Motif', words(r.reason_code)], ['Answer expected before|Réponse attendue avant', showDateTime(str(r.response_deadline), ctx.lang)]], raw: r,
    })),
  ];
}
const newReferral: FormWire = {
  fields: [
    PATIENT, { l: 'Refer to|Orienter vers', ty: 'select', req: true, options: async (ctx): Promise<Option[]> => [...(await hospitals()).filter((h) => h.active !== false).map((h) => ({ value: join(str(h.name), str(h.town)), label: join(str(h.name), str(h.town)) })), { value: 'OTHER', label: say('Other hospital|Autre hôpital', ctx) }] },
    { l: 'Name of the other hospital|Nom de l’autre hôpital', ty: 'text', req: true, when: (v) => v[1] === 'OTHER' }, { l: 'Reason|Motif', ty: 'textarea', req: true }, { l: 'Clinical summary|Résumé clinique', ty: 'textarea', req: true },
    { l: 'Current treatment|Traitement en cours', ty: 'textarea', req: true }, { l: 'Why the record may be shared|Pourquoi le dossier peut être partagé', ty: 'select', req: true, o: ['Patient consent|Accord du patient', 'Emergency|Urgence'] },
  ],
  async submit({ values, key, ctx }) {
    const who = await people([values[0]], ctx);
    await told(ctx, () => mx.command('referrals', 'POST', 'referrals/registers/cases', {
      screen: 'rprep', patientRef: values[0], fields: { f0: who(values[0]).name, f1: values[1] === 'OTHER' ? values[2].trim() : values[1], f2: values[3].trim(), f3: values[4].trim(), f4: values[5].trim(), f5: values[6] },
    }, key));
    return sent('Referral written. Open it to sign and send it.|Référence rédigée. Ouvrez-la pour la signer et l’envoyer.');
  },
};
const isForm = (row: WireRow) => !!rawOf(row).form;
const sendReferral: FormWire & { when: (r: WireRow) => boolean } = {
  when: (row) => isForm(row) && ['NEW', 'PENDING'].includes(str(rawOf(row).status)), submitLabel: 'Sign and send|Signer et envoyer',
  fields: [{ l: 'Patient agrees|Accord du patient', ty: 'select', req: true, o: YES_NO }, { l: 'What the patient said|Ce que le patient a dit', ty: 'text', req: true, when: (v) => v[0] === 'No' }],
  note: 'If the patient refuses, the referral is closed with the reason. In an emergency, choose Yes when the family or you decide for the patient.|Si le patient refuse, la référence est fermée avec le motif. En urgence, choisissez Oui si la famille ou vous décidez pour le patient.',
  async submit({ values, row, key, ctx }) {
    const r = rawOf(row), path = `referrals/registers/cases/${seg(str(r.id))}/step`, step = (id: string, version: number, note: string | null, k: string) => mx.command('referrals', 'POST', path, { expectedVersion: version, step: id, note }, k);
    let version = int(r.version);
    await told(ctx, async () => {
      if (values[0] === 'No') { await step('a2', version, values[1].trim(), key); return; }
      if (str(r.status) === 'NEW') { await step('a0', version, null, key); version += 1; }
      await step('a1', version, null, stepKey(key, 1));
    });
    return values[0] === 'No' ? sent('Refusal recorded. The referral is closed.|Refus enregistré. La référence est fermée.') : sent('Referral signed and marked as sent. Give the patient the letter.|Référence signée et notée comme envoyée. Remettez la lettre au patient.');
  },
};
const letter = doc(async (ctx, row) => {
  const r = rawOf(row), f = (r.form ?? {}) as Raw, who = await people([r.patient_ref], ctx);
  return {
    facts: [['Patient|Patient', r.patient_ref ? who(r.patient_ref).name : str(f.f0)], ['Age and sex|Âge et sexe', who(r.patient_ref).line], ...(r.form ? [] : row?.facts ?? []), ['To|Vers', str(f.f1)], ['Date|Date', showDate(str(r.created_at), ctx.lang)]],
    text: ([['Reason|Motif', f.f2], ['Clinical summary|Résumé clinique', f.f3], ['Current treatment|Traitement en cours', f.f4]] as [Bi, unknown][]).filter(([, v]) => v).map(([l, v]) => `${say(l, ctx)}: ${str(v)}`),
  };
});

export const ORDERS: ScreenMap = {
  'w-orders-prescriptions': {
    list: { load: orderRows, empty: 'No recent order.|Aucune demande récente.' },
    actions: {
      'New laboratory order': labOrder,
      // Each safety question of the examination needs the doctor's own answer: the consultation asks them one by one.
      'New imaging order': opens(() => '/(staff)/doctor-queue'), 'Transfusion request': bloodOrder, 'Medicines reconciliation': reconcile,
      'Procedure or theatre request': missing('Theatre does not take requests from a phone yet. Ask theatre directly.|Le bloc ne reçoit pas encore de demandes depuis un téléphone. Adressez-vous au bloc.'),
      'Prescribe a medicine|Prescrire un médicament': opens(() => '/(staff)/doctor-queue'),
    },
    rowActions: {
      'Answer pharmacy': answerPharmacy,
      'Stop this order': stopOrder, 'Open full profile|Ouvrir le dossier complet': profile,
    },
  },
  'w-referrals': {
    list: { load: referralRows, empty: 'No referral yet.|Aucune référence.' }, actions: { 'New referral': newReferral },
    rowActions: { 'Open full profile': profile, 'Referral letter': letter, 'Print referral letter': letter, 'Send referral': sendReferral },
  },
};
