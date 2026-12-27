/** Finance: decisions waiting, ledger, bank reconciliation, supplier bills, months, billing setup. The director shares the decisions page. */
import type { Ctx, DocData, DocWire, FormWire, HomeWire, Option, Outcome, ScreenMap, Tone, Values, WireField, WireRow } from '../types';
import { hospitalInstant, hospitalToday, isoDate, isoMonth, join, num, showDate, showDateTime, typedDate } from '../util';
import { mx } from '../../../medicuria/gateway';
import { invoices, priceOptions } from './billing';
import { PAY_REF, bills, payBill } from './bills';
import { shiftRow, withPatients } from './cashier';
import { METHOD, amount, bill, codeWords, currency, docNo, explain, minorOf, missing, money, n, nameOf, people, pick, rawOf, readable, refuse, rowsOf, s, say, seg, send, type Money, type Rec } from './kit';
import { carry, unreadIn, unreadRows } from '../unread';

const done = (message: string): Outcome => ({ kind: 'sent', message });
const CHECKED: FormWire['check'] = (v) => (v[0] === 'No' ? ['Check the document first, then answer Yes.|Vérifiez d’abord le document, puis répondez Oui.'] : []);

/** Every till open today or closed today: what it should hold, what was counted, and the difference. */
async function tillsDoc(ctx: Ctx): Promise<DocData> {
  const [list, m] = await Promise.all([bill('shifts'), money(ctx)]), today = hospitalToday();
  const now = rowsOf(list).filter((x) => x.status !== 'CLOSED' || (!!s(x.closedAt) && hospitalToday(new Date(s(x.closedAt))) === today));
  const cash = (x: Rec, k: string) => (x[k] == null ? '' : m.show(x[k], x.currency));
  return { facts: [['Day|Jour', showDate(today, ctx.lang)]], head: ['Till|Caisse', 'Expected|Attendu', 'Counted|Compté', 'Difference|Écart'], lines: now.map((x) => [s(x.shiftNumber), cash(x, 'expectedCashMinor'), cash(x, 'countedCashMinor'), cash(x, 'varianceMinor')]) };
}

// ---------------------------------------------------------------- decisions waiting (director and finance)

/** One request waiting for a decision: where the answer goes, and its words. A supplier bill can only be approved. */
type Ask = { id: string; what: string; path: string; ref: unknown; name?: unknown; amount?: string; reason: string; at: unknown; version: unknown; mine: boolean; approveOnly?: boolean; kind: string; until?: unknown };
const CORRECTION: Record<string, string> = { CHARGE_REVERSAL: 'Reverse a charge|Annuler des frais', CREDIT_NOTE: 'Credit note|Avoir', PAYER_SHARE: 'Insurer’s part|Part de l’assureur', TREASURY_TRANSFER: 'Move money between accounts|Virement entre comptes' };
/** The right each decision needs. A hospital may take one of them away from the director: that request is then for another person. */
const NEEDS: Record<string, string> = { discount: 'm19:discount_approve', coverage: 'm19:coverage_approve' };
/** The billing rights of this person as the service has them now; null when it does not say, and the service then decides alone. */
const myRights = () => bill<Rec>('me').then((r) => (r.permissions as string[] | undefined) ?? null, () => null);
/** Requests about money that wait for a decision this person may take. */
async function asks(ctx: Ctx): Promise<Ask[]> {
  const w = { status: 'REQUESTED' };
  const [rights, reads, m] = await Promise.all([myRights(), readable<unknown>([
    bill('worklists/discount-requests'), bill('worklists/coverage-requests', w), bill('worklists/correction-requests', w), bill('refunds', w), bill('deposit-refunds', w), bill('worklists/cancellation-requests', w), bill('expenses', { status: 'DRAFT', limit: 100 }),
  ]), money(ctx)]);
  const [discounts, coverages, corrections, back, given, cancels, expenses] = reads.map(rowsOf);
  const may = (kind: string) => !rights || rights.includes(NEEDS[kind] ?? 'm19:refund_approve');
  const named = await withPatients([...back, ...given]), refunds = named.filter((r) => !s(r.depositId)), deposits = named.filter((r) => s(r.depositId));
  return carry<Ask[]>([
    ...discounts.map((r): Ask => ({ kind: 'discount', id: s(r.chargeId), what: 'Discount|Remise', path: `charges/${seg(s(r.chargeId))}/discount/decision`, ref: r.patientRef, amount: m.show(r.discountRequestedMinor, r.currency), reason: join(s(r.description), s(r.discountRequestBasis)), at: r.requestedAt, version: r.version, mine: (r.requestedByMe === true || r.capturedByMe === true) && r.ownDecisionAllowed !== true })),
    ...coverages.map((r): Ask => ({ kind: 'coverage', id: s(r.coverageId), what: r.kind === 'EXEMPTION' ? 'Exemption|Exonération' : 'Pay later|Paiement différé', path: `coverages/${seg(s(r.coverageId))}/decision`, ref: r.patientRef, amount: r.limitMinor == null ? '' : m.show(r.limitMinor, r.currency), reason: s(r.basisRef), at: r.requestedAt, version: r.version, mine: r.requestedByMe === true && r.ownDecisionAllowed !== true, until: r.validUntil })),
    ...corrections.map((r): Ask => ({ kind: 'correction', id: s(r.requestId), what: CORRECTION[s(r.kind)] ?? codeWords(r.kind), path: `correction-requests/${seg(s(r.requestId))}/decision`, ref: r.patientRef, name: r.patientName, amount: m.show(r.amountMinor, r.currency), reason: s(r.reason), at: r.requestedAt, version: r.version, mine: r.requestedByMe === true })),
    ...refunds.map((r): Ask => ({ kind: 'refund', id: s(r.refundId), what: 'Refund|Remboursement', path: `refunds/${seg(s(r.refundId))}/decision`, ref: r.patientRef, name: r.patientName, amount: m.show(r.amountMinor, r.currency), reason: s(r.reason), at: r.requestedAt, version: r.version, mine: !!ctx.userId && r.requestedBy === ctx.userId && r.ownDecisionAllowed !== true })),
    ...deposits.map((r): Ask => ({ kind: 'deposit', id: s(r.refundId), what: 'Refund of a deposit|Remboursement d’avance', path: `deposit-refunds/${seg(s(r.refundId))}/decision`, ref: r.patientRef, name: r.patientName, amount: m.show(r.amountMinor, r.currency), reason: join(docNo('DEP', r.depositReceiptNumber), s(r.reason)), at: r.requestedAt, version: r.version, mine: r.requestedByMe === true && r.ownDecisionAllowed !== true })),
    ...cancels.map((r): Ask => ({ kind: 'cancel', id: s(r.requestId), what: 'Cancel an invoice|Annuler une facture', path: `cancellation-requests/${seg(s(r.requestId))}/decision`, ref: r.patientRef, reason: s(r.reason), at: r.requestedAt, version: r.version, mine: r.requestedByMe === true && r.ownDecisionAllowed !== true })),
    ...expenses.map((r): Ask => ({ kind: 'expense', id: s(r.expenseId), what: 'Supplier bill|Facture fournisseur', path: `expenses/${seg(s(r.expenseId))}/approve`, ref: null, name: s(r.vendorName), amount: m.show(r.totalMinor, r.currency), reason: s(r.description), at: r.billDate, version: r.version, mine: r.canApprove !== true, approveOnly: true })),
  ].map((a) => ({ ...a, mine: a.mine || !may(a.kind) })), reads);
}
async function askRows(ctx: Ctx): Promise<WireRow[]> {
  const read = await asks(ctx), all = read.slice(0, 200), who = await people(all.map((a) => a.ref));
  return [...unreadRows(read, ctx.lang), ...all.map((a): WireRow => {
    const name = s(a.name) || (a.ref ? nameOf(who, a.ref, ctx) : '');
    return {
      id: `${a.kind}:${a.id}`, title: join(ctx.lang === 'fr' ? a.what.split('|')[1] : a.what.split('|')[0], name), sub: join(a.amount, a.reason),
      status: a.mine ? { label: 'Another person decides|Une autre personne décide', tone: 'plain' } : { label: 'Waiting for you|En attente de vous', tone: 'warn' },
      facts: [['Amount|Montant', a.amount], ['Reason|Motif', a.reason], ['Asked|Demandé le', showDateTime(s(a.at), ctx.lang)], ['Valid until|Valable jusqu’au', showDate(s(a.until), ctx.lang)]], raw: a,
    };
  })];
}
const askOf = (row: WireRow | null) => rawOf(row) as unknown as Ask;
const DECIDE: ScreenMap[string] = {
  list: { load: askRows, empty: 'Nothing is waiting for a decision.|Rien n’attend de décision.' },
  rowActions: {
    Approve: {
      when: (r) => !askOf(r).mine, check: CHECKED,
      submit: async ({ row, key, ctx }) => {
        const a = askOf(row);
        await send(ctx, a.path, a.approveOnly ? { expectedVersion: a.version } : { decision: 'APPROVE', expectedVersion: a.version }, key);
        return done('Approved.|Accordé.');
      },
    },
    Refuse: {
      when: (r) => !askOf(r).mine && !askOf(r).approveOnly,
      submit: async ({ values, row, key, ctx }) => { const a = askOf(row); await send(ctx, a.path, { decision: 'REJECT', note: values[0].trim().slice(0, 240), expectedVersion: a.version }, key); return done('Refused.|Refusé.'); },
    },
    'Daily cash report': { kind: 'doc', load: tillsDoc },
    'Exemption certificate': missing('The certificate is numbered, signed and printed on the hospital computer after approval.|Le certificat est numéroté, signé et imprimé sur l’ordinateur de l’hôpital après accord.'),
    'Expense voucher': { kind: 'doc', when: (r) => askOf(r).kind === 'expense', load: async (_ctx, row) => ({ facts: [['Supplier|Fournisseur', s(askOf(row).name)], ...(row?.facts ?? [])] }) },
  },
};

// ---------------------------------------------------------------- ledger

type Account = { code: string; name: string; account_type: string; status: string };
const ledgerAccounts = async (type?: string) => (rowsOf(await bill('config/ledger-accounts')) as unknown as Account[]).filter((a) => a.status === 'ACTIVE' && (!type || a.account_type === type));
const accountOptions = (type?: string) => async (): Promise<Option[]> => (await ledgerAccounts(type)).map((a) => ({ value: a.code, label: `${a.code} ${a.name}` }));

/** What the hospital's system wrote an entry for (journal kinds of the billing service): it gives no words of its own. */
const ENTRY: Record<string, string> = {
  CHARGE_POST: 'Charge|Prestation facturée', CHARGE_REVERSAL: 'Charge reversed|Prestation annulée', CREDIT_NOTE: 'Credit note|Avoir', DEPOSIT: 'Advance received|Avance reçue', DEPOSIT_APPLICATION: 'Advance used on a bill|Avance utilisée sur une facture',
  DEPOSIT_REFUND: 'Advance paid back|Avance remboursée', EXPENSE_ACCRUAL: 'Supplier bill|Facture fournisseur', EXPENSE_PAYMENT: 'Supplier bill paid|Facture fournisseur payée', JOURNAL_REVERSAL: 'Entry reversed|Écriture annulée',
  MANUAL_JOURNAL: 'Entry written by finance|Écriture saisie par les finances', PAYER_ALLOCATION: 'Insurer’s part|Part de l’assureur', PAYER_ALLOCATION_RELEASE: 'Insurer’s part removed|Part de l’assureur retirée',
  PAYER_SETTLEMENT: 'Insurer’s payment|Règlement de l’assureur', PAYER_SETTLEMENT_CLEARING: 'Insurer’s payment matched|Règlement de l’assureur rapproché', PAYMENT: 'Payment|Paiement', REFUND: 'Refund|Remboursement',
  TREASURY_TRANSFER: 'Transfer between accounts|Virement entre comptes', STORES_JOURNAL: 'Stock movements|Mouvements de stock',
};
const entryName = (j: Rec, ctx: Ctx) => s(j.label) || pick(ENTRY[s(j.kind)] ?? ENTRY[s(j.sourceType)] ?? codeWords(j.sourceType || j.kind), ctx.lang);
async function journals(ctx: Ctx): Promise<WireRow[]> {
  const [list, accounts, m] = await Promise.all([bill('ledger/journals', { limit: 100 }), ledgerAccounts().catch(() => []), money(ctx)]);
  const names = new Map(accounts.map((a) => [a.code, a.name]));
  return rowsOf(list).map((j) => {
    const lines = rowsOf(j.lines), total = lines.reduce((t, l) => t + n(l.debitMinor), 0);
    return {
      id: s(j.journalId), title: entryName(j, ctx), sub: join(m.show(total, j.currency), showDateTime(s(j.postedAt), ctx.lang)), status: { label: 'Posted|Comptabilisée', tone: 'ok' },
      facts: lines.map((l) => [`${s(l.accountCode)} ${names.get(s(l.accountCode)) ?? ''}`.trim(), n(l.debitMinor) ? `${say(ctx, 'Debit', 'Débit')} ${m.show(l.debitMinor, j.currency)}` : `${say(ctx, 'Credit', 'Crédit')} ${m.show(l.creditMinor, j.currency)}`]),
      raw: { ...j, names: Object.fromEntries(names) },
    };
  });
}
async function journalDoc(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const j = rawOf(row), m = await money(ctx), names = (j.names ?? {}) as Record<string, string>;
  return { facts: [['Entry|Écriture', row?.title ?? ''], ['Date|Date', showDateTime(s(j.postedAt), ctx.lang)]], head: ['Account|Compte', 'Name|Intitulé', 'Debit|Débit', 'Credit|Crédit'], lines: rowsOf(j.lines).map((l) => [s(l.accountCode), names[s(l.accountCode)] ?? '', n(l.debitMinor) ? m.show(l.debitMinor, j.currency) : '', n(l.creditMinor) ? m.show(l.creditMinor, j.currency) : '']) };
}
const TRIAL: DocWire = {
  kind: 'doc',
  load: async (ctx) => {
    const [list, m] = await Promise.all([bill('ledger/trial-balance'), money(ctx)]);
    const rows = rowsOf(list), cur = [...new Set(rows.map((r) => s(r.currency)))];
    const sum = (c: string, k: string) => m.show(rows.filter((r) => s(r.currency) === c).reduce((t, r) => t + n(r[k]), 0), c);
    return {
      facts: [['Up to|Jusqu’au', showDate(hospitalToday(), ctx.lang)]], head: ['Account|Compte', 'Name|Intitulé', 'Debit|Débit', 'Credit|Crédit'],
      lines: rows.map((r) => [s(r.accountCode), s(r.name), n(r.debitMinor) ? m.show(r.debitMinor, r.currency) : '', n(r.creditMinor) ? m.show(r.creditMinor, r.currency) : '']),
      totals: cur.flatMap((c): [string, string][] => [['Total debit|Total débit', sum(c, 'debitMinor')], ['Total credit|Total crédit', sum(c, 'creditMinor')]]),
    };
  },
};

// ---------------------------------------------------------------- bank reconciliation

const reconciled = (r: Rec, m: Money, ctx: Ctx): WireRow => ({
  id: s(r.reconciliationId), title: s(r.accountName) || s(r.accountCode), sub: join(/^\d{4}-\d\d-\d\d$/.test(s(r.periodLabel)) ? showDate(s(r.periodLabel), ctx.lang) : s(r.periodLabel), m.show(r.statementEndingMinor, r.currency)),
  status: r.status === 'CLOSED' ? { label: 'Closed|Clôturé', tone: 'ok' } : { label: 'To finish|À terminer', tone: 'warn' },
  facts: [['Bank balance|Solde bancaire', m.show(r.statementEndingMinor, r.currency)], ['Book balance|Solde comptable', m.show(r.bookBalanceMinor, r.currency)], ['Difference|Écart', r.differenceMinor == null ? '' : m.show(r.differenceMinor, r.currency)], ['Lines ticked|Lignes pointées', s(r.clearedCount)], ['Closed|Clôturé le', showDateTime(s(r.closedAt), ctx.lang)], ['Explanation|Explication', s(r.closeNote)]], raw: r,
});

// ---------------------------------------------------------------- waiting for my approval

const DECISION: WireField = { l: 'Decision|Décision', ty: 'select', req: true, o: ['Approve|Accorder', 'Refuse|Refuser'] };
/** Everything else waiting in the finance office: tills, draft invoices, disputes, prices. */
async function office(ctx: Ctx): Promise<WireRow[]> {
  const [reads, m] = await Promise.all([readable<unknown>([bill('shifts', { status: 'SUBMITTED' }), bill('shifts', { status: 'OPEN' }), invoices(ctx, 'DRAFT'), bill('disputes'), priceOptions(ctx), mx.get('insurance', 'insurance/payers', { limit: 100 })]), money(ctx)]);
  // Finance decides what its own rights allow: a line it could only be refused on is not shown.
  const mayDo = await myRights(), may = (right: string) => !mayDo || mayDo.includes(right);
  const disputes = rowsOf(reads[3]).filter((d) => d.status === 'OPEN');
  // A dispute carries only the number of its invoice: who and how much come from the invoice itself.
  const named = disputes.length ? await invoices(ctx).catch(() => [] as WireRow[]) : [], billed = new Map(named.map((i) => [i.id, i]));
  const shifts = [...rowsOf(reads[0]), ...rowsOf(reads[1])].filter((x) => x.canClose === true && x.mine !== true);
  const mark = (r: WireRow, kind: string, tag: string, what: string): WireRow => ({ ...r, id: `${kind}:${r.id}`, title: join(what, r.title), tags: tag ? [tag] : [], raw: { ...rawOf(r), kind } });
  return [
    ...shifts.map((x) => mark(shiftRow(x, m, ctx, s(x.shiftNumber)), 'shift', 'Shifts', say(ctx, 'Cashier shift', 'Caisse'))),
    ...((may('m19:issue') && (reads[2] as WireRow[] | null)) || []).map((i) => mark(i, 'invoice', 'Invoices', say(ctx, 'Draft invoice', 'Facture en brouillon'))),
    ...disputes.map((d) => {
      const i = billed.get(s(d.invoiceId)), no = docNo('INV', rawOf(i ?? null).invoiceNumber);
      return mark({
        id: s(d.disputeId), title: s(d.reason), sub: join(no, i?.title, showDateTime(s(d.raisedAt), ctx.lang)), status: { label: 'Disputed|En litige', tone: 'bad' },
        facts: i && [['Patient|Patient', i.title], ['Invoice|Facture', no], ...(i.facts ?? [])], raw: d,
      }, 'dispute', 'Disputes', say(ctx, 'Dispute', 'Litige'));
    }),
    ...((reads[4] as WireRow[] | null) ?? []).map((p) => mark(p, 'price', 'Prices', say(ctx, 'New price', 'Nouveau tarif'))),
    ...rowsOf(reads[5]).filter((p) => p.status === 'DRAFT').map((p) => mark({
      id: s(p.id), title: s(p.name), sub: join(s(p.plan_name), p.patient_share_percent != null && `${say(ctx, 'hospital is paid', 'hôpital payé')} ${100 - n(p.patient_share_percent)} %`), status: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' },
      facts: [['Covers|Couvre', s(p.covers)], ['Does not cover|Ne couvre pas', s(p.exclusions)]], raw: p,
    }, 'payer', '', say(ctx, 'New insurer', 'Nouvel assureur'))),
  ];
}
const kindOf = (id: string) => id.slice(0, id.indexOf(':')), refOf = (id: string) => id.slice(id.indexOf(':') + 1);
const versions = new Map<string, number>();
/** Sends a yes or no to the service the request came from. */
async function decide(ctx: Ctx, id: string, yes: boolean, why: string, key: string): Promise<Outcome> {
  const kind = kindOf(id), ref = seg(refOf(id));
  if (kind === 'price') await send(ctx, `config/tariff-prices/${ref}/${yes ? 'approve' : 'retire'}`, yes ? { replacesCurrent: true } : {}, key); // approving a changed price ends the old one in the same step
  else if (kind === 'payer') {
    if (!yes && !why.trim()) return refuse(ctx, 'Write the reason.', 'Écrivez le motif.');
    // What was read stays with the entry: sent again after a lost answer it names the same version.
    if (!versions.has(key)) versions.set(key, n(rowsOf(await mx.get('insurance', 'insurance/payers', { limit: 100 })).find((p) => s(p.id) === refOf(id))?.version));
    const v = versions.get(key), body = yes ? { expectedVersion: v, target: 'ACTIVE' } : { expectedVersion: v, reason: why.trim().slice(0, 500) };
    await mx.command('insurance', 'POST', `insurance/payers/${ref}/${yes ? 'status' : 'refuse'}`, body, key).catch((e: unknown) => explain(e, ctx.lang));
  } else if (kind === 'dispute') {
    if (!why.trim()) return refuse(ctx, 'Write the reason: it closes the dispute.', 'Écrivez le motif : il clôt le litige.');
    await send(ctx, `disputes/${ref}/resolve`, { outcome: yes ? 'UPHELD' : 'REJECTED', resolutionRef: why.trim().slice(0, 160) }, key);
  } else if (kind === 'invoice') {
    if (!yes) return refuse(ctx, 'A draft invoice is not refused here. Ask billing to correct it.', 'Un brouillon ne se refuse pas ici. Demandez à la facturation de le corriger.');
    await send(ctx, `invoices/${ref}/issue`, {}, key);
  } else return refuse(ctx, 'Use Close a cashier shift for this one.', 'Utilisez Clôturer une caisse pour celle-ci.');
  return done(yes ? 'Approved.|Accordé.' : 'Refused.|Refusé.');
}
const officeOptions = (shift: boolean) => async (ctx: Ctx): Promise<Option[]> => (await office(ctx)).filter((r) => (kindOf(r.id) === 'shift') === shift).map((r) => ({ value: r.id, label: join(r.title, r.sub) }));
async function closeShift(ctx: Ctx, id: string, typed: string, why: string, key: string): Promise<Outcome> {
  const x = await bill<unknown>('shifts').then((l) => rowsOf(l).find((r) => s(r.shiftId) === id));
  if (!x) return refuse(ctx, 'This shift is no longer in the list. Refresh and try again.', 'Cette caisse n’est plus dans la liste. Actualisez et réessayez.');
  // The version is not sent: a retry of the same entry must carry the same words, and the service already refuses a closed shift.
  const r = await send(ctx, `shifts/${seg(id)}/close`, { countedCashMinor: await amount(ctx, typed, x.currency, true), varianceReason: why.trim().slice(0, 240) }, key);
  const m = await money(ctx), d = n(r.varianceMinor);
  return done(d ? `Closed. Difference ${m.show(d, x.currency)}.|Clôturée. Écart ${m.show(d, x.currency)}.` : 'Closed, no difference.|Clôturée, sans écart.');
}

// ---------------------------------------------------------------- setup

const SETUP: Record<string, string> = { 'charge-codes': 'Charge code|Code de frais', 'tender-types': 'Way of paying|Mode de paiement', 'tax-rates': 'Tax rate|Taux de taxe', 'ledger-accounts': 'Ledger account|Compte comptable', 'system-accounts': 'System account|Compte système', 'clearance-policies': 'Clearance rule|Règle de sortie' };
/** What the billing service posts to by itself, and the type of account that fits. Without the one for suppliers no supplier bill can be approved. */
const ROLES: Record<string, [string, 'ASSET' | 'LIABILITY']> = {
  SUPPLIER_PAYABLE: ['Owed to suppliers|Dû aux fournisseurs', 'LIABILITY'], PATIENT_RECEIVABLE: ['Owed by patients|Dû par les patients', 'ASSET'], PAYER_RECEIVABLE: ['Owed by insurers|Dû par les assureurs', 'ASSET'],
  PAYER_SETTLEMENT_CLEARING: ['Insurer payments awaiting matching|Paiements des assureurs à rapprocher', 'ASSET'], PATIENT_DEPOSITS: ['Patient advances held|Avances des patients', 'LIABILITY'], TAX_PAYABLE: ['Tax owed|Taxes dues', 'LIABILITY'],
};
/** The roles nobody has set or proposed yet: a role already set is not offered again, the service would refuse it. */
const openRoles = async (ctx: Ctx): Promise<Option[]> => {
  const set = rowsOf(await bill('config/system-accounts')).filter((r) => r.status !== 'RETIRED').map((r) => s(r.role));
  return Object.entries(ROLES).filter(([k]) => !set.includes(k)).map(([value, [label]]) => ({ value, label: pick(label, ctx.lang) }));
};
/** The own proposal waits for another person, unless the service says that this hospital lets one person decide on this list. */
const othersDecide = (r: Rec) => (r.proposedByMe === true || r.proposed_by_me === true) && r.ownDecisionAllowed !== true;
/** A new clearance rule keeps the other choices of the rule in force: a choice left out is stored as "yes" and no credit ceiling. A list that cannot be read stops the proposal. */
async function ruleInForce(): Promise<Rec> {
  const r = rowsOf(await bill('config/clearance-policies')).find((x) => x.status === 'ACTIVE');
  return r ? { routineCheck: r.routine_check, acceptInsurance: r.accept_insurance, acceptCredit: r.accept_credit, acceptExemption: r.accept_exemption, creditCurrency: r.credit_currency, maxCreditMinor: r.max_credit_minor } : {};
}
const setupRow = (kind: string, r: Rec, ctx: Ctx): WireRow => ({
  id: `${kind}:${s(r.code) || s(r.role) || s(r.policy_id)}`, title: join(ctx.lang === 'fr' ? SETUP[kind].split('|')[1] : SETUP[kind].split('|')[0], s(r.name) || s(r.description) || s(r.code) || (r.role ? pick(ROLES[s(r.role)]?.[0] ?? codeWords(r.role), ctx.lang) : '')), sub: join((s(r.name) || s(r.description)) && s(r.code), s(r.basis_ref)),
  status: othersDecide(r) ? { label: 'Another person decides|Une autre personne décide', tone: 'plain' } : { label: 'Waiting for approval|En attente d’accord', tone: 'warn' },
  facts: [['Rate|Taux', r.rate_bp == null ? '' : `${n(r.rate_bp) / 100} %`], ['Income account|Compte de produits', s(r.revenue_account_code)], ['Account|Compte', s(r.ledger_account_code) || s(r.account_code)], ['Longest cover, days|Couverture maximale, jours', s(r.max_coverage_days)]], raw: r,
});
const is = (what: string) => (v: Values) => v[0] === what;
const PROPOSE: FormWire = {
  fields: [
    { l: 'What|Quoi', ty: 'select', req: true, o: ['Charge code|Code de frais', 'Way of paying|Mode de paiement', 'Tax rate|Taux de taxe', 'Ledger account|Compte comptable', 'System account|Compte système', 'Clearance rule|Règle de sortie'] },
    { l: 'Code|Code', ty: 'text', req: true, when: (v) => !!v[0] && v[0] !== 'Clearance rule' && v[0] !== 'System account', hint: 'Short, without spaces|Court, sans espaces' },
    { l: 'Name|Intitulé', ty: 'text', req: true, when: (v) => v[0] === 'Charge code' || v[0] === 'Ledger account' },
    { l: 'Income account|Compte de produits', ty: 'select', req: true, options: accountOptions('REVENUE'), when: is('Charge code') },
    { l: 'Kind of payment|Nature du paiement', ty: 'select', req: true, o: ['Cash|Espèces', 'Mobile money|Mobile money', 'Card|Carte', 'Bank transfer|Virement bancaire', 'Other|Autre'], when: is('Way of paying') },
    { l: 'Account that receives the money|Compte qui reçoit l’argent', ty: 'select', req: true, options: accountOptions('ASSET'), when: is('Way of paying') },
    { l: 'Rate (%)|Taux (%)', ty: 'number', req: true, when: is('Tax rate') },
    { l: 'Type of account|Type de compte', ty: 'select', req: true, o: ['Asset|Actif', 'Liability|Passif', 'Equity|Capitaux', 'Revenue|Produit', 'Expense|Charge'], when: is('Ledger account') },
    { l: 'Longest cover (days)|Couverture maximale (jours)', ty: 'number', req: true, when: is('Clearance rule') },
    { l: 'Why|Pourquoi', ty: 'textarea', req: true, when: (v) => v[0] === 'Tax rate' || v[0] === 'Clearance rule' },
    { l: 'Used for|Utilisé pour', ty: 'select', req: true, options: openRoles, when: is('System account') },
    { l: 'Ledger account|Compte comptable', ty: 'select', req: true, options: async () => (await ledgerAccounts()).filter((a) => a.account_type === 'ASSET' || a.account_type === 'LIABILITY').map((a) => ({ value: a.code, label: `${a.code} ${a.name}` })), when: is('System account'), hint: 'Money owed to the hospital: an asset. Money the hospital owes: a liability.|Argent dû à l’hôpital : un actif. Argent que l’hôpital doit : un passif.' },
  ],
  note: 'It takes effect once it is approved.|Le changement prend effet une fois approuvé.',
  submit: async ({ values: v, key, ctx }) => {
    const code = (v[1] ?? '').trim().toUpperCase().replace(/\s+/g, '_'), why = (v[9] ?? '').trim().slice(0, 160);
    const whole = (t: string, by: number) => { const x = num(t), r = x === null ? NaN : Math.round(x * by); return Number.isFinite(r) && r >= 0 ? r : refuse(ctx, 'Check the number.', 'Vérifiez le nombre.'); };
    if (v[0] === 'System account') {
      const type = (await ledgerAccounts()).find((a) => a.code === v[11])?.account_type, needs = ROLES[v[10]]?.[1];
      if (!needs || type !== needs) return refuse(ctx, needs === 'LIABILITY' ? 'Choose a liability account for this.' : 'Choose an asset account for this.', needs === 'LIABILITY' ? 'Choisissez un compte de passif pour cela.' : 'Choisissez un compte d’actif pour cela.');
      await send(ctx, 'config/system-accounts', { role: v[10], accountCode: v[11] }, key);
      return done('Proposed. It waits for approval.|Proposé. En attente d’accord.');
    }
    const [kind, body]: [string, Rec] = v[0] === 'Charge code' ? ['charge-codes', { code, description: v[2].trim(), currency: await currency(ctx), revenueAccountCode: v[3] }]
      : v[0] === 'Way of paying' ? ['tender-types', { code, kind: v[4].toUpperCase().replace(' ', '_'), ledgerAccountCode: v[5] }]
        : v[0] === 'Tax rate' ? ['tax-rates', { code, rateBp: whole(v[6], 100), basisRef: why }]
          : v[0] === 'Ledger account' ? ['ledger-accounts', { code, name: v[2].trim(), accountType: v[7].toUpperCase(), normalSide: v[7] === 'Asset' || v[7] === 'Expense' ? 'DEBIT' : 'CREDIT' }]
            : ['clearance-policies', { ...(await ruleInForce()), maxCoverageDays: whole(v[8], 1), basisRef: why }];
    await send(ctx, `config/${kind}`, body, key);
    return done('Proposed. It waits for approval.|Proposé. En attente d’accord.');
  },
};
const setupStep = (step: 'approve' | 'retire', message: string): FormWire & { when: (r: WireRow) => boolean } => ({
  fields: [], when: (r) => !othersDecide(rawOf(r)),
  submit: async ({ row, key, ctx }) => { await send(ctx, `config/${kindOf(row!.id)}/${seg(refOf(row!.id))}/${step}`, {}, key); return done(message); },
});

const SLIP = missing('A deposit slip follows a transfer of cash, which is recorded on the hospital computer.|Le bordereau suit un versement, enregistré sur l’ordinateur de l’hôpital.');
const noon = (day: string) => hospitalInstant(day, '12:00');

export const SCREENS: ScreenMap = {
  'w-director-approvals': DECIDE,
  'w-ledger-entries': {
    list: { load: journals, empty: 'No entry yet.|Aucune écriture pour l’instant.' },
    actions: {
      'Print trial balance': TRIAL,
      'New journal entry': {
        fields: [{ l: 'Label|Libellé', ty: 'text', req: true }, { l: 'Debit account|Compte débité', ty: 'select', req: true, options: accountOptions() }, { l: 'Credit account|Compte crédité', ty: 'select', req: true, options: accountOptions() }, { l: 'Debit amount (FCFA)|Montant au débit (FCFA)', ty: 'number', req: true }, { l: 'Credit amount (FCFA)|Montant au crédit (FCFA)', ty: 'number', req: true }],
        note: 'The entry is posted at once and is never edited: a mistake is corrected by a reverse entry.|L’écriture est comptabilisée aussitôt et n’est jamais modifiée : une erreur se corrige par une écriture inverse.',
        check: (v) => [...(v[1] && v[1] === v[2] ? ['The two accounts must be different.|Les deux comptes doivent être différents.'] : []), ...(v[3] && v[4] && minorOf(v[3], 2) !== minorOf(v[4], 2) ? ['Debit and credit must be equal.|Le débit et le crédit doivent être égaux.'] : [])],
        submit: async ({ values: v, key, ctx }) => {
          const cur = await currency(ctx), sum = await amount(ctx, v[3], cur);
          await send(ctx, 'ledger/journals', { label: v[0].trim().slice(0, 240), currency: cur, lines: [{ accountCode: v[1], debitMinor: sum }, { accountCode: v[2], creditMinor: sum }] }, key);
          return done('Entry posted.|Écriture comptabilisée.');
        },
      },
    },
    rowActions: {
      'Ledger entries': { kind: 'doc', load: journalDoc }, 'Accounting journal': { kind: 'doc', load: journalDoc }, 'Trial balance': TRIAL,
      'Petty cash voucher': missing('Petty cash vouchers are numbered and printed on the hospital computer.|Les bons de petite caisse sont numérotés et imprimés sur l’ordinateur de l’hôpital.'),
      'Post entry': missing('Every entry in this list is already posted. The hospital’s system posts an entry when it is written.|Toutes les écritures de cette liste sont déjà comptabilisées. Le système de l’hôpital comptabilise dès la saisie.'),
    },
  },
  'w-bank-reconciliation': {
    list: { empty: 'No reconciliation yet.|Aucun rapprochement pour l’instant.', load: async (ctx) => { const [list, m] = await Promise.all([bill('reconciliations'), money(ctx)]); return rowsOf(list).slice(0, 200).map((r) => reconciled(r, m, ctx)); } },
    actions: {
      'New reconciliation': {
        fields: [{ l: 'Bank account|Compte bancaire', ty: 'select', req: true, options: async () => rowsOf(((await bill<Rec>('reconciliations')).ledgerAccounts ?? [])).map((a) => ({ value: s(a.code), label: `${s(a.code)} ${s(a.name)}` })) }, { l: 'Statement date|Date du relevé', ty: 'date', req: true }, { l: 'Closing balance FCFA|Solde de clôture FCFA', ty: 'number', req: true }],
        note: 'The statement itself is attached on the hospital computer.|Le relevé lui-même se joint sur l’ordinateur de l’hôpital.',
        submit: async ({ values: v, key, ctx }) => {
          await send(ctx, 'reconciliations', { accountCode: v[0], periodLabel: isoDate(v[1]), statementEndingMinor: await amount(ctx, v[2], await currency(ctx), true) }, key);
          return done('Reconciliation started.|Rapprochement commencé.');
        },
      },
    },
    rowActions: {
      'Match lines': {
        when: (r) => rawOf(r).status === 'OPEN', title: 'Close the reconciliation|Clôturer le rapprochement',
        fields: [{ l: 'Bank balance (FCFA)|Solde bancaire (FCFA)', ty: 'number', req: true }, { l: 'Explain any difference|Expliquer l’écart', ty: 'text', hint: 'Needed when the bank and the books differ|Nécessaire si la banque et les livres diffèrent' }],
        note: 'The book balance is worked out by the hospital’s system. Lines are ticked one by one on the hospital computer. A bank balance written at the start cannot be changed. A closed reconciliation never changes.|Le solde comptable est calculé par le système de l’hôpital. Les lignes se pointent une à une sur l’ordinateur de l’hôpital. Un solde bancaire inscrit au début ne peut plus être modifié. Un rapprochement clôturé ne change plus.',
        initial: async (ctx, row) => { const r = rawOf(row); return r.statementEndingMinor == null ? {} : { 0: (await money(ctx)).typed(r.statementEndingMinor, r.currency) }; },
        submit: async ({ values: v, row, key, ctx }) => {
          const r = rawOf(row);
          await send(ctx, `reconciliations/${seg(row!.id)}/close`, { statementEndingMinor: await amount(ctx, v[0], r.currency, true), note: v[1]?.trim() }, key);
          return done('Reconciliation closed.|Rapprochement clôturé.');
        },
      },
      'Bank reconciliation statement': { kind: 'doc', load: async (_ctx, row) => ({ facts: [['Account|Compte', row?.title ?? ''], ...(row?.facts ?? [])] }) },
      'Ledger entries': {
        kind: 'doc', load: async (ctx, row) => {
          const code = s(rawOf(row).accountCode), [list, m] = await Promise.all([bill('ledger/journals', { accountCode: code, limit: 100 }), money(ctx)]);
          return { facts: [['Account|Compte', row?.title ?? '']], head: ['Date|Date', 'Entry|Écriture', 'Debit|Débit', 'Credit|Crédit'], lines: rowsOf(list).flatMap((j) => rowsOf(j.lines).filter((l) => s(l.accountCode) === code).map((l) => [showDate(s(j.postedAt), ctx.lang), entryName(j, ctx), n(l.debitMinor) ? m.show(l.debitMinor, j.currency) : '', n(l.creditMinor) ? m.show(l.creditMinor, j.currency) : ''])) };
        },
      },
      'Bank or mobile money deposit slip': SLIP,
    },
  },
  'w-approvals': {
    list: { load: office, empty: 'Nothing is waiting for your approval.|Rien n’attend votre accord.' },
    actions: {
      'Approve or refuse': {
        fields: [{ l: 'Request|Demande', ty: 'select', req: true, options: officeOptions(false) }, DECISION, { l: 'Reason|Motif', ty: 'textarea' }],
        submit: ({ values: v, key, ctx }) => decide(ctx, v[0], v[1] === 'Approve', v[2] ?? '', key),
      },
      'Close a cashier shift': {
        fields: [{ l: 'Shift|Caisse', ty: 'select', req: true, options: officeOptions(true) }, { l: 'Counted FCFA|Compté FCFA', ty: 'number', req: true }, { l: 'Difference explained|Explication de l’écart', ty: 'textarea' }],
        submit: ({ values: v, key, ctx }) => closeShift(ctx, refOf(v[0]), v[1], v[2] ?? '', key),
      },
    },
    rowActions: {
      'Approve or refuse|Accorder ou refuser': { when: (r) => kindOf(r.id) !== 'shift', fields: [DECISION, { l: 'Reason|Motif', ty: 'textarea' }], submit: ({ values: v, row, key, ctx }) => decide(ctx, row!.id, v[0] === 'Approve', v[1] ?? '', key) },
      'Close this shift|Clôturer cette caisse': { when: (r) => kindOf(r.id) === 'shift', fields: [{ l: 'Counted FCFA|Compté FCFA', ty: 'number', req: true }, { l: 'Difference explained|Explication de l’écart', ty: 'textarea' }], submit: ({ values: v, row, key, ctx }) => closeShift(ctx, refOf(row!.id), v[0], v[1] ?? '', key) },
    },
  },
  'w-expenses': {
    list: { load: (ctx) => bills(ctx), empty: 'No supplier bill yet.|Aucune facture fournisseur.' },
    actions: {
      'New bill': {
        fields: [{ l: 'Supplier|Fournisseur', ty: 'text', req: true }, { l: 'Invoice number|Numéro de facture', ty: 'text' }, { l: 'Kind of expense|Nature de la dépense', ty: 'select', req: true, options: accountOptions('EXPENSE') }, { l: 'What it is for|Objet', ty: 'text', req: true }, { l: 'Amount without tax FCFA|Montant hors taxe FCFA', ty: 'number', req: true }, { l: 'Tax on the bill FCFA|Taxe sur la facture FCFA', ty: 'number' }, { l: 'Date of the bill|Date de la facture', ty: 'date', req: true }, { l: 'Due date|Échéance', ty: 'date', req: true }],
        note: 'Another person approves the bill before it is paid. The scan is attached on the hospital computer.|Une autre personne approuve la facture avant paiement. Le scan se joint sur l’ordinateur de l’hôpital.',
        initial: () => ({ 6: typedDate(hospitalToday()) }),
        submit: async ({ values: v, key, ctx }) => {
          const cur = await currency(ctx), net = await amount(ctx, v[4], cur), tax = v[5]?.trim() ? await amount(ctx, v[5], cur, true) : 0;
          await send(ctx, 'expenses', { vendorName: v[0].trim(), billNumber: v[1]?.trim(), categoryCode: v[2], description: v[3].trim(), billDate: noon(v[6]), dueDate: noon(v[7]), netMinor: net, taxMinor: tax, vatMode: tax ? 'CUSTOM' : 'EXEMPT', currency: cur }, key);
          return done('Bill recorded. It waits for approval.|Facture enregistrée. En attente d’accord.');
        },
      },
      'Record a payment': {
        fields: [{ l: 'Bill|Facture', ty: 'select', req: true, options: async (ctx) => (await bills(ctx, 'APPROVED')).filter((b) => rawOf(b).canPay === true).map((b) => ({ value: b.id, label: join(b.title, b.sub) })) }, { ...METHOD, l: 'Way of paying|Mode de paiement' }, PAY_REF],
        submit: ({ values: v, key, ctx }) => payBill(ctx, v[0], v[1], v[2], undefined, key),
      },
      'Print bills due': { kind: 'doc', load: async (ctx) => { const m = await money(ctx); return { lines: (await bills(ctx)).filter((b) => rawOf(b).status !== 'PAID').map((b) => { const e = rawOf(b); return [b.title, s(e.vendorBillNumber) || s(e.voucherNumber), showDate(s(e.dueDate), ctx.lang), m.show(e.totalMinor, e.currency)]; }) }; } },
    },
    rowActions: {
      'Approve bill|Accorder la facture': { when: (r) => rawOf(r).canApprove === true, fields: [], submit: async ({ row, key, ctx }) => { await send(ctx, `expenses/${seg(row!.id)}/approve`, { expectedVersion: rawOf(row).version }, key); return done('Approved.|Accordée.'); } },
      'Record payment|Enregistrer paiement': { when: (r) => rawOf(r).canPay === true, fields: [{ ...METHOD, l: 'Way of paying|Mode de paiement' }, PAY_REF], submit: ({ values: v, row, key, ctx }) => payBill(ctx, row!.id, v[0], v[1], rawOf(row).version, key) },
    },
  },
  'w-months': {
    list: { empty: 'No month is closed yet.|Aucun mois n’est encore clôturé.', load: async (ctx) => rowsOf(await bill('ledger/periods')).slice(0, 120).map((p) => ({ id: s(p.period), title: `${s(p.period).slice(5, 7)}/${s(p.period).slice(0, 4)}`, sub: s(p.note), status: { label: 'Closed|Clôturé', tone: 'ok' as Tone }, facts: [['Closed on|Clôturé le', showDateTime(s(p.lockedAt), ctx.lang)]], raw: p })) },
    actions: {
      'Ask to close a month': {
        title: 'Close a month|Clôturer un mois', submitLabel: 'Close this month|Clôturer ce mois',
        fields: [{ l: 'Month|Mois', ty: 'month', req: true }, { l: 'All shifts closed|Toutes les caisses clôturées', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }, { l: 'Note|Note', ty: 'textarea' }],
        note: 'The month closes at once and cannot be opened again. No entry can be added to it.|Le mois est clôturé aussitôt et ne peut plus être rouvert. Aucune écriture ne peut y être ajoutée.',
        check: (v) => (v[1] === 'No' ? ['Close every cashier shift first.|Clôturez d’abord toutes les caisses.'] : []),
        submit: async ({ values: v, key, ctx }) => { await send(ctx, 'ledger/periods', { period: isoMonth(v[0]), note: v[2]?.trim() }, key); return done('Month closed.|Mois clôturé.'); },
      },
      'Print trial balance': TRIAL,
    },
  },
  'w-billing-setup': {
    list: {
      empty: 'No change is waiting for approval.|Aucun changement n’attend d’accord.',
      load: async (ctx) => { const kinds = Object.keys(SETUP), reads = await readable<unknown>(kinds.map((k) => bill(`config/${k}/page`, { status: 'DRAFT', limit: 50 }))); return reads.flatMap((r, i) => rowsOf(r).map((x) => setupRow(kinds[i], x, ctx))); },
    },
    actions: { 'Propose a change': PROPOSE },
    rowActions: { 'Approve|Accorder': setupStep('approve', 'Approved.|Accordé.'), 'Refuse|Refuser': setupStep('retire', 'Refused.|Refusé.') },
  },
};

const decisions = async (ctx: Ctx) => { const all = await asks(ctx); return carry(all.filter((a) => !a.mine), all); };
export const HOME: HomeWire = async (ctx) => {
  const got = await readable<unknown>([decisions(ctx), bill('shifts', { status: 'SUBMITTED' }), bill('expenses', { status: 'APPROVED', limit: 100 }), bill('reconciliations', { status: 'OPEN' })]); const [waiting, shifts, due, recon] = got;
  return [...[
    { label: 'Decisions waiting for you|Décisions en attente de vous', count: (waiting as Ask[] | null)?.length ?? 0, screen: 'w-director-approvals', tone: 'warn' as Tone },
    { label: 'Cashier shifts to close|Caisses à clôturer', count: rowsOf(shifts).length, screen: 'w-approvals', tone: 'warn' as Tone },
    { label: 'Supplier bills to pay|Factures fournisseurs à payer', count: rowsOf(due).length, screen: 'w-expenses', tone: 'info' as Tone },
    { label: 'Reconciliations to finish|Rapprochements à terminer', count: rowsOf(recon).length, screen: 'w-bank-reconciliation', tone: 'info' as Tone },
  ].filter((x) => x.count > 0), ...new Set([...unreadIn(got), ...unreadIn((waiting as Ask[] | null) ?? [])])];
};
