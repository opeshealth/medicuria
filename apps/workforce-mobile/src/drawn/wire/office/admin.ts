/** Administration: IT incidents, backups, audit trail, privacy requests, settings and interruptions. Accounts and sessions belong to the sign-in service, which phones cannot reach. */
import { mx } from '../../../medicuria/gateway';
import { listClaims, listPayers } from '../../../director/claims';
import type { Bi } from '../../spec';
import type { Ctx, HomeMap, ScreenMap, WireRow } from '../types';
import { hospitalInstant, hospitalToday, join, num, showTime, stepKey, typedDate } from '../util';
import { bi, counts, field, iso, items, maybe, missing, money, n, opt, own, path, post, raw, sent, short, staffField, status, t, total, when, word, day, type Rec, type Words } from './base';
import { confirmRepair, fiveLetters } from './incidents';
import { readRecords, recordRow, step } from './records';

const SIGN_IN = 'Accounts, PINs and sessions are kept by the sign-in service, which phones cannot reach yet. This is done on the hospital computer.|Les comptes, les PIN et les sessions sont tenus par le service de connexion, que les téléphones ne peuvent pas encore joindre. Ceci se fait sur l’ordinateur de l’hôpital.';
const DEVICES = 'The hospital’s system cannot take device changes from a phone yet. This is done on the hospital computer.|Le système de l’hôpital ne peut pas encore recevoir les changements d’appareils depuis un téléphone. Ceci se fait sur l’ordinateur de l’hôpital.';
const isState = (...x: string[]) => (row: WireRow) => x.includes(t(raw(row).status));

const INCIDENT: Words = { OPEN: ['New|Nouveau', 'bad'], ACKNOWLEDGED: ['Taken in charge|Pris en charge', 'warn'], MITIGATING: ['Being repaired|En réparation', 'warn'], MITIGATED: ['Repaired, to confirm|Réparé, à confirmer', 'info'], RESOLVED: ['Solved|Résolu', 'ok'] };
const SEVERITY: Record<string, Bi> = { SEV1: 'The hospital is stopped|L’hôpital est à l’arrêt', SEV2: 'A department is stopped|Un service est à l’arrêt', SEV3: 'Work is slowed|Le travail est ralenti', SEV4: 'Small problem|Petit problème' };
const incident = (path1: string, body: (r: Rec, v: string) => unknown) => async ({ values, row, key, ctx }: { values: Record<string, string>; row: WireRow | null; key: string; ctx: Ctx }) => {
  await post(ctx, 'reliability', path('reliability/incidents', raw(row).id, path1), body(raw(row), values[0] ?? ''), key);
  return sent();
};

const BACKUP: Words = { RECORDED: ['Made, to check|Faite, à vérifier', 'warn'], VERIFIED: ['Checked|Vérifiée', 'ok'], VERIFICATION_FAILED: ['Check failed|Vérification échouée', 'bad'] };
/** A backup is named "<database>-<long code>": only the database is read, so that fifty lines of one night can be told apart. */
const savedPart = (snapshot: unknown) => { const m = /^([a-z][a-z0-9_-]*)-[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.exec(t(snapshot)); return m ? m[1].replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase()) : ''; };
const BACKUP_KIND: Record<string, Bi> = { FULL: 'Full backup|Sauvegarde complète', INCREMENTAL: 'Changes only|Changements seulement', WAL_ARCHIVE: 'Continuous copy|Copie continue' };
/** Small backups are said in kilobytes, so none reads "0 MB". */
const size = (v: unknown, ctx: Ctx) => {
  const x = n(v); if (x === null) return '';
  const big = x >= 1e6, unit = ctx.lang === 'fr' ? (big ? 'Mo' : 'Ko') : big ? 'MB' : 'KB';
  return `${new Intl.NumberFormat(ctx.lang === 'fr' ? 'fr-FR' : 'en-GB', { maximumFractionDigits: big ? 1 : 0 }).format(x / (big ? 1e6 : 1e3))} ${unit}`;
};

const CASE: Record<string, Bi> = { ACCESS: 'Copy of record|Copie du dossier', CORRECTION: 'Correction|Correction', COMPLAINT: 'Complaint|Réclamation', INCIDENT: 'Data incident|Incident de données', OBJECTION: 'Objection|Opposition', RESTRICTION: 'Limit the use|Limitation d’usage', PORTABILITY: 'Transfer of data|Transfert de données' };
/** The register keeps reasons as capital letters and underscores; they are read back as a sentence. */
export const reasonCode = (decision: string, why: string) => `${decision}_${why.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '')}`;
const caseRow = (r: Rec, ctx: Ctx): WireRow => ({
  id: r.id, title: bi(word(CASE, r.category), ctx.lang), sub: join(own({}, r.reason), when(r.created_at, ctx.lang)), status: status({ OPEN: ['To answer|À traiter', 'warn'], CLOSED: ['Closed|Clos', 'ok'] }, r.status),
  facts: [['Reason|Motif', own({}, r.reason)], ['Received|Reçue le', when(r.created_at, ctx.lang)], ['Closed|Close le', when(r.closed_at, ctx.lang)], ['Decision|Décision', own({}, r.close_reason)]], raw: r,
});
const cases = async (state?: string) => mx.get<Rec[]>('privacy', 'privacy/cases', { status: state, limit: 50, offset: 0 });

const INTERRUPTION: Words = { OPEN: ['Not working|En panne', 'bad'], RESTORED: ['Back, to close|Rétabli, à clore', 'warn'], CLOSED: ['Closed|Clos', 'ok'] };
const interruptions = () => items('reliability', 'reliability/interruptions', { size: 100 });
/** How long a service was away, "2 h 05". */
export function lasted(from: unknown, to: unknown): string {
  const m = Math.round((Date.parse(t(to)) - Date.parse(t(from))) / 60000);
  return Number.isFinite(m) && m >= 0 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : '';
}
const nowTime = (ctx: Ctx) => showTime(new Date().toISOString(), ctx.lang);
const todayAt = (time: string) => hospitalInstant(typedDate(hospitalToday()), time);

export const ADMIN_SCREENS: ScreenMap = {
  badge: { noList: 'Check a badge with the working screen.|Contrôlez un badge avec l’écran de travail.', actions: { Check: { kind: 'open', href: () => '/(staff)/staff-id-verify' } } },
  privacy: {
    list: { load: async (ctx) => (await cases()).map((r) => caseRow(r, ctx)), empty: 'No privacy request.|Aucune demande liée aux données.' },
    rowActions: {
      Decide: {
        when: isState('OPEN'), note: 'Deciding closes the request. The reason is kept with it.|Décider clôt la demande. Le motif est gardé avec elle.',
        check: (v) => { const c = reasonCode('REFUSED', v[1] ?? ''); return c.length > 64 ? ['Shorten the reason (about 50 letters).|Raccourcissez le motif (environ 50 lettres).'] : c.length < 13 ? ['Write a few words of reason.|Donnez un motif en quelques mots.'] : []; },
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'privacy', path('privacy/cases', raw(row).id, 'close'), { expectedVersion: raw(row).version, approve: v[0] === 'Accept', reason: reasonCode(v[0] === 'Accept' ? 'ACCEPTED' : 'REFUSED', v[1]) }, key); return sent('The request is closed with your decision.|La demande est close avec votre décision.'); },
      },
    },
  },
  'w-adm-privacy': {
    list: { load: async (ctx) => (await cases('OPEN')).map((r) => caseRow(r, ctx)), empty: 'No request is waiting for an answer.|Aucune demande n’attend de réponse.' },
    actions: { 'Privacy request or incident': missing('The hospital’s system needs the patient’s own record for a request, and a phone cannot choose it here yet. Record it on the hospital computer.|Le système a besoin du dossier du patient pour une demande, et un téléphone ne peut pas encore le choisir ici. Enregistrez-la sur l’ordinateur de l’hôpital.') },
  },
  'w-facility-setup': {
    list: {
      load: async (ctx) => ((await mx.get<{ settings?: Rec[]; canEdit?: boolean }>('reliability', 'reliability/facility-settings')).settings ?? []).filter((s) => s.type === 'INTEGER').map((s) => ({
        id: t(s.key), title: t(ctx.lang === 'fr' ? s.labelFr : s.labelEn), sub: `${bi('Now:|Actuellement :', ctx.lang)} ${t(s.value)}`, facts: [['Usual value|Valeur habituelle', t(s.default)], ['Lowest allowed|Minimum', t(s.min)], ['Highest allowed|Maximum', t(s.max)]] as [Bi, string][], raw: s,
      })),
      empty: 'No setting can be read.|Aucun réglage lisible.',
    },
    rowActions: {
      'Change setting': {
        note: 'These are the settings of the computer system. The other hospital settings are on the working screen.|Ce sont les réglages du système informatique. Les autres réglages sont sur l’écran de travail.',
        fields: [field('New value|Nouvelle valeur', 'number'), field('Reason|Motif', 'textarea')], initial: (_c, row) => ({ 0: t(raw(row).value) }),
        check: (v, _c, row) => {
          const x = num(v[0]) ?? NaN, r = raw(row);
          return [...(Number.isInteger(x) && x >= Number(r.min) && x <= Number(r.max) ? [] : [`Write a whole number from ${t(r.min)} to ${t(r.max)}.|Indiquez un nombre entier de ${t(r.min)} à ${t(r.max)}.`]), ...fiveLetters({ 0: v[1] })];
        },
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'reliability', path('reliability/facility-settings', t(raw(row).key)), { value: num(v[0]), expectedVersion: raw(row).version, reason: v[1].replace(/\s+/g, ' ') }, key); return sent(); },
      },
    },
  },
  'w-insurance-claims': {
    list: {
      async load(ctx) {
        const [claims, payers] = await Promise.all([listClaims(), listPayers()]), who = new Map(payers.map((p) => [p.id, p.name]));
        return claims.map((c) => ({
          id: c.id, title: who.get(c.payer_id) ?? bi('Insurer|Assureur', ctx.lang), sub: join(money(c.total_minor, ctx.lang, c.currency), day(c.service_date ?? c.created_at, ctx.lang)),
          status: status({ DRAFT: ['Being prepared|En préparation', 'info'], VALIDATED: ['Ready to send|Prête à envoyer', 'info'], SUBMITTED: ['Sent, waiting|Envoyée, en attente', 'warn'], ADJUDICATED: ['Answered|Réponse reçue', 'info'], SETTLED: ['Paid|Réglée', 'ok'] }, c.status),
          facts: [['Amount asked|Montant demandé', money(c.total_minor, ctx.lang, c.currency)], ['Amount accepted|Montant accordé', money(c.approved_minor, ctx.lang, c.currency)], ['Sent|Envoyée le', when(c.submitted_at, ctx.lang)]], raw: c,
        }));
      },
      empty: 'No insurance claim.|Aucune demande de remboursement.',
    },
  },
  'w-sessions-and-access': { noList: SIGN_IN, rowActions: { 'End this session': missing(SIGN_IN) } },
  'w-accounts': { noList: SIGN_IN, actions: { 'New account': missing(SIGN_IN) }, rowActions: Object.fromEntries(['Change job', 'Reset PIN', 'Disable account', 'Enable account'].map((k) => [k, missing(SIGN_IN)])) },
  'w-it-incidents': {
    list: {
      load: async (ctx) => (await items('reliability', 'reliability/incidents', { size: 100 })).map((r) => ({
        id: r.id, title: t(r.title), sub: join(bi(word(SEVERITY, r.severity), ctx.lang), when(r.declaredAt, ctx.lang)), status: status(INCIDENT, r.status),
        facts: [['Number|Numéro', t(r.number)], ['Effect|Conséquence', t(r.impact)], ['Taken in charge|Pris en charge', when(r.acknowledgedAt, ctx.lang)], ['Solved|Résolu', when(r.resolvedAt, ctx.lang)]], raw: r,
      })),
      empty: 'No IT incident.|Aucun incident informatique.',
    },
    actions: {
      'Declare an incident|Déclarer un incident': {
        title: 'Declare an incident|Déclarer un incident', submitLabel: 'Save|Enregistrer', fields: [field('What is wrong|Le problème', 'text'), field('How serious|Gravité', 'select', { o: Object.values(SEVERITY) }), field('Effect on the work|Conséquence sur le travail', 'textarea')],
        check: (v) => [...(v[0].trim().length < 3 ? ['Say what is wrong.|Dites quel est le problème.' as Bi] : []), ...short(v[0], 200), ...short(v[2], 500)],
        async submit({ values: v, key, ctx }) { await post(ctx, 'reliability', 'reliability/incidents', { title: v[0], severity: Object.keys(SEVERITY).find((k) => SEVERITY[k].split('|')[0] === v[1]), impact: v[2] }, key); return sent('The incident is declared.|L’incident est déclaré.'); },
      },
    },
    rowActions: {
      'Take in charge|Prendre en charge': { title: 'Take in charge|Prendre en charge', submitLabel: 'Take in charge|Prendre en charge', fields: [], when: isState('OPEN'), submit: incident('acknowledgement', (r) => ({ expectedVersion: r.version })) },
      'Repair started|Réparation commencée': { title: 'Repair started|Réparation commencée', submitLabel: 'Save|Enregistrer', fields: [field('Note|Note', 'textarea')], when: isState('ACKNOWLEDGED'), check: fiveLetters, submit: incident('status', (r, v) => ({ expectedVersion: r.version, to: 'MITIGATING', text: v })) },
      'It is repaired|C’est réparé': { title: 'It is repaired|C’est réparé', submitLabel: 'Save|Enregistrer', fields: [field('What was done|Ce qui a été fait', 'textarea')], when: isState('MITIGATING'), check: fiveLetters, submit: incident('status', (r, v) => ({ expectedVersion: r.version, to: 'MITIGATED', text: v })) },
      // The drawn form has the same single answer.
      Resolve: { when: confirmRepair.when, note: confirmRepair.note, check: fiveLetters, submit: confirmRepair.submit },
    },
  },
  'w-backups': {
    list: {
      load: async (ctx) => (await items('reliability', 'reliability/backups', { size: 50 })).map((r) => ({
        id: r.id, title: when(r.finishedAt, ctx.lang), sub: join(savedPart(r.snapshotId), bi(word(BACKUP_KIND, r.kind), ctx.lang), size(r.sizeBytes, ctx)), status: status(BACKUP, r.status), facts: [['Started|Début', when(r.startedAt, ctx.lang)], ['Finished|Fin', when(r.finishedAt, ctx.lang)], ['Kept until|Gardée jusqu’au', when(r.retentionUntil, ctx.lang)]], raw: r,
      })),
      empty: 'No backup is recorded yet.|Aucune sauvegarde enregistrée.',
    },
    rowActions: {
      'Ask for a restore test': {
        when: isState('VERIFIED'), check: fiveLetters, note: 'Another authorised person approves the test before it runs.|Une autre personne autorisée approuve le test avant qu’il soit lancé.',
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'reliability', path('reliability/backups', raw(row).id, 'restore-requests'), { reason: v[0].replace(/\s+/g, ' ') }, key); return sent('The restore test is asked for.|Le test de restauration est demandé.'); },
      },
    },
  },
  'w-audit-search': {
    list: {
      load: async (ctx) => (await mx.get<Rec[]>('audit', 'audit/events', { limit: 50, offset: 0 })).map((r) => ({
        id: r.id, title: own({}, t(r.action).replace(/[.:]/g, ' ')), sub: when(r.occurred_at, ctx.lang), status: status({ SUCCESS: ['Done|Fait', 'ok'], DENIED: ['Refused|Refusé', 'bad'], ERROR: ['Failed|Échec', 'bad'] }, r.outcome),
        facts: [['Order in the trail|Rang dans le journal', t(r.sequence)], ['Recorded|Enregistré', when(r.recorded_at, ctx.lang)]], raw: r,
      })),
      empty: 'The audit trail is empty.|Le journal d’audit est vide.',
    },
    actions: { 'Search the audit trail': missing('The hospital’s system cannot search the audit trail by patient or staff number yet. The latest 50 events are listed here.|Le système ne peut pas encore chercher dans le journal d’audit par numéro de patient ou d’agent. Les 50 derniers événements sont listés ici.') },
  },
  'w-adm-access': {
    list: {
      load: async (ctx) => (await readRecords('privileges')).map((r) => recordRow(r, ctx, null, ['privilege', 'until'], ['PENDING', 'COMMITTEE'].includes(t(r.status)) ? ['Requests'] : ['EXPIRED', 'SUSPENDED'].includes(t(r.status)) ? ['Reviews'] : [])), empty: 'No clinical privilege is recorded.|Aucun privilège clinique enregistré.',
    },
    actions: {
      'Grant or refuse access': missing(SIGN_IN), 'Change what a job can do': missing(SIGN_IN), 'Review an emergency access': missing(SIGN_IN), 'Print accounts list': missing(SIGN_IN), 'Print emergency access register': missing(SIGN_IN),
      'Clinical privilege': {
        note: 'The committee sees it, then another person approves it. The evidence file is added on the hospital computer.|Le comité l’examine, puis une autre personne l’approuve. La pièce justificative s’ajoute sur l’ordinateur de l’hôpital.',
        fields: [staffField(), field('Privilege|Privilège', 'text'), field('To|Jusqu’au', 'date'), maybe('Limits|Limites', 'text')],
        async submit({ values: v, key, ctx }) {
          await post(ctx, 'hr', 'hr/staff-records', { kind: 'privileges', staffId: v[0], fields: { privilege: v[1], until: iso(v[2]), ...(opt(v[3]) ? { limit: v[3] } : {}) } }, key);
          return sent();
        },
      },
    },
    rowActions: {
      'Send to the committee|Transmettre au comité': step('Send to the committee|Transmettre au comité', 'committee', { privileges: ['PENDING'] }), 'Approve|Approuver': step('Approve|Approuver', 'approve', { privileges: ['COMMITTEE'] }), 'Refuse|Refuser': step('Refuse|Refuser', 'reject', { privileges: ['COMMITTEE'] }, { need: true }),
      'Suspend|Suspendre': step('Suspend|Suspendre', 'suspend', { privileges: ['APPROVED'] }, { need: true }), 'Restore|Rétablir': step('Restore|Rétablir', 'restore', { privileges: ['SUSPENDED'] }, { need: true }),
    },
  },
  'w-adm-system': {
    list: {
      load: async (ctx) => (await interruptions()).map((r) => ({
        id: r.id, title: t(r.affected), sub: when(r.startedAt, ctx.lang), status: status(INTERRUPTION, r.status), facts: [['Still working|Fonctionne encore', t(r.stillWorks)], ['What people do meanwhile|Consigne en attendant', t(r.downtimeProcedure)], ['Back|Rétabli', when(r.restoredAt, ctx.lang)], ['Lasted|Durée', lasted(r.startedAt, r.restoredAt)]], raw: r,
      })),
      empty: 'No interruption is recorded.|Aucune interruption enregistrée.',
    },
    actions: {
      'Enrol a device': missing(DEVICES), 'Block a lost device': missing(DEVICES), 'Settle a conflict': missing(DEVICES),
      'Record an interruption': {
        fields: [field('Service|Service', 'text'), field('Started (today)|Début (aujourd’hui)', 'time'), maybe('Back|Rétabli', 'time', { hint: 'Leave empty while it is still stopped|Laissez vide tant que c’est en panne' }), field('What still works|Ce qui fonctionne encore', 'textarea'), field('What people should do meanwhile|Que faire en attendant', 'textarea')],
        initial: (ctx) => ({ 1: nowTime(ctx) }),
        check: (v) => { const a = todayAt(v[1]), b = v[2] ? todayAt(v[2]) : null, now = new Date().toISOString(); return [...(a && a > now ? ['The start cannot be later than now.|Le début ne peut pas être dans le futur.'] : []), ...(a && b && b < a ? ['The service cannot be back before it stopped.|Le service ne peut pas être rétabli avant l’arrêt.'] : [])]; },
        async submit({ values: v, key, ctx }) {
          const r = await post(ctx, 'reliability', 'reliability/interruptions', { affected: v[0], stillWorks: v[3], downtimeProcedure: v[4], startedAt: todayAt(v[1]) }, key);
          if (v[2]) await post(ctx, 'reliability', path('reliability/interruptions', r.id, 'restoration'), { expectedVersion: r.version, restoredAt: todayAt(v[2]) }, stepKey(key, 1));
          return sent();
        },
      },
      'Print interruption log': { kind: 'doc', async load(ctx) { return { lines: (await interruptions()).map((r) => [when(r.startedAt, ctx.lang), t(r.affected), lasted(r.startedAt, r.restoredAt) || 'Not back yet|Pas encore rétabli']) }; } },
    },
    rowActions: {
      'The service is back|Le service est rétabli': {
        title: 'The service is back|Le service est rétabli', submitLabel: 'Save|Enregistrer', when: isState('OPEN'), fields: [field('Date|Date', 'date'), field('Back at|Rétabli à', 'time')], initial: (ctx) => ({ 0: typedDate(hospitalToday()), 1: nowTime(ctx) }),
        async submit({ values: v, row, key, ctx }) { await post(ctx, 'reliability', path('reliability/interruptions', raw(row).id, 'restoration'), { expectedVersion: raw(row).version, restoredAt: hospitalInstant(v[0], v[1]) }, key); return sent(); },
      },
      'Close|Clore': { title: 'Close|Clore', submitLabel: 'Close|Clore', when: isState('RESTORED'), fields: [], async submit({ row, key, ctx }) { await post(ctx, 'reliability', path('reliability/interruptions', raw(row).id, 'closure'), { expectedVersion: raw(row).version }, key); return sent(); } },
    },
  },
};

export const ADMIN_HOME: HomeMap = {
  admin: () => counts([
    { label: 'IT incidents not taken in charge|Incidents informatiques non pris en charge', screen: 'w-it-incidents', tone: 'bad', count: () => total('reliability', 'reliability/incidents', { status: 'OPEN' }) },
    { label: 'Services not working|Services en panne', screen: 'w-adm-system', tone: 'bad', count: () => total('reliability', 'reliability/interruptions', { status: 'OPEN' }) },
    { label: 'Backups that failed their check|Sauvegardes dont la vérification a échoué', screen: 'w-backups', tone: 'bad', count: () => total('reliability', 'reliability/backups', { status: 'VERIFICATION_FAILED' }) },
    { label: 'Privacy requests to answer|Demandes liées aux données à traiter', screen: 'privacy', tone: 'warn', count: async () => (await cases('OPEN')).length },
  ]),
};
