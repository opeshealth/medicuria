/**
 * Blood bank: requests, units, grouping and crossmatch, donors, reactions and discards. Service: operations-core M15.
 * It decides which unit may go to which patient, and who may check whose work. The answers a person must give (group read again,
 * number read back) are typed by that person here and compared with the record; they are never filled in for them.
 */
import { getToken } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { heldBy, tokenPermissions } from '../../../medicuria/permissions';
import { getSession } from '../../../shell/session';
import { actOnUnit, decideLab, getPolicies, getReceivers, listLabResults, recordLab, type PolicyRow } from '../../../bloodBank/api';
import { offerNow, pastValidity, readOffer, readRequiredTests, START_TESTS, type Named } from '../../../bloodBank/options';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, HomeWire, Lang, Option, ScreenMap, Tone, Values, WireField, WireRow } from '../types';
import { hospitalDateTime, hospitalInstant, join, num, showDate, showSex, stepKey } from '../util';
import {
  NO_PROFILE, WAITS_PAYMENT, YES_NO, digits, home, instant, label, n, notFuture, nowTyped, only, pack, patientNames, payment, rawOf, reasonCode, REASON_CHECK, s, say, sent, staffNames, status, stop, tick, unpack, when, whole, words, type R,
} from './common';

const B = 'operations/M15';
const get = <T = R[]>(path: string, q?: Record<string, string | number>) => mx.get<T>('operations', `${B}/${path}`, q);
const post = (path: string, body: R, key: string) => mx.command<R>('operations', 'POST', `${B}/${path}`, { ...body, commandId: key }, key);
const unitsIn = (state?: string) => get('units', state ? { state, limit: 200 } : { open: 'true', limit: 200 });
const act = (id: string, version: number, body: R, key: string) => post(`units/${seg(id)}/actions`, { ...body, expectedVersion: version }, key);
const resv = (x: R) => (x.reservation ?? {}) as R;

const PRODUCT: Record<string, Bi> = { WHOLE_BLOOD: 'Whole blood|Sang total', PACKED_RED_CELLS: 'Red cells|Concentré globulaire', PLASMA: 'Plasma', PLATELETS: 'Platelets|Plaquettes' };
const PRODUCTS = Object.values(PRODUCT);
/** The product of a unit in words, for the older blood bank pages too. */
export const productName = (code: unknown, lang: Lang): string => say(label(PRODUCT, code), lang);
const productCode = (v: string) => Object.keys(PRODUCT).find((k) => PRODUCT[k].split('|')[0] === v) ?? v;
const UNIT: Record<string, [Bi, Tone]> = {
  RECEIVED: ['To test|À tester', 'warn'], QUARANTINED: ['Held|En attente', 'bad'], AVAILABLE: ['Available|Disponible', 'ok'], RESERVED: ['Set aside|Réservée', 'info'], ISSUED: ['Issued|Délivrée', 'info'],
  ADMINISTERED: ['Given|Transfusée', 'plain'], RETURNED: ['Came back|Rapportée', 'warn'], DISCARDED: ['Destroyed|Détruite', 'plain'],
};
/** Received and tested: the second person has not approved it yet. */
const TESTED: [Bi, Tone] = ['To approve|À valider', 'warn'];
const GROUPS: Bi[] = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
/** "O −" and "O-" are the same group. */
const group = (v: unknown) => s(v).toUpperCase().replace(/[−–—]/g, '-').replace(/\s+/g, '');
const REF = /^[A-Za-z0-9_.:/-]{1,160}$/;
const code = (v: string) => v.trim().replace(/\s+/g, '-');
const refOk = (v: string): Bi[] => (REF.test(code(v ?? '')) ? [] : ['Use only letters, digits and dashes.|Utilisez seulement des lettres, des chiffres et des tirets.']);
/** An empty number is never the same as anything, not even as a record without a number. */
const sameRef = (a: string, b: string) => code(a) !== '' && code(a).toUpperCase() === code(b).toUpperCase();
const READ_AGAIN: Bi = 'The number you read is not the number of this unit. Check the bag.|Le numéro lu n’est pas celui de cette poche. Vérifiez la poche.';
export const READ_BACK: Bi = 'Unit number read back|Numéro relu';
/** The number read from the bag against the unit on the screen: null when it is that unit. Used by the drawn forms and by the older unit page. */
export const readBackProblem = (typed: unknown, unitRef: unknown): Bi | null => (sameRef(s(typed), s(unitRef)) ? null : READ_AGAIN);
/** The second person reads the group or the unit number again: null when it is what the first person recorded. Used here and by the older laboratory page. */
export const checkedReadBack = (kind: unknown, typed: unknown, recorded: unknown): Bi | null =>
  ((kind === 'GROUPING' ? group(typed) !== '' && group(typed) === group(recorded) : sameRef(s(typed), s(recorded))) ? null
    : 'What you read is not what was recorded. Read it again; if it still differs, refuse the result.|Ce que vous lisez diffère de ce qui est enregistré. Relisez ; si l’écart demeure, refusez le résultat.');
const isUnit = (r: WireRow) => !!rawOf(r).unitId;
const inState = (...states: string[]) => (r: WireRow) => isUnit(r) && states.includes(s(rawOf(r).state));

/** Kept longer than the hospital's reservation time (the service's own clock): said on the unit; a person frees it, nothing does it alone. */
const holdEnded = (x: R) => s(x.state) === 'RESERVED' && resv(x).holdEnded === true;
const HOLD_ENDED: { label: Bi; tone: Tone } = { label: 'Reservation ended|Réservation terminée', tone: 'warn' };
const toTest = (x: R) => s(x.state) === 'RECEIVED' && n(x.screeningResults) === 0;
const unitTags = (x: R) => [
  ...(s(x.state) === 'AVAILABLE' && x.expired !== true ? ['Available'] : []), ...(toTest(x) ? ['To test'] : []), ...(['QUARANTINED', 'RETURNED', 'RECEIVED'].includes(s(x.state)) ? ['Held'] : []), ...(x.expiringSoon === true || x.expired === true ? ['Expiring'] : []),
];
/** The registry says the patient has died: a person releases the bag or answers the request, the list only says so. */
const DEAD = (x: R, ctx: Ctx) => (x.patientDeceased === true ? say('Patient deceased|Patient décédé', ctx.lang) : '');
async function unitRows(xs: R[], ctx: Ctx): Promise<WireRow[]> {
  const name = await patientNames(xs.map((x) => resv(x).patientRef), ctx.lang);
  return xs.map((x) => {
    const st = s(x.state) === 'RECEIVED' && n(x.screeningResults) > 0 ? TESTED : UNIT[s(x.state)] ?? UNIT.RECEIVED, who = resv(x).patientRef ? name(resv(x).patientRef) : '', last = ['ADMINISTERED', 'DISCARDED'].includes(s(x.state));
    return {
      id: s(x.unitId), title: `${s(x.groupCode)} · ${say(label(PRODUCT, x.productCode), ctx.lang)}`, sub: join(DEAD(resv(x), ctx), s(x.unitRef), who, `${say('expires|périme', ctx.lang)} ${showDate(s(x.expiresAt), ctx.lang)}`),
      status: resv(x).reactionOpen === true ? { label: 'Reaction reported|Réaction signalée', tone: 'bad' } : x.expired === true && !last ? { label: 'Expired|Périmée', tone: 'bad' } : x.expiringSoon === true && s(x.state) === 'AVAILABLE' ? { label: 'Expires soon|Bientôt périmée', tone: 'warn' } : holdEnded(x) ? HOLD_ENDED : x.paymentHolds === true && s(x.state) === 'RESERVED' ? WAITS_PAYMENT : { label: st[0], tone: st[1] },
      tags: unitTags(x),
      facts: [
        ['Unit number|Numéro de poche', s(x.unitRef)], ['Group|Groupe', s(x.groupCode)], ['Product|Produit', say(label(PRODUCT, x.productCode), ctx.lang)], ['Patient', who], ['State|État', say(st[0], ctx.lang)], ['Expires|Péremption', when(x.expiresAt, ctx.lang)],
        ['Stored in|Rangée dans', words(x.storageCode)], ['Came from|Provenance', s(x.originRef) === 'NOT_RECORDED' ? say('Not recorded|Non notée', ctx.lang) : s(x.originRef)], ['Received|Réceptionnée', when(x.receivedAt, ctx.lang)], ['Issued|Délivrée', when(resv(x).issuedAt, ctx.lang)],
        ['Payment|Paiement', payment(x, ctx.lang)], ['Emergency release|Délivrance en urgence', resv(x).emergencyRelease === true ? say('Yes: the group or the crossmatch was not known|Oui : le groupe ou la compatibilité n’était pas connu', ctx.lang) : ''],
      ],
      raw: { ...x, patientId: resv(x).patientRef },
    };
  });
}
const soonest = (xs: R[]) => [...xs].sort((a, b) => s(a.expiresAt).localeCompare(s(b.expiresAt)));
const unitLabel = (x: R, ctx: Ctx) => join(s(x.unitRef), s(x.groupCode), say(label(PRODUCT, x.productCode), ctx.lang));
/** One unit of the wanted states, with the version, number and group read with it. */
const unitPick = (l: Bi, ...states: string[]): WireField => ({
  l, ty: 'select', req: true, options: (ctx, row) => {
    const of = (x: R): Option => ({ value: pack(x.unitId, x.version, x.unitRef, x.groupCode, x.productCode), label: unitLabel(x, ctx) });
    return only(row && isUnit(row) ? row : null, () => of(rawOf(row)), async () => soonest(await unitsIn()).filter((x) => states.includes(s(x.state)) && (states[0] !== 'AVAILABLE' || states.length > 1 || x.expired !== true)).map(of));
  },
});

// ---------------------------------------------------------------- requests
const URGENCY: Record<string, Bi> = { ROUTINE: 'Routine|Courant', URGENT: 'Urgent', EMERGENCY: 'Emergency|Urgence vitale' };
const REQUEST: Record<string, [Bi, Tone, string]> = {
  REQUESTED: ['New|Nouvelle', 'warn', 'New'], ACKNOWLEDGED: ['To crossmatch|Compatibilité à faire', 'info', 'Cross-match'], CROSSMATCHED: ['Crossmatched|Compatibilité faite', 'info', 'Cross-match'], RESERVED: ['Ready|Prête', 'ok', 'Ready'],
  ISSUED: ['Issued|Délivrée', 'plain', ''], CLOSED: ['Closed|Close', 'plain', ''], CANCELLED: ['Cancelled|Annulée', 'plain', ''], REFUSED: ['Refused|Refusée', 'bad', ''],
};
const OPEN = ['REQUESTED', 'ACKNOWLEDGED', 'CROSSMATCHED', 'RESERVED'];
const requests = () => get('requests', { limit: 100 });
async function requestRows(xs: R[], ctx: Ctx): Promise<WireRow[]> {
  const name = await patientNames(xs.map((x) => x.patientRef), ctx.lang);
  return xs.map((x) => {
    const st = REQUEST[s(x.status)] ?? REQUEST.REQUESTED;
    return {
      id: s(x.requestId), title: name(x.patientRef), sub: join(DEAD(x, ctx), `${n(x.units)} × ${say(label(PRODUCT, x.product), ctx.lang)}`, say(label(URGENCY, x.urgency), ctx.lang), when(x.requiredBy, ctx.lang)),
      urgent: ['EMERGENCY', 'URGENT'].includes(s(x.urgency)) && OPEN.includes(s(x.status)),
      status: s(x.urgency) === 'EMERGENCY' && s(x.status) === 'REQUESTED' ? { label: 'Emergency|Urgence vitale', tone: 'bad' } : { label: st[0], tone: st[1] }, tags: st[2] ? [st[2]] : [],
      facts: [
        ['Product|Produit', say(label(PRODUCT, x.product), ctx.lang)], ['Units asked|Poches demandées', n(x.units)], ['Haemoglobin, g/dL|Hémoglobine, g/dL', s(x.haemoglobin)], ['Why|Motif', s(x.indication)], ['Needed by|Pour le', when(x.requiredBy, ctx.lang)],
        ['Asked|Demandé', when(x.createdAt, ctx.lang)], ['Reason for refusal|Motif du refus', s(x.refusalReason)],
      ], raw: { ...x, patientId: x.patientRef },
    };
  });
}
const isRequest = (...states: string[]) => (r: WireRow) => !isUnit(r) && states.includes(s(rawOf(r).status));
const answer = (title?: Bi): FormWire => ({
  needs: ['m15:reserve'],
  ...(title ? { title } : {}),
  fields: [
    { l: 'Request|Demande', ty: 'select', req: true, options: (ctx, row) => only(row, () => ({ value: pack(row!.id, rawOf(row).version), label: join(row!.title, row!.sub) }), async () => (await requestRows((await requests()).filter((x) => s(x.status) === 'REQUESTED'), ctx)).map((r) => ({ value: pack(r.id, rawOf(r).version), label: join(r.title, r.sub) }))) },
    { l: 'Decision|Décision', ty: 'select', req: true, o: ['Accept|Accepter', 'Refuse|Refuser'] }, { l: 'Reason|Motif', ty: 'textarea', req: true, when: (v) => v[1] === 'Refuse' },
  ],
  initial: (_, row): Values => (row ? { 0: pack(row.id, rawOf(row).version) } : {}), check: (v) => (v[1] === 'Refuse' && (v[2] ?? '').trim().length < 3 ? [REASON_CHECK] : []),
  async submit({ values: v, key }) {
    const [id, version] = unpack(v[0]), yes = v[1] === 'Accept';
    await post(`requests/${seg(id)}/decision`, { expectedVersion: Number(version), action: yes ? 'ACKNOWLEDGE' : 'REFUSE', ...(yes ? {} : { reason: v[2].slice(0, 500) }) }, key);
    return sent(yes ? 'Request accepted.|Demande acceptée.' : 'Request refused. The ward sees the reason.|Demande refusée. Le service voit le motif.');
  },
});

// ---------------------------------------------------------------- grouping and crossmatch
const inDays = (days: number) => nowTyped(new Date(Date.now() + days * 86_400_000));
const accepted = (p: PolicyRow[]) => { const c = new Set(p.filter((x) => x.kind === 'COMPATIBILITY').map((x) => s(x.crossmatchAcceptedResult)).filter(Boolean)); return c.size === 1 ? [...c][0] : 'COMPATIBLE'; };
const COMPAT: Bi[] = ['Compatible', 'Incompatible'];
/** Does the end written on the form pass the hospital's days, where the hospital only warns? */
const sampleLate = (v: Values) => offerNow().sampleAfterValidity === 'WARN' && pastValidity(hospitalDateTime(v[4] ?? ''));
const crossmatch: FormWire = { needs: ['m15:intake'],
  note: 'This is checked before the unit can be set aside. Without a unit, only the patient’s group is recorded.|Une vérification est faite avant que la poche soit réservée. Sans poche, seul le groupe du patient est enregistré.',
  fields: [
    { ...unitPick('Unit number|Numéro de poche', 'AVAILABLE'), req: false }, { l: 'Patient’s group|Groupe du patient', ty: 'select', req: true, o: GROUPS }, { l: 'Result|Résultat', ty: 'select', req: true, o: COMPAT, when: (v) => !!v[0] },
    { l: 'Blood sample number|Numéro de l’échantillon de sang', ty: 'text', req: true }, { l: 'Sample valid until|Échantillon valable jusqu’à', ty: 'datetime', req: true },
    // Later than the hospital's days: said here, and the service refuses it only where the hospital chose that (never for an emergency request).
    { l: 'Longer than this hospital’s days for a sample: why it can still be used|Au-delà des jours prévus par l’hôpital : pourquoi l’échantillon peut encore servir', ty: 'textarea', when: (v) => sampleLate(v) },
  ],
  // The hospital's setting blood_sample_validity_days; another end can be written.
  initial: async () => ({ 4: inDays((await readOffer()).sampleValidityDays) }),
  check: (v, _, row) => [...refOk(v[3]), ...(sampleLate(v) && s(rawOf(row).urgency) !== 'EMERGENCY' && (v[5] ?? '').trim().length < 3 ? ['The sample is used longer than this hospital’s days. Write why it can still be used.|L’échantillon est utilisé au-delà des jours prévus. Écrivez pourquoi il peut encore servir.'] : [])],
  async submit({ values: v, row, key, ctx }) {
    const patientRef = s(rawOf(row).patientId), [unitId] = unpack(v[0]), sampleRef = code(v[3]), validUntil = instant(v[4], ctx.lang), mine = group(v[1]), longer = (v[5] ?? '').replace(/\s+/g, ' ').trim().slice(0, 300), why = longer.length >= 3 ? { pastValidityReason: longer } : {};
    const [known, policies] = await Promise.all([listLabResults(), getPolicies()]);
    const live = known.filter((x) => x.kind === 'GROUPING' && x.patientRef === patientRef && ['RECORDED', 'VERIFIED'].includes(x.status) && Date.parse(x.validUntil) > Date.now());
    if (live.some((x) => group(x.groupCode) !== mine)) stop('Another group is already recorded for this patient. Stop and test a new sample.|Un autre groupe est déjà enregistré pour ce patient. Arrêtez et testez un nouvel échantillon.', ctx.lang);
    // The group is kept once: an entry sent again finds it and goes on to the crossmatch.
    if (!live.length) await recordLab({ kind: 'GROUPING', patientRef, groupCode: mine, sampleRef, validUntil, ...why }, stepKey(key, 1));
    if (!unitId) return sent('Group recorded. It must now be checked.|Groupe enregistré. Il doit maintenant être vérifié.');
    await recordLab({ kind: 'CROSSMATCH', patientRef, unitId, resultCode: v[2] === 'Compatible' ? accepted(policies) : 'INCOMPATIBLE', sampleRef, validUntil, ...why }, key);
    return sent('Recorded. It must now be checked.|Enregistré. Le résultat doit maintenant être vérifié.');
  },
};
/** The reviewer, or a qualified colleague: the service refuses the colleague where the hospital switched that off (blood_second_check_by_colleague). */
const CHECKER = ['m15:screen_review', 'm15:second_check'];
const secondCheck: FormWire = { needs: CHECKER,
  fields: [
    {
      l: 'Result to check|Résultat à vérifier', ty: 'select', req: true, options: async (ctx) => {
        const xs = (await listLabResults()).filter((x) => x.status === 'RECORDED'), name = await patientNames(xs.map((x) => x.patientRef), ctx.lang);
        return xs.map((x) => ({ value: pack(x.resultId, x.version, x.kind === 'GROUPING' ? x.groupCode : x.unitRef, x.kind), label: join(name(x.patientRef), say(x.kind === 'GROUPING' ? 'Blood group|Groupe sanguin' : 'Crossmatch|Compatibilité', ctx.lang), x.kind === 'GROUPING' ? '' : s(x.resultCode) === 'INCOMPATIBLE' ? 'Incompatible' : words(x.resultCode)) }));
      },
    },
    { l: 'Group you read|Groupe relu', ty: 'select', req: true, o: GROUPS, when: (v) => unpack(v[0])[3] === 'GROUPING' }, { l: 'Unit number|Numéro de poche', ty: 'text', req: true, when: (v) => unpack(v[0])[3] === 'CROSSMATCH' },
    { l: 'Result|Résultat', ty: 'select', req: true, o: ['Agrees|Concordant', 'Does not agree|Discordant'] }, { l: 'What is different|Ce qui diffère', ty: 'textarea', req: true, when: (v) => v[3] === 'Does not agree' },
  ],
  check: (v) => {
    const [, , want, kind] = unpack(v[0]);
    if (v[3] !== 'Agrees') return (v[4] ?? '').trim().length < 3 ? [REASON_CHECK] : [];
    const bad = checkedReadBack(kind, kind === 'GROUPING' ? v[1] : v[2], want);
    return bad ? [bad] : [];
  },
  async submit({ values: v, key }) {
    const [resultId, version] = unpack(v[0]), ok = v[3] === 'Agrees';
    await decideLab({ resultId, version: Number(version) }, ok ? { decision: 'VERIFY' } : { decision: 'REJECT', note: v[4] }, key);
    return sent(ok ? 'Second check done.|Double contrôle fait.' : 'Result refused. The test must be done again.|Résultat refusé. L’examen est à refaire.');
  },
};
const setAside: FormWire = { needs: ['m15:reserve'],
  title: 'Set a unit aside|Réserver une poche', submitLabel: 'Set aside|Réserver', note: 'The group and the crossmatch must be checked first.|Le groupe et la compatibilité doivent d’abord être vérifiés.', fields: [unitPick('Unit|Poche', 'AVAILABLE')],
  async submit({ values: v, row, key }) { const [unitId, version] = unpack(v[0]); await actOnUnit({ unitId, version: Number(version) }, { action: 'RESERVE', patientRef: s(rawOf(row).patientId), requestRef: s(row?.id) }, key); return sent('Unit set aside for this patient.|Poche réservée pour ce patient.'); },
};

const freeUnit: FormWire = { needs: ['m15:reserve'],
  title: 'Free this unit|Libérer cette poche', submitLabel: 'Free|Libérer', note: 'The reservation time of the hospital has passed. The unit goes back to stock and is no longer kept for this patient.|Le délai de réservation de l’hôpital est dépassé. La poche revient en stock et n’est plus gardée pour ce patient.',
  fields: [tick('The patient no longer needs this unit|Le patient n’a plus besoin de cette poche')],
  async submit({ row, key }) { await actOnUnit({ unitId: s(row?.id), version: n(rawOf(row).version) }, { action: 'RELEASE_RESERVATION' }, key); return sent('Unit back in stock.|Poche remise en stock.'); },
};

// ---------------------------------------------------------------- issue, return, reaction
const receivers = async (ctx: Ctx): Promise<Option[]> => { const [xs, name] = await Promise.all([getReceivers(), staffNames()]); return xs.filter((x) => x.receiverId !== ctx.userId).map((x) => ({ value: x.receiverId, label: join(name(x.receiverId) || say('Staff on duty|Agent de service', ctx.lang), `${say('on duty until|de service jusqu’à', ctx.lang)} ${when(x.shiftUntil, ctx.lang)}`) })); };
const issue: FormWire = { needs: ['m15:issue'],
  fields: [{ l: READ_BACK, ty: 'text', req: true }, { l: 'Collected by|Retirée par', ty: 'select', req: true, options: receivers }, { l: 'Transport box number|Numéro de la caisse de transport', ty: 'text', req: true }],
  check: (v, _, row) => [...[readBackProblem(v[0], rawOf(row).unitRef)].filter((x): x is Bi => !!x), ...refOk(v[2])],
  async submit({ values: v, row, key }) { await actOnUnit({ unitId: s(row?.id), version: n(rawOf(row).version) }, { action: 'ISSUE', receiverId: v[1], transportRef: code(v[2]) }, key); return sent('Unit issued.|Poche délivrée.'); },
};
const cameBack: FormWire = { needs: ['m15:return'],
  fields: [{ l: 'Kept cold the whole time|Restée au froid', ty: 'select', req: true, o: YES_NO }],
  async submit({ values: v, row, key }) { await actOnUnit({ unitId: s(row?.id), version: n(rawOf(row).version) }, { action: 'RETURN', conditionCode: v[0] === 'Yes' ? 'KEPT_COLD' : 'RETURNED_WARM' }, key); return sent('Return recorded. Another person decides if it can be used.|Retour enregistré. Une autre personne décide si elle peut servir.'); },
};
const storage = async (): Promise<Option[]> => (await getPolicies()).filter((p) => p.kind === 'STORAGE').map((p) => ({ value: p.label, label: words(p.label) }));
const decideReturn: FormWire = { needs: ['m15:return_review'],
  title: 'Decide on the returned unit|Décider pour la poche rapportée', submitLabel: 'Save|Enregistrer',
  fields: [{ l: 'Decision|Décision', ty: 'select', req: true, o: ['Back to stock|Remettre en stock', 'Destroy|Détruire'] }, { l: 'Fridge|Réfrigérateur', ty: 'select', req: true, options: storage, when: (v) => v[0] === 'Back to stock' }, { l: 'Reason|Motif', ty: 'textarea', req: true }],
  check: (v) => (reasonCode(v[2] ?? '') ? [] : [REASON_CHECK]),
  async submit({ values: v, row, key }) {
    const u = { unitId: s(row?.id), version: n(rawOf(row).version) }, back = v[0] === 'Back to stock';
    await actOnUnit(u, back ? { action: 'RETURN_REVIEW', disposition: 'AVAILABLE', storageCode: v[1], reasonCode: reasonCode(v[2]) } : { action: 'RETURN_REVIEW', disposition: 'DISCARD', reasonCode: reasonCode(v[2]) }, key);
    return sent(back ? 'Unit back in stock.|Poche remise en stock.' : 'Unit destroyed.|Poche détruite.');
  },
};
const SIGNS: Record<string, Bi> = {
  FEVER: 'Fever|Fièvre', CHILLS_RIGORS: 'Chills|Frissons', URTICARIA: 'Hives|Urticaire', ITCHING: 'Itching|Démangeaisons', DYSPNOEA: 'Shortness of breath|Essoufflement', HYPOTENSION: 'Low blood pressure|Tension basse', TACHYCARDIA: 'Fast heart rate|Cœur rapide',
  CHEST_PAIN: 'Chest pain|Douleur thoracique', BACK_LOIN_PAIN: 'Back pain|Douleur lombaire', HAEMOGLOBINURIA: 'Dark or red urine|Urines foncées ou rouges', NAUSEA_VOMITING: 'Nausea or vomiting|Nausées ou vomissements', OTHER: 'Other|Autre',
};
const SEVERITY: Record<string, Bi> = { NON_SEVERE: 'Not serious|Non grave', SEVERE: 'Serious|Grave', LIFE_THREATENING: 'Life-threatening|Pronostic vital engagé', DEATH: 'Death|Décès' };
const codeOf = (t: Record<string, Bi>, v: string) => Object.keys(t).find((k) => t[k].split('|')[0] === v) ?? v;
const reaction: FormWire = { needs: ['m15:monitor'],
  fields: [
    { l: 'Main sign|Signe principal', ty: 'select', req: true, o: Object.values(SIGNS) }, { l: 'Signs seen|Signes observés', ty: 'textarea', req: true }, { l: 'How serious|Gravité', ty: 'select', req: true, o: Object.values(SEVERITY) },
    { l: 'Started at|Début', ty: 'datetime', req: true }, { l: 'Transfusion stopped|Transfusion arrêtée', ty: 'select', req: true, o: YES_NO },
  ],
  initial: () => ({ 3: nowTyped() }), check: (v) => [...notFuture(v[3] ?? ''), ...((v[1] ?? '').length > 500 ? ['Keep it under 500 letters.|Restez sous 500 lettres.'] : [])],
  async submit({ values: v, row, key, ctx }) {
    await act(s(row?.id), n(rawOf(row).version), { action: 'REPORT_REACTION', reaction: { category: 'NOT_YET_KNOWN', severity: codeOf(SEVERITY, v[2]), signs: [codeOf(SIGNS, v[0])], onsetAt: instant(v[3], ctx.lang), transfusionStopped: v[4] === 'Yes', note: v[1] } }, key);
    return sent('Reaction recorded. Call the doctor now.|Réaction enregistrée. Appelez le médecin maintenant.');
  },
};
const CAUSE: Record<string, Bi> = { DEFINITE: 'Certainly the transfusion|Certainement la transfusion', PROBABLE: 'Probably|Probablement', POSSIBLE: 'Possibly|Possiblement', UNLIKELY: 'Unlikely|Peu probable', EXCLUDED: 'Not the transfusion|Pas la transfusion', NOT_ASSESSABLE: 'Cannot be told|Impossible à dire' };
const investigate = (title?: Bi): FormWire => ({
  needs: ['m15:reaction_review'],
  ...(title ? { title } : {}),
  fields: [
    { l: 'Reaction|Réaction', ty: 'select', req: true, options: (ctx, row) => only(row, () => ({ value: pack(rawOf(row).unitId, rawOf(row).version), label: join(row!.title, row!.sub) }), async () => { const xs = await get('open-reactions'), name = await patientNames(xs.map((x) => x.patientRef), ctx.lang); return xs.map((x) => ({ value: pack(x.unitId, x.version), label: join(name(x.patientRef), s(x.unitRef)) })); }) },
    { l: 'What was checked|Ce qui a été vérifié', ty: 'textarea', req: true }, { l: 'Was it the transfusion|Est-ce la transfusion', ty: 'select', req: true, o: Object.values(CAUSE) }, { l: 'Conclusion', ty: 'textarea', req: true },
  ],
  initial: (_, row): Values => (row ? { 0: pack(rawOf(row).unitId, rawOf(row).version) } : {}), check: (v) => (join(v[1] ?? '', v[3] ?? '').length > 500 ? ['Keep both texts under 500 letters together.|Restez sous 500 lettres pour les deux textes.'] : []),
  async submit({ values: v, key }) {
    const [id, version] = unpack(v[0]);
    await act(id, Number(version), { action: 'REVIEW_REACTION', review: { imputability: codeOf(CAUSE, v[2]), category: null, severity: null, note: join(v[1], v[3]) } }, key);
    return sent('Review recorded. The reaction is closed.|Enquête enregistrée. La réaction est close.');
  },
});

// ---------------------------------------------------------------- units
/** The hospital's own screening rules for a product: which code of each test means "good". */
const TESTS: [string, RegExp][] = [['HIV', /HIV|VIH/], ['HBSAG', /HBS|HBV|HEP.*B/], ['HCV', /HCV|HEP.*C/], ['SYPHILIS', /SYPH|TPHA|VDRL|RPR/]];
export function screeningCodes(policies: PolicyRow[], product: string, required: readonly Named[] = START_TESTS): { test: string; good: string }[] {
  const rules = policies.filter((p) => p.kind === 'SCREENING').map((p) => /^(\S+) · (.+) = (\S+)$/.exec(p.label)).filter((m): m is RegExpExecArray => !!m && m[1] === product);
  return required.map(({ code: test }) => {
    const like = TESTS.find(([k]) => k === test)?.[1], r = rules.find((m) => m[2] === test) ?? (like && rules.find((m) => like.test(m[2])));
    return { test: r?.[2] ?? test, good: r?.[3] ?? 'NEGATIVE' };
  });
}
const badOf = (good: string) => (/^NON[-_ ]?REACTIVE$/.test(good) ? 'REACTIVE' : 'POSITIVE');
const NEG: Bi[] = ['Negative|Négatif', 'Positive|Positif'];
const GROUP_FIELD: WireField = { l: 'Blood group|Groupe', ty: 'select', req: true, o: GROUPS };
/** One question for each test the hospital requires (blood_screening_tests_required). An answer carries its own test, so it can never be sent for another. */
const testFields = (tests: readonly Named[]): WireField[] => [GROUP_FIELD, ...tests.map((t): WireField => ({
  l: t.en === t.fr ? t.en : `${t.en}|${t.fr}`, ty: 'select', req: true, options: async (ctx) => NEG.map((o) => ({ value: pack(t.code, o.split('|')[0]), label: say(o, ctx.lang) })),
}))];
const testUnit: FormWire = { needs: ['m15:intake'],
  note: 'Another person approves the unit after this.|Une autre personne valide ensuite la poche.',
  fields: testFields(START_TESTS), fieldsRead: async () => testFields(await readRequiredTests()),
  check: (v, _, row) => (group(v[0]) === group(rawOf(row).groupCode) ? [] : ['This is not the group written for the unit. Hold the unit and test it again.|Ce n’est pas le groupe inscrit pour la poche. Mettez-la en attente et refaites le test.']),
  async submit({ values: v, row, key }) {
    const answers = Object.keys(v).filter((i) => i !== '0' && v[i]).map((i) => { const [test, found] = unpack(v[i]); return found ? { test, found } : { test: START_TESTS[Number(i) - 1].code, found: v[i] }; });
    const codes = screeningCodes(await getPolicies(), s(rawOf(row).productCode), answers.map((a) => ({ code: a.test, en: a.test, fr: a.test })));
    await act(s(row?.id), n(rawOf(row).version), { action: 'RECORD_SCREENING', results: codes.map((c, i) => ({ testCode: c.test, resultCode: answers[i].found === 'Negative' ? c.good : badOf(c.good) })) }, key);
    return sent(answers.some((a) => a.found !== 'Negative') ? 'Results recorded. Do not use this unit.|Résultats enregistrés. N’utilisez pas cette poche.' : 'Results recorded. Another person now approves the unit.|Résultats enregistrés. Une autre personne valide la poche.');
  },
};
const approve: FormWire = { needs: CHECKER,
  title: 'Approve the unit|Valider la poche', submitLabel: 'Approve|Valider', note: 'A unit with a positive result is held by itself.|Une poche avec un résultat positif est mise en attente automatiquement.',
  fields: [tick('I checked the group and the test results|J’ai vérifié le groupe et les résultats'), { l: 'Fridge|Réfrigérateur', ty: 'select', req: true, options: storage, hint: 'No choice here: the hospital has not listed its blood fridges yet. The head of the blood bank does it on a computer.|Aucun choix ici : l’hôpital n’a pas encore inscrit ses réfrigérateurs à sang. Le responsable de la banque de sang le fait sur un ordinateur.' }],
  async submit({ values: v, row, key }) {
    const u = await act(s(row?.id), n(rawOf(row).version), { action: 'SCREEN_REVIEW', storageCode: v[1] }, key);
    return sent(s(u.state) === 'QUARANTINED' ? 'A result is not good: the unit is held.|Un résultat n’est pas conforme : la poche est mise en attente.' : 'Unit approved. It is in stock.|Poche validée. Elle est en stock.');
  },
};
const DESTROY: Record<string, string> = { Expired: 'EXPIRED', 'Broken or leaking': 'BROKEN', Damaged: 'BROKEN', 'Cold chain broken': 'RETURNED_WARM', 'Positive screening': 'SCREENING_POSITIVE' };
const DISCARDABLE = ['RECEIVED', 'QUARANTINED', 'AVAILABLE', 'RETURNED'];
const WITNESS = tick('A witness is here and signs the discard register|Un témoin est présent et signe le registre des destructions');
const discardRow: FormWire = { needs: ['m15:discard'],
  fields: [{ l: 'Reason|Motif', ty: 'select', req: true, o: ['Expired|Périmée', 'Broken or leaking|Cassée ou fuite', 'Cold chain broken|Chaîne du froid rompue'] }, { l: READ_BACK, ty: 'text', req: true }, WITNESS],
  check: (v, _, row) => [readBackProblem(v[1], rawOf(row).unitRef)].filter((x): x is Bi => !!x),
  async submit({ values: v, row, key }) { await act(s(row?.id), n(rawOf(row).version), { action: 'DISCARD', reasonCode: DESTROY[v[0]] }, key); return sent('Unit destroyed.|Poche détruite.'); },
};
const discardPage: FormWire = { needs: ['m15:discard'],
  fields: [unitPick('Unit number|Numéro de poche', ...DISCARDABLE), { l: 'Reason|Motif', ty: 'select', req: true, o: ['Expired|Périmée', 'Positive screening|Dépistage positif', 'Cold chain broken|Chaîne du froid rompue', 'Damaged|Endommagée'] }, { l: READ_BACK, ty: 'text', req: true }, WITNESS],
  check: (v) => [readBackProblem(v[2], unpack(v[0])[2])].filter((x): x is Bi => !!x),
  async submit({ values: v, key }) { const [id, version] = unpack(v[0]); await act(id, Number(version), { action: 'DISCARD', reasonCode: DESTROY[v[1]] }, key); return sent('Unit destroyed.|Poche détruite.'); },
};
const hold = (title?: Bi): FormWire => ({
  needs: ['m15:screen_review'],
  ...(title ? { title } : {}), fields: [unitPick('Unit number|Numéro de poche', 'AVAILABLE', 'RECEIVED'), { l: 'Why|Motif', ty: 'textarea', req: true }],
  initial: (_, row): Values => (row ? { 0: pack(rawOf(row).unitId, rawOf(row).version, rawOf(row).unitRef, rawOf(row).groupCode, rawOf(row).productCode) } : {}), check: (v) => (reasonCode(v[1] ?? '') ? [] : [REASON_CHECK]),
  async submit({ values: v, key }) { const [id, version] = unpack(v[0]); await act(id, Number(version), { action: 'QUARANTINE', reasonCode: reasonCode(v[1]) }, key); return sent('Unit held. Nobody can use it.|Poche mise en attente. Personne ne peut l’utiliser.'); },
});
const receive: FormWire = { needs: ['m15:intake'],
  note: 'The unit is tested and approved before it can be used.|La poche est testée et validée avant de pouvoir servir.',
  fields: [
    { l: 'Unit number|Numéro de poche', ty: 'text', req: true }, { l: 'Product|Produit', ty: 'select', req: true, o: PRODUCTS }, { l: 'Group|Groupe', ty: 'select', req: true, o: GROUPS }, { l: 'Came from|Provenance', ty: 'text' }, { l: 'Expires|Péremption', ty: 'date', req: true },
  ],
  check: (v) => [...refOk(v[0]), ...(v[3]?.trim() ? refOk(v[3]) : []), ...(Date.parse(hospitalInstant(v[4] ?? '', '23:59') ?? '') < Date.now() ? ['This unit has expired: do not receive it.|Cette poche est périmée : ne la réceptionnez pas.'] : [])],
  async submit({ values: v, key }) {
    await post('units', { unitRef: code(v[0]), productCode: productCode(v[1]), groupCode: group(v[2]), ...(v[3]?.trim() ? { originRef: code(v[3]) } : {}), expiresAt: hospitalInstant(v[4], '23:59') }, key);
    return sent('Unit received. Test it now.|Poche réceptionnée. Testez-la maintenant.');
  },
};

// ---------------------------------------------------------------- donors
const DONOR: Record<string, [Bi, Tone]> = { REGISTERED: ['To decide|À décider', 'warn'], ELIGIBLE: ['Can give|Peut donner', 'ok'], COLLECTED: ['Gave blood|Don fait', 'plain'], DEFERRED: ['Deferred|Ajourné', 'bad'] };
const donors = (q: Record<string, string> = {}) => get('donors', { limit: 100, ...q });
const donorRows = (xs: R[], ctx: Ctx): WireRow[] => xs.map((x) => {
  const st = DONOR[s(x.status)] ?? DONOR.REGISTERED;
  return {
    id: s(x.donorId), title: s(x.name), sub: join(say('Donor|Donneur', ctx.lang), s(x.donorRef), `${s(x.haemoglobinGdl)} g/dL`), status: { label: st[0], tone: st[1] },
    facts: [
      ['Donor code|Code donneur', s(x.donorRef)], ['Sex|Sexe', showSex(s(x.sex), ctx.lang)], ['Age|Âge', s(x.ageYears)], ['Telephone|Téléphone', s(x.telephone)], ['Haemoglobin, g/dL|Hémoglobine, g/dL', s(x.haemoglobinGdl)], ['Health questions|Questionnaire', s(x.screeningAnswers)],
      ['Bag number|Numéro de poche', s(x.bagRef)], ['Why deferred|Motif d’ajournement', s(x.deferralReason)], ['Registered|Inscrit', when(x.createdAt, ctx.lang)],
    ], raw: x,
  };
});
const donorStep = (id: string, version: number, action: string, more: R, key: string) => post(`donors/${seg(id)}/step`, { expectedVersion: version, action, ...more }, key);
/** The number as the phone dials it; '' when there is none to dial. */
const dialled = (r: WireRow | null) => { const t = s(rawOf(r).telephone).replace(/[^+\d]/g, ''); return rawOf(r).donorId && /\d/.test(t) ? t : ''; };
/** Opens the phone's own dialler with the number; the person starts the call. The hospital's system keeps no note of it. */
const callDonor = { needs: ['m15:read'], kind: 'open' as const, href: (row: WireRow | null) => `tel:${dialled(row)}`, when: (r: WireRow) => !!dialled(r) };
const isDonor = (...states: string[]) => (r: WireRow) => !!rawOf(r).donorId && states.includes(s(rawOf(r).status));
const donorPick = (state: string): WireField => ({
  l: 'Donor|Donneur', ty: 'select', req: true,
  options: (_, row) => only(row && rawOf(row).donorId ? row : null, () => ({ value: pack(row!.id, rawOf(row).version, rawOf(row).donorRef), label: row!.title }), async () => (await donors({ status: state })).map((x) => ({ value: pack(x.donorId, x.version, x.donorRef), label: join(s(x.name), s(x.donorRef)) }))),
});
const BAG = /^[A-Za-z0-9_.:/-]{2,40}$/;
const bagOk = (v: string): Bi[] => (BAG.test(code(v ?? '')) ? [] : ['Write the bag number with letters, digits and dashes.|Écrivez le numéro de poche avec des lettres, des chiffres et des tirets.']);
const PASSED = (v: Values) => v[6] === 'Passed and signed';
const donation: FormWire = { needs: ['m15:intake'],
  fields: [
    { l: 'Donor’s name|Nom du donneur', ty: 'text', req: true }, { l: 'Sex|Sexe', ty: 'select', req: true, o: ['Female|Féminin', 'Male|Masculin'] }, { l: 'Age|Âge', ty: 'number', req: true }, { l: 'Telephone|Téléphone', ty: 'tel' }, { l: 'Weight (kg)|Poids (kg)', ty: 'number', req: true },
    { l: 'Haemoglobin (g/dL)|Hémoglobine (g/dL)', ty: 'number', req: true }, { l: 'Health questions and consent|Questionnaire et consentement', ty: 'select', req: true, o: ['Passed and signed|Conforme et signé', 'Not passed|Non conforme'] },
    { l: 'Bag number|Numéro de poche', ty: 'text', req: true, when: PASSED }, { l: 'Reason|Motif', ty: 'textarea', req: true, when: (v) => v[6] === 'Not passed' },
  ],
  check: (v) => {
    const hb = num(v[5] ?? ''), age = Number(digits(v[2] ?? ''));
    return [
      ...((v[0] ?? '').trim().length < 2 ? ['Write the donor’s name.|Écrivez le nom du donneur.'] : []), ...(whole(v[2] ?? '') && age >= 1 && age <= 120 ? [] : ['Write the age in years.|Écrivez l’âge en années.']), ...(v[3]?.trim() && !/^[+0-9 ()-]{6,32}$/.test(v[3].trim()) ? ['Check the telephone number.|Vérifiez le numéro de téléphone.'] : []),
      ...((num(v[4] ?? '') ?? 0) <= 0 ? ['Write the weight as a number.|Écrivez le poids en chiffres.'] : []), ...(hb === null || hb < 0 || hb > 30 ? ['Haemoglobin is between 0 and 30 g/dL.|L’hémoglobine est entre 0 et 30 g/dL.'] : []), ...(PASSED(v) ? bagOk(v[7]) : v[6] === 'Not passed' && (v[8] ?? '').trim().length < 3 ? [REASON_CHECK] : []),
    ];
  },
  async submit({ values: v, key, ctx }) {
    const ok = PASSED(v), answers = say(ok ? 'Health questions and consent passed and signed|Questionnaire et consentement conformes et signés' : 'Health questions not passed|Questionnaire non conforme', ctx.lang);
    // Registering again with the same key gives the donor back as they stand now, so each step below is done once.
    let d = await post('donors', { name: v[0].trim(), sex: v[1] === 'Male' ? 'MALE' : 'FEMALE', ageYears: Number(digits(v[2])), ...(v[3]?.trim() ? { telephone: v[3].trim() } : {}), screeningAnswers: `${answers}. ${say('Weight|Poids', ctx.lang)} ${digits(v[4])} kg.`, haemoglobinGdl: num(v[5]) }, key);
    const id = s(d.donorId);
    if (!ok) { if (s(d.status) === 'REGISTERED') await donorStep(id, n(d.version), 'DEFER', { reason: v[8].slice(0, 500) }, stepKey(key, 1)); return sent('Donor deferred. No blood was taken.|Donneur ajourné. Aucun prélèvement.'); }
    try {
      if (s(d.status) === 'REGISTERED') d = await donorStep(id, n(d.version), 'ELIGIBLE', {}, stepKey(key, 1));
      if (s(d.status) === 'ELIGIBLE') d = await donorStep(id, n(d.version), 'COLLECT', { bagRef: code(v[7]) }, stepKey(key, 2));
    } catch (e) {
      const c = status(e);
      if (c < 400 || c >= 500) throw e;
      // The donor is on record already: say so plainly, so nobody writes them a second time.
      return sent('The donor is registered, but the donation was refused: check age, haemoglobin and bag number. Finish on “Donors, reactions and discards”.|Le donneur est inscrit, mais le don a été refusé : vérifiez l’âge, l’hémoglobine et le numéro de poche. Terminez dans « Donneurs, réactions et destructions ».');
    }
    return sent('Donation recorded. Now receive the bag in “Unit inventory”.|Don enregistré. Réceptionnez maintenant la poche dans « Stock de poches ».');
  },
};
/** Laboratory desk: an accepted donor's bag is recorded, then received as a unit to test. */
const labDonation: FormWire = { needs: ['m15:intake'],
  fields: [donorPick('ELIGIBLE'), { l: 'Bag number|Numéro de poche', ty: 'text', req: true }, { l: 'Group|Groupe', ty: 'select', req: true, o: GROUPS }, { l: 'Collected at|Prélevé à', ty: 'datetime', req: true }],
  initial: () => ({ 3: nowTyped() }), check: (v) => [...bagOk(v[1]), ...notFuture(v[3] ?? '')],
  async submit({ values: v, key, ctx }) {
    const [id, version, ref] = unpack(v[0]);
    await donorStep(id, Number(version), 'COLLECT', { bagRef: code(v[1]) }, key);
    try { await post('units', { unitRef: code(v[1]), productCode: 'WHOLE_BLOOD', groupCode: group(v[2]), originRef: ref, collectedAt: instant(v[3], ctx.lang) }, stepKey(key, 1)); } catch (e) {
      const c = status(e);
      if (c < 400 || c >= 500) throw e;
      return sent('Donation recorded. The bag is not in stock yet: the blood bank must receive it.|Don enregistré. La poche n’est pas encore en stock : la banque de sang doit la réceptionner.');
    }
    return sent('Donation recorded. The bag waits to be tested.|Don enregistré. La poche attend les tests.');
  },
};
const takeDonation: FormWire = { needs: ['m15:intake'],
  title: 'Take the donation|Faire le prélèvement', submitLabel: 'Save|Enregistrer', fields: [{ l: 'Bag number|Numéro de poche', ty: 'text', req: true }], check: (v) => bagOk(v[0]),
  async submit({ values: v, row, key }) { await donorStep(s(row?.id), n(rawOf(row).version), 'COLLECT', { bagRef: code(v[0]) }, key); return sent('Donation recorded.|Don enregistré.'); },
};
const eligibility = (title?: Bi): FormWire => ({
  needs: ['m15:intake'],
  ...(title ? { title } : {}), note: 'The hospital’s limits for age and haemoglobin are checked when you save.|Les limites d’âge et d’hémoglobine de l’hôpital sont vérifiées à l’enregistrement.',
  fields: [donorPick('REGISTERED'), { l: 'Result|Résultat', ty: 'select', req: true, o: ['Eligible|Apte', 'Deferred|Ajourné'] }, { l: 'Reason|Motif', ty: 'textarea', req: true, when: (v) => v[1] === 'Deferred' }],
  initial: (_, row): Values => (row ? { 0: pack(row.id, rawOf(row).version, rawOf(row).donorRef) } : {}), check: (v) => (v[1] === 'Deferred' && (v[2] ?? '').trim().length < 3 ? [REASON_CHECK] : []),
  async submit({ values: v, key }) {
    const [id, version] = unpack(v[0]), ok = v[1] === 'Eligible';
    await donorStep(id, Number(version), ok ? 'ELIGIBLE' : 'DEFER', ok ? {} : { reason: v[2].slice(0, 500) }, key);
    return sent(ok ? 'The donor can give blood.|Le donneur peut donner son sang.' : 'Donor deferred.|Donneur ajourné.');
  },
});

// ---------------------------------------------------------------- documents
const slip: DocWire = { needs: ['m15:read'],
  kind: 'doc',
  async load(ctx, row) {
    const x = rawOf(row), r = resv(x), [name, staff] = await Promise.all([patientNames([x.patientId], ctx.lang), staffNames()]), out = ['ISSUED', 'ADMINISTERED'].includes(s(x.state));
    return {
      number: s(x.unitRef),
      facts: [
        ['Patient', x.patientId ? name(x.patientId) : ''], ['Unit number|Numéro de poche', s(x.unitRef)], ['Group|Groupe', s(x.groupCode)], ['Product|Produit', x.unitId ? say(label(PRODUCT, x.productCode), ctx.lang) : ''], ['Expires|Péremption', when(x.expiresAt, ctx.lang)],
        ['Issued|Délivrée', when(r.issuedAt, ctx.lang)], ['Collected by|Retirée par', staff(r.issueReceiver)],
      ],
      text: out ? [] : [say('This unit has not been issued.|Cette poche n’a pas été délivrée.', ctx.lang)],
    };
  },
};
const register = (head: Bi[], states: string[] | null, line: (r: WireRow, ctx: Ctx) => string[]): DocWire => ({
  needs: ['m15:read'],
  kind: 'doc',
  async load(ctx) { const xs = states ? (await Promise.all(states.map((k) => unitsIn(k)))).flat() : await unitsIn(), rows = await unitRows(xs, ctx); return { head, lines: rows.map((r) => line(r, ctx)), totals: [['Units|Poches', String(rows.length)]] }; },
});
const base = (r: WireRow, ctx: Ctx) => { const x = rawOf(r); return [s(x.unitRef), s(x.groupCode), say(label(PRODUCT, x.productCode), ctx.lang)]; };
const BASE: Bi[] = ['Unit number|Numéro de poche', 'Group|Groupe', 'Product|Produit'];

const EMPTY: Bi = 'No blood unit in the bank.|Aucune poche dans la banque.';
const unitList = { load: async (ctx: Ctx) => unitRows(soonest(await unitsIn()), ctx), empty: EMPTY };
/** Steps of a unit that the drawing has no button for, offered only in the state they belong to. */
const unitSteps = {
  'Free this unit|Libérer cette poche': { ...freeUnit, when: (r: WireRow) => isUnit(r) && holdEnded(rawOf(r)) },
  'Approve the unit|Valider la poche': { ...approve, when: (r: WireRow) => inState('RECEIVED')(r) && n(rawOf(r).screeningResults) > 0 },
  'Decide on the returned unit|Décider pour la poche rapportée': { ...decideReturn, when: inState('RETURNED') },
};
const crossmatchPage: ScreenMap[string] = {
  needs: ['m15:read'],
  list: {
    async load(ctx) {
      const [rq, un] = await Promise.all([requests(), unitsIn()]);
      const [a, b] = await Promise.all([requestRows(rq.filter((x) => OPEN.includes(s(x.status))), ctx), unitRows(un.filter((x) => ['RESERVED', 'ISSUED', 'ADMINISTERED', 'RETURNED'].includes(s(x.state))), ctx)]);
      return [...a, ...b];
    }, empty: 'No blood request and no unit set aside.|Aucune demande de sang ni poche réservée.',
  },
  rowActions: {
    ...NO_PROFILE, 'Record crossmatch': { ...crossmatch, when: isRequest(...OPEN) }, 'Set a unit aside|Réserver une poche': { ...setAside, when: isRequest(...OPEN) }, 'Issue the unit|Délivrer la poche': { ...issue, title: 'Issue the unit|Délivrer la poche', when: inState('RESERVED') }, 'Unit came back unused|Poche rapportée': { ...cameBack, title: 'Unit came back unused|Poche rapportée', when: inState('ISSUED') }, 'Free this unit|Libérer cette poche': unitSteps['Free this unit|Libérer cette poche'],
    'Report a reaction|Signaler une réaction': { ...reaction, title: 'Report a reaction|Signaler une réaction', when: (r) => inState('ADMINISTERED')(r) && resv(rawOf(r)).reactionOpen !== true }, 'Blood issue slip': { ...slip, when: isUnit }, 'Decide on the returned unit|Décider pour la poche rapportée': unitSteps['Decide on the returned unit|Décider pour la poche rapportée'],
  },
};

export const BLOOD: ScreenMap = {
  'bloodbank:w-blood-bank': { needs: ['m15:read'], list: unitList, rowActions: { 'Blood issue slip': slip, ...unitSteps } },
  'lab:w-blood-bank': { needs: ['m15:read'], list: unitList, rowActions: { 'Blood issue slip': slip, 'Record donation': labDonation, 'Issue a unit': { ...issue, when: inState('RESERVED') }, ...unitSteps } },
  'w-grouping-and-crossmatch': crossmatchPage,
  'w-donors-and-units': { needs: ['m15:read'],
    list: {
      async load(ctx) { const [un, dn] = await Promise.all([unitsIn(), donors()]); 
        // The drawing's tabs here carry sample counts ("Available · 2"), so no tab is offered; each line shows its state.
        return [...(await unitRows(soonest(un), ctx)).map((r) => ({ ...r, tags: undefined })), ...donorRows(dn, ctx)];
      }, empty: 'No unit and no donor yet.|Aucune poche ni donneur pour l’instant.',
    },
    actions: { 'Record a donation': donation },
    rowActions: {
      'Test the unit': { ...testUnit, when: (r) => inState('RECEIVED')(r) && n(rawOf(r).screeningResults) === 0 }, 'Discard the unit': { ...discardRow, when: inState(...DISCARDABLE) }, 'Call a donor': callDonor, 'Blood issue slip': { ...slip, when: isUnit },
      'Decide if this donor can give|Décider si ce donneur peut donner': { ...eligibility('Donor eligibility|Aptitude du donneur'), when: isDonor('REGISTERED') }, 'Take the donation|Faire le prélèvement': { ...takeDonation, when: isDonor('ELIGIBLE') }, ...unitSteps,
    },
  },
  'w-bb-requests': { needs: ['m15:read'],
    list: { load: async (ctx) => requestRows((await requests()).filter((x) => [...OPEN, 'ISSUED'].includes(s(x.status))), ctx), empty: 'No blood request.|Aucune demande de sang.' },
    actions: { 'Accept or refuse': answer(), 'Second check': secondCheck },
    rowActions: {
      'Answer this request|Répondre à cette demande': { ...answer('Accept or refuse|Accepter ou refuser'), when: isRequest('REQUESTED') }, 'Record crossmatch|Noter la compatibilité': { ...crossmatch, title: 'Record crossmatch|Noter la compatibilité', when: isRequest(...OPEN) },
      'Set a unit aside|Réserver une poche': { ...setAside, when: isRequest(...OPEN) },
    },
  },
  'w-bb-units': { needs: ['m15:read'],
    list: unitList, actions: { 'Receive a unit': receive, 'Hold a unit': hold(), 'Print unit register': register([...BASE, 'State|État', 'Expires|Péremption'], null, (r, ctx) => [...base(r, ctx), say(UNIT[s(rawOf(r).state)]?.[0] ?? '', ctx.lang), when(rawOf(r).expiresAt, ctx.lang)]) },
    rowActions: { 'Hold this unit|Mettre en attente': { ...hold('Hold a unit|Mettre une poche en attente'), when: inState('AVAILABLE', 'RECEIVED') }, 'Test this unit|Tester cette poche': { ...testUnit, title: 'Test the unit|Tester la poche', when: (r) => inState('RECEIVED')(r) && n(rawOf(r).screeningResults) === 0 }, ...unitSteps },
  },
  'w-bb-safety': { needs: ['m15:read'],
    list: {
      async load(ctx) {
        const [rx, dn, gone] = await Promise.all([get('open-reactions'), donors(), unitsIn('DISCARDED')]), [name, un] = await Promise.all([patientNames(rx.map((x) => x.patientRef), ctx.lang), unitRows(gone, ctx)]);
        return [
          ...rx.map((x): WireRow => ({
            id: `reaction:${s(x.unitId)}`, title: name(x.patientRef), sub: join(s(x.unitRef), say(label(SEVERITY, x.severity), ctx.lang), when(x.onsetAt, ctx.lang)), status: { label: 'Reaction to review|Réaction à examiner', tone: 'bad' },
            facts: [['Unit number|Numéro de poche', s(x.unitRef)], ['How serious|Gravité', say(label(SEVERITY, x.severity), ctx.lang)], ['Transfusion stopped|Transfusion arrêtée', say(x.transfusionStopped === true ? 'Yes|Oui' : 'No|Non', ctx.lang)], ['Reported|Signalée', when(x.reportedAt, ctx.lang)]], raw: { ...x, isReaction: true, patientId: x.patientRef },
          })),
          ...donorRows(dn, ctx), ...un,
        ];
      }, empty: 'No donor, reaction or discard yet.|Aucun donneur, réaction ou destruction.',
    },
    actions: {
      'Investigate a reaction': investigate(), 'Record a discard': discardPage, 'Donor eligibility': eligibility(),
      'Print issue register': register([...BASE, 'Patient', 'Issued|Délivrée'], ['ISSUED', 'ADMINISTERED'], (r, ctx) => { const x = rawOf(r), who = r.facts?.find((f) => f[0] === 'Patient')?.[1]; return [...base(r, ctx), s(who), when(resv(x).issuedAt, ctx.lang)]; }),
      'Print discard register': register([...BASE, 'Expires|Péremption', 'Witness|Témoin'], ['DISCARDED'], (r, ctx) => [...base(r, ctx), when(rawOf(r).expiresAt, ctx.lang), '']),
    },
    rowActions: {
      'Investigate this reaction|Enquêter sur cette réaction': { ...investigate('Investigate a reaction|Enquêter sur une réaction'), when: (r) => rawOf(r).isReaction === true }, 'Decide if this donor can give|Décider si ce donneur peut donner': { ...eligibility('Donor eligibility|Aptitude du donneur'), when: isDonor('REGISTERED') },
      'Take the donation|Faire le prélèvement': { ...takeDonation, when: isDonor('ELIGIBLE') },
    },
  },
};

/** Only the second person approves units and checks results: nobody else is told that such work waits for them. */
const mayCheck = async () => { const held = tokenPermissions(await getToken().catch(() => null)) ?? heldBy(getSession()); return CHECKER.some((p) => held.includes(p)); };
const lines: Parameters<typeof home>[0] = [
  async () => [{ label: 'Reactions to review|Réactions à examiner', count: (await get('open-reactions')).length, screen: 'w-bb-safety', tone: 'bad' }],
  async () => [{ label: 'New blood requests|Nouvelles demandes de sang', count: (await requests()).filter((x) => s(x.status) === 'REQUESTED').length, screen: 'w-bb-requests', tone: 'warn' }],
  async () => { const xs = await unitsIn(); return [{ label: 'Units to test|Poches à tester', count: xs.filter(toTest).length, screen: 'w-donors-and-units', tone: 'warn' }, { label: 'Units to approve|Poches à valider', count: await mayCheck() ? xs.filter((x) => s(x.state) === 'RECEIVED' && !toTest(x)).length : 0, screen: 'w-bb-units', tone: 'warn' }, { label: 'Units that expire soon|Poches bientôt périmées', count: xs.filter((x) => s(x.state) === 'AVAILABLE' && x.expiringSoon === true).length, screen: 'w-bb-units', tone: 'warn' }]; },
];
const toCheck: (typeof lines)[number] = async () => [{ label: 'Results to check|Résultats à vérifier', count: (await listLabResults()).filter((x) => x.status === 'RECORDED').length, screen: 'w-bb-requests', tone: 'info' }];
export const bloodHome: HomeWire = async (ctx) => home(await mayCheck() ? [...lines, toCheck] : lines)(ctx);
