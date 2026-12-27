/**
 * Insurance office: cover checks, permission requests, claims, answers, appeals, payers. These pages write the hospital's drawn insurance
 * registers (InsuranceRegisterApi): a record is made once and then only moves along fixed steps. Nothing is sent to an insurer automatically.
 */
import { mx } from '../../../medicuria/gateway';
import type { Ctx, DocData, FormWire, HomeWire, Option, Outcome, ScreenMap, Tone, WireField, WireRow } from '../types';
import { hospitalToday, isoDate, join, num, showDate, showDateTime } from '../util';
import { utcTime } from '../shared/office';
import { NO_PROFILE, PATIENT, amount, choiceList, codeWords, currency, explain, hospitalChoices, money, n, nameOf, onePatient, people, rawOf, readable, refuse, rowsOf, s, say, seg, short, type Rec } from './kit';
import { REMITTANCE } from './print';
import { unreadIn } from '../unread';

const done = (message: string): Outcome => ({ kind: 'sent', message });
type Screen = 'eligibility' | 'preauth' | 'tracking' | 'claims' | 'submissions' | 'appeals';
/** The register writes its times without a zone ("2026-12-23 23:30:00.1"); they are UTC, as everywhere else. */
const register = async (screen: Screen) => rowsOf(await mx.get('insurance', `insurance/registers/${screen}`, { limit: 100 })).map((c) => ({ ...c, created_at: utcTime(s(c.created_at)) }) as typeof c);
const post = async (ctx: Ctx, path: string, body: Rec, key: string): Promise<Rec> => { try { return await mx.command<Rec>('insurance', 'POST', `insurance/${path}`, body, key); } catch (e) { return explain(e, ctx.lang); } };
type Extra = { patientRef?: string; amountMinor?: number; currency?: string };
/** A new record. Its written fields are what the register shows, so an amount is written in words too. */
const create = (ctx: Ctx, screen: Screen, fields: Record<string, string>, extra: Extra, key: string) => post(ctx, 'registers/cases', { screen, fields, ...extra }, key);
const step = (ctx: Ctx, c: Rec, name: string, note: string | undefined, key: string) => post(ctx, `registers/cases/${seg(s(c.id))}/step`, { expectedVersion: c.version, step: name, ...(note?.trim() ? { note: note.trim().slice(0, 500) } : {}) }, key);
/** What was read for one entry. Sent again after a lost answer, the entry must name the same record at the same version, not today's. */
const reads = new Map<string, Rec>();
const once = async (key: string, load: () => Promise<Rec>): Promise<Rec> => { const r = reads.get(key) ?? await load(); reads.set(key, r); return r; };
const f = (c: Rec, i: number) => s((c.fields as Rec | null)?.[`f${i}`]);
const number = (c: Rec) => short(c.id);
const day = (iso: string, ctx: Ctx) => showDate(iso, ctx.lang) || iso;

const payers = async () => rowsOf(await mx.get('insurance', 'insurance/payers', { limit: 100 }));
/** The lists of codes the hospital uses (M19 insurance_code_systems), as on the computer. The rule stores the English name. Without the setting: the three drawn ones. */
const CODE_LIST: WireField = { l: 'List of codes|Liste de codes', ty: 'select', req: true, options: async (ctx) => {
  await hospitalChoices();
  const own = choiceList('insurance_code_systems');
  return (own.length ? own : [{ en: 'ICD-10', fr: 'CIM-10' }, { en: 'Tariff', fr: 'Tarif' }, { en: 'None', fr: 'Aucune' }]).map((x) => ({ value: x.en, label: ctx.lang === 'fr' ? x.fr : x.en }));
} };
/** The register matches an insurer by its name, so the name is what is sent. */
const INSURER: WireField = { l: 'Insurer|Assureur', ty: 'select', req: true, options: async () => (await payers()).filter((p) => p.status === 'ACTIVE').map((p) => ({ value: s(p.name), label: join(s(p.name), s(p.plan_name)) })) };
type Word = { label: string; tone: Tone };

// ---------------------------------------------------------------- cover and permission

const COVER: Record<string, Word> = { NEW: { label: 'To confirm|À confirmer', tone: 'warn' }, OK: { label: 'Covered|Couvert', tone: 'ok' }, REJECTED: { label: 'Not covered|Non couvert', tone: 'bad' } };
const ASKED: Record<string, Word & { tag: string }> = { NEW: { label: 'To send|À envoyer', tone: 'info', tag: 'Waiting' }, SENT: { label: 'Waiting for the insurer|En attente de l’assureur', tone: 'warn', tag: 'Waiting' }, OK: { label: 'Agreed|Accordée', tone: 'ok', tag: 'Agreed' }, REJECTED: { label: 'Refused|Refusée', tone: 'bad', tag: 'Refused' } };
const coverRow = (c: Rec, ctx: Ctx): WireRow => ({
  id: s(c.id), title: f(c, 0), sub: join(say(ctx, 'Cover check', 'Vérification'), f(c, 1), f(c, 2)), status: COVER[s(c.status)] ?? { label: codeWords(c.status) },
  facts: [['Insurer|Assureur', f(c, 1)], ['Policy number|Numéro de police', f(c, 2)], ['Card holder|Titulaire', f(c, 3)], ['Card valid from|Carte valable du', day(f(c, 4), ctx)], ['Card valid until|Carte valable jusqu’au', day(f(c, 5), ctx)], ['Asked|Demandé le', showDateTime(s(c.created_at), ctx.lang)]], raw: c,
});
const askRow = (c: Rec, ctx: Ctx, shown: string): WireRow => ({
  id: s(c.id), title: f(c, 0), sub: join(`${say(ctx, 'Request', 'Demande')} ${number(c)}`, f(c, 1), f(c, 2)), status: ASKED[s(c.status)] ?? { label: codeWords(c.status) },
  facts: [['Insurer|Assureur', f(c, 1)], ['What is asked|Demande', f(c, 2)], ['Medical reason|Motif médical', f(c, 3)], ['Estimate|Estimation', shown || f(c, 4)], ['Wanted for|Prévu le', day(f(c, 5), ctx)]], tags: ASKED[s(c.status)] ? [ASKED[s(c.status)].tag] : [], raw: c,
});
async function askRows(ctx: Ctx): Promise<WireRow[]> { const [list, m] = await Promise.all([register('preauth'), money(ctx)]); return list.map((c) => askRow(c, ctx, c.amount_minor == null ? '' : m.show(c.amount_minor, c.currency))); }
const isA = (screen: Screen, status?: string) => (r: WireRow) => rawOf(r).screen === screen && (!status || rawOf(r).status === status);

/** After "covered", the hospital's system says whether the cover can already be used at the cash desk. */
const COVERAGE: Record<string, string> = {
  CREATED: 'Cover recorded.|Prise en charge enregistrée.', ALREADY_RECORDED: 'Cover recorded.|Prise en charge enregistrée.',
  PATIENT_NOT_LINKED: 'Answer kept, but no cover was made: the patient is not linked.|Réponse gardée, mais sans prise en charge : le patient n’est pas lié.',
  PAYER_NOT_ACTIVE: 'Answer kept, but no cover was made: this insurer is not active yet.|Réponse gardée, mais sans prise en charge : cet assureur n’est pas encore actif.',
  DATES_NOT_VALID: 'Answer kept, but no cover was made: the card dates are not valid.|Réponse gardée, mais sans prise en charge : les dates de la carte ne sont pas valables.',
  NO_PERMISSION: 'Answer kept. A colleague with the right to record covers must add it.|Réponse gardée. Un collègue habilité doit ajouter la prise en charge.',
};
const sendRequest: FormWire & { when: (r: WireRow) => boolean } = {
  when: isA('preauth', 'NEW'), fields: [], note: 'Marks the request as sent. Send it to the insurer yourself: the system does not send it.|Marque la demande comme envoyée. Envoyez-la vous-même à l’assureur : le système ne l’envoie pas.',
  submit: async ({ row, key, ctx }) => { await step(ctx, rawOf(row), 'a0', undefined, key); return done('Marked as sent. It is now followed.|Marquée comme envoyée. Elle est maintenant suivie.'); },
};
const recordPermission: FormWire & { when: (r: WireRow) => boolean } = {
  when: isA('preauth', 'SENT'),
  submit: async ({ values: v, row, key, ctx }) => { await step(ctx, rawOf(row), v[0] === 'Given' ? 'a1' : 'a2', v[1], key); return done('Answer recorded.|Réponse enregistrée.'); },
};
const factsDoc = { kind: 'doc' as const, load: async (_ctx: Ctx, row: WireRow | null): Promise<DocData> => ({ number: number(rawOf(row)), facts: [['Patient|Patient', row?.title ?? ''], ...(row?.facts ?? []), ['State|État', row?.status?.label ?? '']] }) };

// ---------------------------------------------------------------- claims

const CLAIM: Record<string, Word> = {
  NEW: { label: 'To check|À vérifier', tone: 'info' }, PENDING: { label: 'Checked, to approve|Vérifiée, à approuver', tone: 'warn' }, OK: { label: 'Ready to send|Prête à envoyer', tone: 'info' },
  SENT: { label: 'Sent, waiting for payment|Envoyée, en attente de paiement', tone: 'warn' }, DONE: { label: 'Paid|Payée', tone: 'ok' }, ALERT: { label: 'Refused or partly paid|Refusée ou payée en partie', tone: 'bad' },
};
export const WORKING: Record<string, Word> = {
  DRAFT: { label: 'Draft|Brouillon', tone: 'info' }, VALIDATED: { label: 'Checked|Vérifiée', tone: 'info' }, SUBMITTED: { label: 'Sent|Envoyée', tone: 'warn' }, ADJUDICATED: { label: 'Answered|Réponse reçue', tone: 'info' },
  APPEALED: { label: 'Appealed|En recours', tone: 'warn' }, SETTLED: { label: 'Paid|Payée', tone: 'ok' }, CANCELLED: { label: 'Cancelled|Annulée', tone: 'plain' },
};
type Claim = { row: WireRow; payer: string; minor: number; currency: string; state: string; since: string; diagnosis: string };
/** What the second person asked to correct: the note of the last step, when that step gave the claim back. Without it the claim is still shown. */
async function toCorrect(c: Rec): Promise<string> {
  if (c.status !== 'NEW' || n(c.version) < 2) return '';
  const last = rowsOf(await mx.get('insurance', `insurance/registers/cases/${seg(s(c.id))}/steps`).catch(() => [])).at(-1);
  return last?.step === 'a2' ? s(last.note) : '';
}
/** Claims of the register, each with the newest sending that names it, then the claims prepared on the working screen of the computer. */
async function claims(ctx: Ctx): Promise<Claim[]> {
  const [cases, sent, formal, names, m] = await Promise.all([register('claims'), register('submissions'), mx.get('insurance', 'insurance/claims', { limit: 100 }).catch(() => []), payers().catch(() => []), money(ctx)]);
  const fixes = await Promise.all(cases.map(toCorrect));
  const own = cases.map((c, i): Claim => {
    const sub = sent.find((x) => f(x, 0).toUpperCase() === number(c)), state = c.status === 'OK' && sub ? s(sub.status) : s(c.status);
    return {
      payer: f(c, 1), minor: n(c.amount_minor), currency: s(c.currency), state, since: s(c.created_at), diagnosis: f(c, 3),
      row: {
        id: s(c.id), title: f(c, 0), sub: join(`${say(ctx, 'Claim', 'Demande')} ${number(c)}`, f(c, 1), m.show(c.amount_minor, c.currency)), status: CLAIM[state] ?? { label: codeWords(state) },
        facts: [['To correct|À corriger', fixes[i]], ['Insurer|Assureur', f(c, 1)], ['Visit number|Numéro de visite', f(c, 2)], ['Diagnosis code|Code du diagnostic', f(c, 3)], ['Services|Prestations', f(c, 4)], ['Total|Total', m.show(c.amount_minor, c.currency)], ['Permission reference|Référence de l’accord', f(c, 6)], ['Sent|Envoyée le', sub ? day(f(sub, 2), ctx) : '']],
        raw: { ...c, state, submission: sub ?? null },
      },
    };
  });
  const others = rowsOf(formal), who = await people(others.map((c) => c.patient_ref));
  return [...own, ...others.map((c): Claim => {
    const payer = s(names.find((p) => p.id === c.payer_id)?.name), st = s(c.status);
    return {
      payer, minor: n(c.total_minor), currency: s(c.currency), state: st, since: s(c.created_at), diagnosis: '',
      row: { id: s(c.id), title: nameOf(who, c.patient_ref, ctx), sub: join(`${say(ctx, 'Claim', 'Demande')} ${number(c)}`, payer, m.show(c.total_minor, c.currency)), status: WORKING[st] ?? { label: codeWords(st) },
        facts: [['Insurer|Assureur', payer], ['Total|Total', m.show(c.total_minor, c.currency)], ['Agreed|Accordé', c.approved_minor == null ? '' : m.show(c.approved_minor, c.currency)], ['Sent|Envoyée le', showDateTime(s(c.submitted_at), ctx.lang)], ['Kept on|Suivie sur', say(ctx, 'the hospital computer', 'l’ordinateur de l’hôpital')]], raw: { state: st } },
    };
  })];
}
const stateOf = (r: WireRow) => (rawOf(r).fields ? s(rawOf(r).state) : '');
const submissionOf = (row: WireRow | null) => rawOf(row).submission as Rec;
const sendingOptions = (...states: string[]) => async (ctx: Ctx): Promise<Option[]> => (await claims(ctx)).filter((c) => states.includes(stateOf(c.row))).map((c) => ({ value: c.row.id, label: join(c.row.title, c.row.sub) }));
const claimById = async (ctx: Ctx, id: string) => (await claims(ctx)).find((c) => c.row.id === id)?.row ?? refuse(ctx, 'This claim is no longer in the list.', 'Cette demande n’est plus dans la liste.');
const claimsDoc = async (ctx: Ctx, state = true): Promise<DocData> => { const [all, m] = await Promise.all([claims(ctx), money(ctx)]); return { lines: all.map((c) => [number(c.row), c.row.title, state ? c.payer : c.diagnosis, m.show(c.minor, c.currency), ...(state ? [c.row.status?.label ?? ''] : [])]) }; };

// ---------------------------------------------------------------- appeals and payers

const APPEAL: Record<string, Word> = { NEW: { label: 'Appeal to send|Recours à envoyer', tone: 'info' }, SENT: { label: 'Appeal sent|Recours envoyé', tone: 'warn' }, DONE: { label: 'Appeal won|Recours gagné', tone: 'ok' }, PENDING: { label: 'Appeal lost|Recours perdu', tone: 'bad' }, CLOSED: { label: 'Written off|Passé en perte', tone: 'plain' } };
const PAYER: Record<string, Word> = { ACTIVE: { label: 'Active|Actif', tone: 'ok' }, DRAFT: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, REFUSED: { label: 'Refused|Refusé', tone: 'bad' }, SUSPENDED: { label: 'Suspended|Suspendu', tone: 'plain' } };
async function moneyRows(ctx: Ctx): Promise<WireRow[]> {
  const [all, appeals, list, m] = await Promise.all([claims(ctx), register('appeals'), payers(), money(ctx)]);
  return [
    ...all.filter((c) => ['SENT', 'ALERT', 'DONE'].includes(stateOf(c.row))).map((c) => c.row),
    ...appeals.map((a): WireRow => ({ id: s(a.id), title: `${say(ctx, 'Appeal on claim', 'Recours sur la demande')} ${f(a, 0)}`, sub: join(f(a, 1), m.show(a.amount_minor, a.currency)), status: APPEAL[s(a.status)] ?? { label: codeWords(a.status) }, facts: [['Refused|Refusé', f(a, 1)], ['Why we disagree|Pourquoi nous contestons', f(a, 2)], ['Amount claimed|Montant réclamé', m.show(a.amount_minor, a.currency)]], raw: a })),
    ...list.map((p): WireRow => ({ id: s(p.id), title: s(p.name), sub: join(s(p.plan_name), p.patient_share_percent != null && `${say(ctx, 'hospital is paid', 'hôpital payé')} ${100 - n(p.patient_share_percent)} %`), status: PAYER[s(p.status)] ?? { label: codeWords(p.status) }, facts: [['Covers|Couvre', s(p.covers)], ['Does not cover|Ne couvre pas', s(p.exclusions)], ['Days to claim|Jours pour réclamer', s(p.claim_days)]], raw: p })),
  ];
}
const appealStep = (name: string, from: string, words: string, note: WireField[]): FormWire & { when: (r: WireRow) => boolean } => ({
  when: isA('appeals', from), fields: note, submit: async ({ values, row, key, ctx }) => { await step(ctx, rawOf(row), name, values[0], key); return done(words); },
});
const ANSWER_NOTE: WireField = { l: 'What the insurer said|Réponse de l’assureur', ty: 'textarea', req: true };
const TRIP = { kind: 'open' as const, href: () => '/(staff)/transport' };

const NEW_REQUEST: FormWire = {
  fields: [PATIENT, INSURER, { l: 'What is asked|Demande', ty: 'textarea', req: true }, { l: 'Medical reason|Motif médical', ty: 'textarea', req: true }, { l: 'Estimate FCFA|Estimation FCFA', ty: 'number', req: true }, { l: 'Wanted for|Prévu le', ty: 'date', req: true }],
  note: 'Documents are attached on the hospital computer.|Les documents se joignent sur l’ordinateur de l’hôpital.',
  submit: async ({ values: v, key, ctx }) => {
    const cur = await currency(ctx), m = await money(ctx), sum = await amount(ctx, v[4], cur), who = await onePatient(ctx, v[0]);
    await create(ctx, 'preauth', { f0: who.label, f1: v[1], f2: v[2].trim(), f3: v[3].trim(), f4: m.show(sum, cur), f5: isoDate(v[5])! }, { patientRef: who.id, amountMinor: sum, currency: cur }, key);
    return done('Request recorded. Send it to the insurer, then mark it as sent.|Demande enregistrée. Envoyez-la à l’assureur, puis marquez-la comme envoyée.');
  },
};

export const SCREENS: ScreenMap = {
  'w-cover-checks': {
    list: {
      empty: 'No cover to check.|Aucune prise en charge à vérifier.',
      load: async (ctx) => { const [checks, asks] = await readable<WireRow[]>([register('eligibility').then((l) => l.map((c) => coverRow(c, ctx))), askRows(ctx)]); return [...(checks ?? []), ...(asks ?? []).filter((r) => ['NEW', 'SENT'].includes(s(rawOf(r).status)))]; },
    },
    actions: {
      'New cover check': {
        fields: [PATIENT, INSURER, { l: 'Policy or member number|Numéro de police ou d’assuré', ty: 'text', req: true }, { l: 'Card valid from|Carte valable du', ty: 'date', req: true }, { l: 'Card valid until|Carte valable jusqu’au', ty: 'date', req: true }, { l: 'Name on the card|Nom sur la carte', ty: 'text', req: true }],
        check: (v) => (v[3] && v[4] && s(isoDate(v[4])) < s(isoDate(v[3])) ? ['The card ends before it starts.|La carte se termine avant de commencer.'] : []),
        submit: async ({ values: v, key, ctx }) => {
          const who = await onePatient(ctx, v[0]);
          await create(ctx, 'eligibility', { f0: who.label, f1: v[1], f2: v[2].trim(), f3: v[5].trim(), f4: isoDate(v[3])!, f5: isoDate(v[4])! }, { patientRef: who.id }, key);
          return done('Recorded. Ask the insurer, then record the answer.|Enregistré. Demandez à l’assureur, puis enregistrez la réponse.');
        },
      },
    },
    rowActions: {
      'Eligibility slip': { ...factsDoc, when: isA('eligibility') }, 'Prior authorization request': { ...factsDoc, when: isA('preauth') },
      'Record cover': {
        when: isA('eligibility', 'NEW'),
        fields: [{ l: 'Insurer’s answer|Réponse de l’assureur', ty: 'select', req: true, o: ['Covered|Couvert', 'Not covered|Non couvert'] }, { l: 'Insurer pays (%)|L’assureur paie (%)', ty: 'number', req: true, when: (v) => v[0] === 'Covered' }, { l: 'Who confirmed|Qui a confirmé', ty: 'text', req: true }],
        note: 'If the insurer asks for permission first, make a request on the Authorisations page.|Si l’assureur demande un accord préalable, faites une demande sur la page Accords préalables.',
        check: (v) => { const p = num(v[1] ?? ''); return v[0] === 'Covered' && p !== null && (p < 0 || p > 100) ? ['The percentage goes from 0 to 100.|Le pourcentage va de 0 à 100.'] : []; },
        submit: async ({ values: v, row, key, ctx }) => {
          const yes = v[0] === 'Covered';
          const r = await step(ctx, rawOf(row), yes ? 'a0' : 'a1', join(yes && `${say(ctx, 'Insurer pays', 'L’assureur paie')} ${v[1]} %`, `${say(ctx, 'Confirmed by', 'Confirmé par')} ${v[2].trim()}`), key);
          return done(yes ? COVERAGE[s(r.coverage)] ?? COVERAGE.CREATED : 'Recorded as not covered.|Enregistré comme non couvert.');
        },
      },
      'Open full profile': NO_PROFILE, 'Record permission': recordPermission, 'Mark as sent|Marquer comme envoyée': sendRequest,
    },
  },
  'w-ins-auth': {
    list: { load: askRows, empty: 'No request to an insurer.|Aucune demande à un assureur.' },
    actions: {
      'New request': NEW_REQUEST,
      'Chase the payer': {
        fields: [{ l: 'Request number|Numéro de demande', ty: 'select', req: true, options: async () => (await register('tracking')).filter((c) => c.status === 'PROGRESS').map((c) => ({ value: s(c.id), label: join(f(c, 0), f(c, 1)) })) }, { l: 'How|Comment', ty: 'select', req: true, o: ['Telephone|Téléphone', 'Email|E-mail', 'Visit|Visite'] }, { l: 'What they said|Ce qu’ils ont dit', ty: 'textarea', req: true }],
        submit: async ({ values: v, key, ctx }) => {
          const c = await once(key, async () => (await register('tracking')).find((x) => s(x.id) === v[0]) ?? refuse(ctx, 'This request is no longer followed.', 'Cette demande n’est plus suivie.'));
          await step(ctx, c, 'a0', `${v[1]}: ${v[2].trim()}`, key);
          return done('Call recorded.|Relance enregistrée.');
        },
      },
      'Print authorisation register': { kind: 'doc', load: async (ctx) => ({ lines: (await askRows(ctx)).map((r) => [number(rawOf(r)), r.title, f(rawOf(r), 1), r.status?.label ?? '']) }) },
    },
    rowActions: { 'Mark as sent|Marquer comme envoyée': sendRequest, 'Record permission|Enregistrer la réponse': { ...recordPermission, fields: [{ l: 'Answer|Réponse', ty: 'select', req: true, o: ['Given|Accordée', 'Refused|Refusée'] }, { l: 'Insurer’s reference, or reason|Référence de l’assureur, ou motif', ty: 'text', req: true }] } },
  },
  'w-claims-and-shift-report': {
    list: { load: async (ctx) => (await claims(ctx)).map((c) => c.row), empty: 'No claim yet.|Aucune demande de remboursement.' },
    actions: {
      'New claim': {
        fields: [PATIENT, INSURER, { l: 'Visit number|Numéro de visite', ty: 'text', req: true }, { l: 'Diagnosis code|Code du diagnostic', ty: 'text', req: true }, { l: 'Services on the bill|Prestations facturées', ty: 'textarea', req: true }, { l: 'Total claimed (FCFA)|Total réclamé (FCFA)', ty: 'number', req: true }, { l: 'Permission reference|Référence de l’accord', ty: 'text' }],
        note: 'Write the insurer’s part of the bill as the total.|Indiquez la part de l’assureur comme total.',
        submit: async ({ values: v, key, ctx }) => {
          const cur = await currency(ctx), m = await money(ctx), sum = await amount(ctx, v[5], cur), who = await onePatient(ctx, v[0]);
          await create(ctx, 'claims', { f0: who.label, f1: v[1], f2: v[2].trim(), f3: v[3].trim(), f4: v[4].trim(), f5: m.show(sum, cur), ...(v[6]?.trim() ? { f6: v[6].trim() } : {}) }, { patientRef: who.id, amountMinor: sum, currency: cur }, key);
          return done('Claim recorded.|Demande enregistrée.');
        },
      },
    },
    rowActions: {
      'Insurance claim form': { ...factsDoc, when: isA('claims') },
      'Prior authorization request': { kind: 'open', href: () => '/(staff)/desk/w-ins-auth' },
      'Insurer batch statement': { kind: 'doc', load: (ctx) => claimsDoc(ctx, false) },
      'Insurer remittance': REMITTANCE,
      'Send claim': {
        when: (r) => ['NEW', 'PENDING', 'OK'].includes(stateOf(r)),
        check: (v) => (v[0] === 'No' ? ['Complete the attachments first.|Complétez d’abord les pièces jointes.'] : []),
        note: 'A claim is checked, then approved, then marked as sent. Each time you press, it moves one step. The system does not send it to the insurer.|Une demande est vérifiée, puis approuvée, puis marquée comme envoyée. Chaque envoi avance d’une étape. Le système ne l’envoie pas à l’assureur.',
        submit: async ({ row, key, ctx }) => {
          const c = rawOf(row), st = stateOf(row!);
          if (st === 'NEW') { await step(ctx, c, 'a0', undefined, key); return done('Checked. It must now be approved.|Vérifiée. Elle doit maintenant être approuvée.'); }
          if (st === 'PENDING') { await step(ctx, c, 'a1', undefined, key); return done('Approved. Send it to the insurer, then press Send claim once more.|Approuvée. Envoyez-la à l’assureur, puis appuyez encore sur Envoyer.'); }
          await create(ctx, 'submissions', { f0: number(c), f1: s(c.version), f2: hospitalToday() }, { patientRef: s(c.patient_ref) || undefined }, key);
          return done('Marked as sent.|Marquée comme envoyée.');
        },
      },
      'Give back|Renvoyer': { when: (r) => stateOf(r) === 'PENDING', fields: [{ l: 'What to correct|À corriger', ty: 'textarea', req: true }], submit: async ({ values, row, key, ctx }) => { await step(ctx, rawOf(row), 'a2', values[0], key); return done('Given back.|Renvoyée.'); } },
      'Record the insurer’s answer': {
        when: (r) => stateOf(r) === 'SENT',
        fields: [{ l: 'Answer|Réponse', ty: 'select', req: true, o: ['Paid in full|Payée en entier', 'Paid in part|Payée en partie', 'Rejected|Refusée'] }, { l: 'Amount paid (FCFA)|Montant payé (FCFA)', ty: 'number', req: true, when: (v) => v[0] === 'Paid in full' || v[0] === 'Paid in part' }, { l: 'Payment reference, or reason|Référence du paiement, ou motif', ty: 'text', req: true }],
        note: 'This follows the claim. The money itself is entered in the accounts on the hospital computer.|Ceci suit la demande. L’argent lui-même est saisi en comptabilité sur l’ordinateur de l’hôpital.',
        submit: async ({ values: v, row, key, ctx }) => {
          const paid = v[0] !== 'Rejected', cur = rawOf(row).currency, m = await money(ctx);
          const words = paid ? m.show(await amount(ctx, v[1], cur), cur) : '';
          await step(ctx, submissionOf(row), v[0] === 'Paid in full' ? 'a0' : 'a1', join(words, v[2].trim()), key);
          return done('Answer recorded.|Réponse enregistrée.');
        },
      },
      'Correct and send again': { when: (r) => stateOf(r) === 'ALERT', submit: async ({ values, row, key, ctx }) => { await step(ctx, submissionOf(row), 'a2', values[0], key); return done('Marked as sent again.|Marquée comme renvoyée.'); } },
    },
  },
  'w-ins-money': {
    list: { load: moneyRows, empty: 'No insurer or answer yet.|Aucun assureur ni réponse.' },
    actions: {
      'Record a payment answer': {
        fields: [{ l: 'Claim number|Numéro de demande', ty: 'select', req: true, options: sendingOptions('SENT') }, { l: 'Paid FCFA|Payé FCFA', ty: 'number', req: true }, { l: 'Refused FCFA|Refusé FCFA', ty: 'number', req: true }, { l: 'Payment reference, or reason for refusal|Référence du paiement, ou motif du refus', ty: 'textarea', req: true }],
        note: 'This follows the claim. The money itself is entered in the accounts on the hospital computer.|Ceci suit la demande. L’argent lui-même est saisi en comptabilité sur l’ordinateur de l’hôpital.',
        submit: async ({ values: v, key, ctx }) => {
          const c = await once(key, async () => rawOf(await claimById(ctx, v[0]))), cur = c.currency, m = await money(ctx), paid = await amount(ctx, v[1], cur, true), no = await amount(ctx, v[2], cur, true);
          if (!paid && !no) return refuse(ctx, 'Write what was paid or refused.', 'Indiquez ce qui a été payé ou refusé.');
          await step(ctx, c.submission as Rec, no ? 'a1' : 'a0', join(`${say(ctx, 'Paid', 'Payé')} ${m.show(paid, cur)}`, no > 0 && `${say(ctx, 'Refused', 'Refusé')} ${m.show(no, cur)}`, v[3].trim()), key);
          return done('Answer recorded.|Réponse enregistrée.');
        },
      },
      'New appeal': {
        fields: [{ l: 'Claim number|Numéro de demande', ty: 'select', req: true, options: sendingOptions('ALERT') }, { l: 'What was refused|Ce qui a été refusé', ty: 'textarea', req: true }, { l: 'Why we disagree|Pourquoi nous contestons', ty: 'textarea', req: true }, { l: 'Amount claimed FCFA|Montant réclamé FCFA', ty: 'number', req: true }],
        note: 'Documents are attached on the hospital computer.|Les documents se joignent sur l’ordinateur de l’hôpital.',
        submit: async ({ values: v, key, ctx }) => {
          const c = rawOf(await claimById(ctx, v[0])), cur = s(c.currency) || await currency(ctx), m = await money(ctx), sum = await amount(ctx, v[3], cur);
          await create(ctx, 'appeals', { f0: number(c), f1: v[1].trim(), f2: v[2].trim(), f3: m.show(sum, cur) }, { patientRef: s(c.patient_ref) || undefined, amountMinor: sum, currency: cur }, key);
          return done('Appeal recorded.|Recours enregistré.');
        },
      },
      'New payer or plan': {
        fields: [{ l: 'Payer|Payeur', ty: 'text', req: true }, { l: 'Plan|Formule', ty: 'text' }, { l: 'Hospital is paid %|Hôpital payé à %', ty: 'number', req: true }, { l: 'What it covers|Ce qu’il couvre', ty: 'textarea' }, { l: 'What it does not cover|Ce qu’il ne couvre pas', ty: 'textarea' }],
        note: 'Another person approves it before use. Services that need permission are set on the hospital computer.|Une autre personne l’approuve avant usage. Les prestations soumises à accord se règlent sur l’ordinateur de l’hôpital.',
        check: (v) => { const p = num(v[2] ?? ''); return p !== null && (p < 0 || p > 100) ? ['The percentage goes from 0 to 100.|Le pourcentage va de 0 à 100.'] : []; },
        submit: async ({ values: v, key, ctx }) => {
          const opt = (k: string, t?: string) => (t?.trim() ? { [k]: t.trim() } : {});
          await post(ctx, 'payers', { name: v[0].trim(), patientSharePercent: 100 - num(v[2])!, ...opt('plan', v[1]), ...opt('covers', v[3]), ...opt('exclusions', v[4]) }, key);
          return done('Recorded. It waits for approval.|Enregistré. En attente d’accord.');
        },
      },
      'Print claims register': { kind: 'doc', load: (ctx) => claimsDoc(ctx) },
      'Print amounts owed': {
        kind: 'doc', load: async (ctx) => {
          const [all, m] = await Promise.all([claims(ctx), money(ctx)]), by = new Map<string, Claim[]>();
          for (const c of all.filter((x) => ['SENT', 'SUBMITTED'].includes(x.state))) by.set(`${c.payer}|${c.currency}`, [...(by.get(`${c.payer}|${c.currency}`) ?? []), c]);
          return { lines: [...by.values()].map((l) => [l[0].payer, String(l.length), m.show(l.reduce((t, c) => t + c.minor, 0), l[0].currency), showDate(l.map((c) => c.since).sort()[0], ctx.lang)]) };
        },
      },
    },
    rowActions: {
      'Add a code|Ajouter un code': {
        when: (r) => !!rawOf(r).name && rawOf(r).status === 'DRAFT',
        fields: [{ l: 'What|Quoi', ty: 'select', req: true, o: ['Covered service|Prestation couverte', 'Needs permission|Accord préalable requis'] }, CODE_LIST, { l: 'Code|Code', ty: 'text', req: true }, { l: 'Name|Intitulé', ty: 'text' }],
        note: 'Finance approves the insurer once it has at least one covered service.|La comptabilité approuve l’assureur dès qu’il a au moins une prestation couverte.',
        check: (v) => (v[2] && !/^[A-Za-z0-9_.-]{1,64}$/.test(v[2].trim()) ? ['The code has letters, digits, dots and dashes only.|Le code ne contient que des lettres, des chiffres, des points et des tirets.'] : []),
        submit: async ({ values: v, row, key, ctx }) => {
          const permission = v[0] === 'Needs permission';
          await post(ctx, `payers/${seg(row!.id)}/rules`, { ruleKind: permission ? 'AUTH_REQUIRED' : 'CODE', codeSystem: v[1], code: v[2].trim(), ...(v[3]?.trim() ? { description: v[3].trim().slice(0, 240) } : {}), ...(permission ? { requiresAuthorization: true } : {}) }, key);
          return done('Code added.|Code ajouté.');
        },
      },
      'Send appeal|Envoyer le recours': appealStep('a0', 'NEW', 'Marked as sent. Send it to the insurer yourself.|Marqué comme envoyé. Envoyez-le vous-même à l’assureur.', []),
      'Appeal won|Recours gagné': appealStep('a1', 'SENT', 'Recorded.|Enregistré.', [ANSWER_NOTE]), 'Appeal lost|Recours perdu': appealStep('a2', 'SENT', 'Recorded.|Enregistré.', [ANSWER_NOTE]),
    },
  },
  'w-transport': {
    list: {
      empty: 'No trip under way.|Aucun trajet en cours.',
      load: async (ctx) => rowsOf((await mx.get<Rec>('operations', 'operations/M25/transport/board', { limit: 100 })).trips).map((t) => ({
        id: s(t.trip_id), title: s(t.title) || say(ctx, 'Trip', 'Trajet'), sub: join(s(t.origin_ref), s(t.destination_ref)), status: TRIPS[s(t.status)] ?? { label: codeWords(t.status) },
        facts: [['From|De', s(t.origin_ref)], ['To|À', s(t.destination_ref)], ['Assigned|Attribué le', showDateTime(s(t.assigned_at), ctx.lang)]], raw: t,
      })),
    },
    // The driver's papers are checked by the hospital's system on the trip screen; kilometres have no field on a trip.
    rowActions: { 'Start trip': TRIP, 'End trip': TRIP },
  },
};
const TRIPS: Record<string, Word> = { ASSIGNED: { label: 'Ready to start|Prêt à partir', tone: 'info' }, DISPATCHED: { label: 'On the way|En route', tone: 'warn' }, ARRIVED: { label: 'Arrived|Arrivé', tone: 'ok' }, HANDED_OVER: { label: 'Patient handed over|Patient remis', tone: 'ok' }, ESCALATED: { label: 'Needs help|Besoin d’aide', tone: 'bad' } };

export const HOME: HomeWire = async () => {
  const got = await readable([register('eligibility'), register('preauth'), register('submissions'), register('claims')]); const [checks, asks, sent, todo] = got;
  const count = (l: Rec[] | null, ...st: string[]) => (l ?? []).filter((c) => st.includes(s(c.status))).length;
  return [...[
    { label: 'Covers to confirm|Prises en charge à confirmer', count: count(checks, 'NEW'), screen: 'w-cover-checks', tone: 'warn' as Tone },
    { label: 'Permissions waiting for an answer|Accords en attente de réponse', count: count(asks, 'NEW', 'SENT'), screen: 'w-ins-auth', tone: 'info' as Tone },
    { label: 'Claims to check or approve|Demandes à vérifier ou approuver', count: count(todo, 'NEW', 'PENDING'), screen: 'w-claims-and-shift-report', tone: 'warn' as Tone },
    { label: 'Claims refused or partly paid|Demandes refusées ou payées en partie', count: count(sent, 'ALERT'), screen: 'w-ins-money', tone: 'bad' as Tone },
  ].filter((x) => x.count > 0), ...unreadIn(got)];
};
