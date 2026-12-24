/** Billing office: patient accounts, charges, invoices, disputes; and the price list shared with the cash desk and finance. */
import type { Ctx, DocData, HomeWire, Option, ScreenMap, ScreenWire, Tone, WireField, WireRow } from '../types';
import { join, num, showDate, showDateTime } from '../util';
import { invoiceDoc } from './cashier';
import { NO_PROFILE, PATIENT, amount, bill, codeWords, currency, docNo, missing, money, n, nameOf, nameless, onePatient, people, pick, rawOf, readable, refuse, rowsOf, s, say, seg, send, tenderName, type Money, type Person, type Rec } from './kit';
import { numbered } from './print';
import { unreadIn } from '../unread';

const asked = (r: Rec, done: string) => ({ kind: 'sent' as const, message: r.status === 'REQUESTED' ? 'Asked. Another person decides.|Demandé. Une autre personne décide.' : done });

// ---------------------------------------------------------------- accounts

const debts = (kind = 'ALL') => bill<Rec>('worklists/patient-debt', { kind, limit: 200 });
const accountName = (who: Map<string, Person>, a: Rec, ctx: Ctx) => nameOf(who, a.patientRef, ctx, a.patientName);
async function accounts(ctx: Ctx): Promise<WireRow[]> {
  const [list, m] = await Promise.all([debts(), money(ctx)]), who = await nameless(rowsOf(list));
  return rowsOf(list).map((a) => ({
    id: s(a.accountId), title: accountName(who, a, ctx),
    sub: join(a.isAdmitted === true && (join(s(a.wardName), s(a.bedCode)) || say(ctx, 'Admitted', 'Hospitalisé')), `${say(ctx, 'Balance', 'Solde')} ${m.show(a.netPayableMinor, a.currency)}`),
    status: a.cleared === true ? { label: 'Settled|Soldé', tone: 'ok' } : { label: 'Owes money|Doit de l’argent', tone: 'warn' },
    facts: [['Not billed yet|Pas encore facturé', m.show(a.unbilledWipMinor, a.currency)], ['On draft invoices|Sur factures en brouillon', m.show(a.draftedMinor, a.currency)], ['Billed and due|Facturé et dû', m.show(a.billedDueMinor, a.currency)],
      ['Deposits held|Avances détenues', m.show(a.depositsHeldMinor, a.currency)], ['Balance to pay|Solde à payer', m.show(a.netPayableMinor, a.currency)], ['Opened|Ouvert le', showDateTime(s(a.openedAt), ctx.lang)]],
    raw: a,
  }));
}
const accountOptions = (kind?: string) => async (ctx: Ctx): Promise<Option[]> => {
  const [list, m] = await Promise.all([debts(kind), money(ctx)]), who = await nameless(rowsOf(list));
  return rowsOf(list).map((a) => ({ value: s(a.accountId), label: join(accountName(who, a, ctx), s(a.wardName), m.show(a.netPayableMinor, a.currency)) }));
};
const ACCOUNT: WireField = { l: 'Patient|Patient', ty: 'select', req: true, options: accountOptions() };

const CHARGE: Record<string, { label: string; tone: Tone }> = {
  CALCULATED: { label: 'Captured|Saisi', tone: 'info' }, POSTED: { label: 'Posted|Validé', tone: 'ok' }, INVOICED: { label: 'On an invoice|Sur une facture', tone: 'plain' }, REVERSED: { label: 'Reversed|Annulé', tone: 'bad' },
};
async function statement(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const a = rawOf(row), [d, m] = await Promise.all([bill<Rec>(`accounts/${seg(s(a.accountId))}`), money(ctx)]);
  const word = (st: unknown) => CHARGE[s(st)]?.label ?? codeWords(st);
  return {
    facts: [['Patient|Patient', row?.title ?? ''], ...(row?.facts ?? [])],
    head: ['Date|Date', 'Item|Désignation', 'Amount|Montant', 'State|État'],
    lines: rowsOf(d.charges).map((c) => [showDate(s(c.createdAt), ctx.lang), join(s(c.description), n(c.quantity) > 1 && `× ${n(c.quantity)}`), m.show(c.amountMinor ?? c.netMinor, c.currency ?? a.currency), word(c.status)]),
  };
}
/** What the account stands at now. It is no invoice, and says so. */
async function interim(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const id = row!.id, [d, m, now] = await Promise.all([bill<Rec>(`accounts/${seg(id)}`), money(ctx), debts()]);
  // The balance as it is now: a charge may have come since the list was read.
  const a = rowsOf(now).find((x) => s(x.accountId) === id) ?? refuse(ctx, 'This account is no longer in the list. Open the page again.', 'Ce compte n’est plus dans la liste. Rouvrez la page.');
  return {
    facts: [['Patient|Patient', row?.title ?? '']], head: ['Date|Date', 'Item|Désignation', 'Amount|Montant'],
    lines: rowsOf(d.charges).filter((c) => c.status !== 'REVERSED').map((c) => [showDate(s(c.createdAt), ctx.lang), join(s(c.description), n(c.quantity) > 1 && `× ${n(c.quantity)}`), m.show(c.netMinor ?? c.amountMinor, c.currency ?? a.currency)]),
    totals: [['Not billed yet|Pas encore facturé', m.show(a.unbilledWipMinor, a.currency)], ['Billed and due|Facturé et dû', m.show(a.billedDueMinor, a.currency)], ['Deposits held|Avances détenues', m.show(a.depositsHeldMinor, a.currency)], ['Balance to pay|Solde à payer', m.show(a.netPayableMinor, a.currency)]],
    text: [say(ctx, 'This is not a final invoice.', 'Ceci n’est pas une facture définitive.')],
  };
}
async function advanceDoc(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const [list, m] = await Promise.all([bill('deposits', { limit: 200 }), money(ctx)]), mine = rowsOf(list).filter((d) => s(d.accountId) === row?.id);
  if (!mine.length) return refuse(ctx, 'No advance was paid on this account.', 'Aucune avance n’a été payée sur ce compte.');
  return { facts: [['Patient|Patient', row?.title ?? '']], head: ['Receipt|Reçu', 'Date|Date', 'Way of paying|Mode de paiement', 'Amount|Montant', 'Left|Reste'], lines: mine.map((d) => [docNo('DEP', d.receiptNumber), showDate(s(d.issuedAt), ctx.lang), tenderName(d.tenderCode, ctx.lang), m.show(d.amountMinor, d.currency), m.show(d.availableMinor, d.currency)]) };
}
/** The account's newest invoice that was issued. */
async function newestInvoice(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const d = await bill<Rec>(`accounts/${seg(s(rawOf(row).accountId))}`);
  const i = rowsOf(d.invoices).filter((x) => x.status === 'ISSUED' || x.status === 'SETTLED').sort((x, y) => s(y.issuedAt).localeCompare(s(x.issuedAt)))[0];
  return i ? invoiceDoc(ctx, s(i.invoiceId), row?.title) : refuse(ctx, 'No invoice has been issued on this account yet.', 'Aucune facture n’a encore été émise sur ce compte.');
}
const draft = async (ctx: Ctx, accountId: string, key: string) => {
  await send(ctx, `accounts/${seg(accountId)}/invoices`, {}, key);
  return { kind: 'sent' as const, message: 'Draft invoice made. Another person issues it.|Facture en brouillon créée. Une autre personne l’émet.' };
};

// ---------------------------------------------------------------- charges

async function charges(ctx: Ctx): Promise<WireRow[]> {
  const [list, m] = await Promise.all([bill('worklists/uninvoiced', { limit: 200 }), money(ctx)]), who = await nameless(rowsOf(list));
  return rowsOf(list).slice(0, 200).map((c) => ({
    id: s(c.chargeId), title: s(c.description), sub: join(nameOf(who, c.patientRef, ctx, c.patientName), n(c.quantity) > 1 && `× ${n(c.quantity)}`, m.show(c.amountMinor, c.currency)),
    status: CHARGE[s(c.status)], facts: [['Captured on|Saisi le', showDateTime(s(c.createdAt), ctx.lang)]], tags: [c.status === 'POSTED' ? 'Posted' : 'Captured'], raw: c,
  }));
}
const chargeOptions = async (ctx: Ctx): Promise<Option[]> => (await charges(ctx)).map((c) => ({ value: c.id, label: join(c.sub?.split(' · ')[0], c.title) }));
/** Which service of the hospital a price belongs to, as the billing service names the source of a charge. */
const SOURCE: Record<string, string> = { CONSULTATION: 'CONSULTATION', LABORATORY: 'LAB_TEST', IMAGING: 'IMAGING', PHARMACY: 'DISPENSE', PROCEDURES: 'PROCEDURE' };
/** The one item in force a typed name stands for. */
async function oneItem(ctx: Ctx, typed: string): Promise<Rec> {
  const found = rowsOf(await bill('price-list', { q: typed.trim(), inForce: true, limit: 25 }));
  const same = found.filter((p) => [p.description, p.descriptionFr, p.chargeCode].some((x) => s(x).trim().toLowerCase() === typed.trim().toLowerCase()));
  const hit = same.length === 1 ? same : found;
  if (hit.length === 1) return hit[0];
  if (!hit.length) return refuse(ctx, 'No service of the price list has this name.', 'Aucune prestation du tarif ne porte ce nom.');
  const list = hit.slice(0, 5).map((p) => itemName(p, ctx)).join('; ');
  return refuse(ctx, `Several services match: ${list}. Write the full name.`, `Plusieurs prestations correspondent : ${list}. Écrivez le nom complet.`);
}
const itemName = (p: Rec, ctx: Ctx) => (ctx.lang === 'fr' && s(p.descriptionFr)) || s(p.description);

// ---------------------------------------------------------------- invoices

const INVOICE: Record<string, { label: string; tone: Tone; tag: string }> = {
  DRAFT: { label: 'Draft|Brouillon', tone: 'info', tag: 'Draft' }, ISSUED: { label: 'Issued|Émise', tone: 'warn', tag: 'Issued' }, SETTLED: { label: 'Paid|Payée', tone: 'ok', tag: 'Paid' }, CANCELLED: { label: 'Cancelled|Annulée', tone: 'plain', tag: '' },
};
export async function invoices(ctx: Ctx, status?: string): Promise<WireRow[]> {
  const [list, m] = await Promise.all([bill('invoices', { status, limit: 200 }), money(ctx)]);
  const all = rowsOf(list), who = await people(all.map((i) => i.patientRef));
  return all.map((i) => {
    const st = INVOICE[s(i.status)], open = i.disputeOpen === true;
    return {
      id: s(i.invoiceId), title: nameOf(who, i.patientRef, ctx), sub: join(docNo('INV', i.invoiceNumber) || say(ctx, 'Draft', 'Brouillon'), m.show(i.totalMinor, i.currency)),
      status: open ? { label: 'Disputed|En litige', tone: 'bad' } : st ? { label: st.label, tone: st.tone } : { label: codeWords(i.status) },
      facts: [['Total|Total', m.show(i.totalMinor, i.currency)], ['Paid|Payé', m.show(i.paidMinor, i.currency)], ['Insurer’s share|Part de l’assureur', m.show(i.payerAllocatedMinor, i.currency)], ['Balance to pay|Solde à payer', m.show(i.patientDueMinor, i.currency)], ['Issued|Émise le', showDateTime(s(i.issuedAt), ctx.lang)], ['Pay by|À payer avant', showDate(s(i.dueDate), ctx.lang)]],
      tags: [st?.tag ?? '', open ? 'Disputed' : ''].filter(Boolean), raw: i,
    };
  });
}
const disputable = async (ctx: Ctx): Promise<Option[]> => (await invoices(ctx)).filter((i) => ['ISSUED', 'SETTLED'].includes(s(rawOf(i).status)) && rawOf(i).disputeOpen !== true).map((i) => ({ value: i.id, label: join(i.sub, i.title) }));

// ---------------------------------------------------------------- price list

const PRICE: Record<string, { label: string; tone: Tone }> = { ACTIVE: { label: 'In force|En vigueur', tone: 'ok' }, DRAFT: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, RETIRED: { label: 'Retired|Retiré', tone: 'plain' } };
/** The groups of the price list (Java PriceListSql.GROUPS). */
const GROUP: Record<string, string> = {
  CONSULTATION: 'Consultation', LABORATORY: 'Laboratory|Laboratoire', IMAGING: 'Imaging|Imagerie', PHARMACY: 'Pharmacy|Pharmacie', PROCEDURES: 'Procedures|Actes', WARD: 'Ward|Hospitalisation', THEATRE: 'Theatre|Bloc opératoire',
  MATERNITY: 'Maternity|Maternité', OTHER: 'Other|Autre',
};
const priceRow = (p: Rec, m: Money, ctx: Ctx): WireRow => ({
  id: s(p.priceId), title: itemName(p, ctx), sub: join(m.show(p.unitPriceMinor, p.currency), pick(GROUP[s(p.group)] ?? codeWords(p.group), ctx.lang)), status: PRICE[s(p.status)] ?? { label: codeWords(p.status) },
  facts: [['Code|Code', s(p.chargeCode)], ['Price|Tarif', m.show(p.unitPriceMinor, p.currency)], ['From|À partir du', showDate(s(p.effectiveFrom), ctx.lang)], ['Until|Jusqu’au', showDate(s(p.effectiveUntil), ctx.lang)], ['Reason|Motif', s(p.basisRef)]],
  raw: p,
});
const readPrices = async (ctx: Ctx, q?: string) => { const [r, m] = await Promise.all([bill('price-list', { q, limit: 200, sort: 'name' }), money(ctx)]); return rowsOf(r).map((p) => priceRow(p, m, ctx)); };
export const priceOptions = async (ctx: Ctx): Promise<WireRow[]> => { const [r, m] = await Promise.all([bill('price-list', { status: 'DRAFT', limit: 200 }), money(ctx)]); return rowsOf(r).map((p) => priceRow(p, m, ctx)); };
const tariff = async (ctx: Ctx): Promise<DocData> => {
  const [r, m] = await Promise.all([bill('price-list', { inForce: true, limit: 200, sort: 'name' }), money(ctx)]);
  const total = n((r as Rec).total), rows = rowsOf(r);
  return { lines: rows.map((p) => [s(p.chargeCode), itemName(p, ctx), m.show(p.unitPriceMinor, p.currency)]), text: total > rows.length ? [say(ctx, `The first ${rows.length} of ${total} prices. The whole list is printed on the hospital computer.`, `Les ${rows.length} premiers tarifs sur ${total}. La liste entière s’imprime sur l’ordinateur de l’hôpital.`)] : [] };
};
const QUOTE = missing('The hospital’s system keeps no list of services for a quote. Add the services to the patient’s account, then use “Proforma estimate”.|Le système de l’hôpital ne garde pas de liste de prestations pour un devis. Ajoutez les prestations au compte du patient, puis utilisez « Facture proforma ».');
const PROFORMA = numbered('Proforma estimate|Facture proforma', (_row, v) => `proformas/${seg(v[0])}`, {
  fields: [ACCOUNT], note: 'An estimate from what is on the patient’s account now. It is not an invoice. The hospital’s system numbers and keeps this copy.|Une estimation d’après ce qui est au compte du patient en ce moment. Ce n’est pas une facture. Le système de l’hôpital numérote et garde cet exemplaire.',
});
const PRICES: ScreenWire = {
  list: { load: (ctx) => readPrices(ctx), search: { label: 'Service or medicine|Prestation ou médicament', min: 2, load: (ctx, q) => readPrices(ctx, q) }, empty: 'No price found.|Aucun tarif trouvé.' },
  actions: { 'New quotation for a patient': QUOTE, 'Preview quotation': PROFORMA },
  rowActions: {
    'Price list': { kind: 'doc', load: (ctx) => tariff(ctx) }, 'Print price list': { kind: 'doc', load: (ctx) => tariff(ctx) },
    'Proforma estimate': PROFORMA, 'New quotation for a patient': QUOTE, 'Preview quotation': PROFORMA,
    'Ask to change a price': {
      when: (r) => rawOf(r).status === 'ACTIVE',
      fields: [{ l: 'New price FCFA|Nouveau tarif FCFA', ty: 'number', req: true }, { l: 'Reason|Motif', ty: 'textarea', req: true }],
      note: 'The price changes only when another person approves it.|Le tarif ne change que lorsqu’une autre personne l’approuve.',
      submit: async ({ values, row, key, ctx }) => {
        const p = rawOf(row);
        // It applies from now, once approved.
        await send(ctx, 'config/tariff-prices', { chargeCode: p.chargeCode, currency: s(p.currency).trim(), unitPriceMinor: await amount(ctx, values[0], p.currency), effectiveFrom: startOf(key), basisRef: values[1].trim().slice(0, 160) }, key);
        return { kind: 'sent', message: 'Asked. It waits for approval.|Demandé. En attente d’accord.' };
      },
    },
  },
};
/** The cash desk and finance have the prices without the quote buttons, which only the billing office is drawn with. */
const PLAIN = Object.fromEntries(Object.entries(PRICES.rowActions!).filter(([k]) => !['Proforma estimate', 'New quotation for a patient', 'Preview quotation'].includes(k)));
const PRICES_ONLY: ScreenWire = { ...PRICES, actions: undefined, rowActions: PLAIN };
/** The same entry sent again must carry the same time, or the service would take it for another request. */
const starts = new Map<string, string>();
const startOf = (key: string) => { const t = starts.get(key) ?? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'); starts.set(key, t); return t; };

export const SCREENS: ScreenMap = {
  'w-price-list': PRICES, 'cashier:w-price-list': PRICES_ONLY, 'finance:w-price-list': PRICES_ONLY,
  'w-patient-accounts': {
    list: { load: accounts, empty: 'No open account.|Aucun compte ouvert.' },
    actions: {
      'Open account': {
        fields: [PATIENT],
        note: 'The visit and the payer are joined to the account by reception and insurance.|La visite et le payeur sont liés au compte par la réception et l’assurance.',
        submit: async ({ values, key, ctx }) => {
          const who = await onePatient(ctx, values[0]);
          await send(ctx, 'accounts', { patientRef: who.id, currency: await currency(ctx) }, key);
          return { kind: 'sent', message: `Account opened for ${who.label}.|Compte ouvert pour ${who.label}.` };
        },
      },
      'Charge ward days': {
        fields: [{ ...ACCOUNT, options: accountOptions('INPATIENTS') }],
        note: 'The hospital’s system counts the days in bed from the ward and uses the approved rate. Only patients in a bed who have an account are listed.|Le système de l’hôpital compte les jours de lit depuis le service et applique le tarif approuvé. Seuls les patients hospitalisés qui ont un compte sont proposés.',
        submit: async ({ values, key, ctx }) => {
          const r = await send(ctx, `folios/${seg(values[0])}/bed-accrual`, { quantity: 1 }, key);
          return { kind: 'sent', message: r.accruedCount === 0 ? 'Every ward day is already charged.|Tous les jours sont déjà facturés.' : 'Ward days charged.|Jours d’hospitalisation facturés.' };
        },
      },
      'Ask for a deposit': missing('The hospital’s system records a deposit when the cashier takes the money; it does not keep a request for one.|Le système de l’hôpital enregistre l’avance quand le caissier l’encaisse ; il ne garde pas de demande.'),
    },
    rowActions: {
      'Account statement': { kind: 'doc', load: statement }, 'Print statement': { kind: 'doc', load: statement }, 'Hospital invoice': { kind: 'doc', load: newestInvoice },
      'Interim bill': { kind: 'doc', load: interim },
      'Deposit receipt': { kind: 'doc', load: advanceDoc }, 'Open full profile': NO_PROFILE,
      'Raise invoice': {
        fields: [], note: 'Puts every posted charge of this account on a draft invoice. To add a service first, use Add a charge on the Charges page.|Met tous les frais validés de ce compte sur une facture en brouillon. Pour ajouter une prestation, utilisez Ajouter une prestation sur la page Prestations.',
        submit: ({ row, key, ctx }) => draft(ctx, row!.id, key),
      },
    },
  },
  'w-charges': {
    list: { load: charges, empty: 'No charge is waiting for an invoice.|Aucun frais n’attend une facture.' },
    actions: {
      'Add a charge': {
        fields: [ACCOUNT, { l: 'Item|Désignation', ty: 'text', req: true, hint: 'As written on the price list|Comme sur la liste des tarifs' }, { l: 'Quantity|Quantité', ty: 'number', req: true }],
        initial: () => ({ 2: '1' }),
        submit: async ({ values, key, ctx }) => {
          const q = num(values[2]);
          if (q === null || !Number.isInteger(q) || q < 1) return refuse(ctx, 'The quantity must be a whole number.', 'La quantité doit être un nombre entier.');
          const p = await oneItem(ctx, values[1]);
          await send(ctx, 'charges', { accountId: values[0], chargeCode: p.chargeCode, quantity: q, sourceKind: SOURCE[s(p.group)] ?? 'OTHER', sourceRef: `PHONE-${key}` }, key);
          return { kind: 'sent', message: `${itemName(p, { ...ctx, lang: 'en' })} added.|${itemName(p, { ...ctx, lang: 'fr' })} ajouté.` };
        },
      },
      'Reverse a charge': {
        fields: [{ l: 'Charge|Frais', ty: 'select', req: true, options: chargeOptions }, { l: 'Why|Pourquoi', ty: 'textarea', req: true }],
        submit: async ({ values, key, ctx }) => asked(await send(ctx, `charges/${seg(values[0])}/reverse`, { reason: values[1].trim().slice(0, 240) }, key), 'Charge reversed.|Frais annulé.'),
      },
    },
    rowActions: {
      'Post charge|Valider les frais': {
        when: (r) => rawOf(r).status === 'CALCULATED', fields: [], note: 'A posted charge can go on an invoice.|Des frais validés peuvent aller sur une facture.',
        submit: async ({ row, key, ctx }) => { await send(ctx, `charges/${seg(row!.id)}/post`, {}, key); return { kind: 'sent', message: 'Charge posted.|Frais validés.' }; },
      },
    },
  },
  'w-invoices': {
    list: { load: (ctx) => invoices(ctx), empty: 'No invoice yet.|Aucune facture pour l’instant.' },
    actions: {
      'New invoice': { fields: [ACCOUNT], note: 'Every posted charge of the account goes on the draft.|Tous les frais validés du compte vont sur le brouillon.', submit: ({ values, key, ctx }) => draft(ctx, values[0], key) },
      'Record a dispute': {
        fields: [{ l: 'Invoice number|Numéro de facture', ty: 'select', req: true, options: disputable }, { l: 'What the patient disputes|Ce que le patient conteste', ty: 'textarea', req: true }],
        submit: async ({ values, key, ctx }) => { await send(ctx, `invoices/${seg(values[0])}/disputes`, { reason: values[1].trim().slice(0, 240) }, key); return { kind: 'sent', message: 'Dispute recorded.|Litige enregistré.' }; },
      },
      'Print invoice list': { kind: 'doc', load: async (ctx) => ({ lines: (await invoices(ctx)).map((i) => [docNo('INV', rawOf(i).invoiceNumber), i.title, (i.sub ?? '').split(' · ').slice(-1)[0], i.status?.label ?? '']) }) },
    },
    rowActions: {
      'Hospital invoice|Facture': { kind: 'doc', load: (ctx, row) => invoiceDoc(ctx, row!.id, row!.title) },
      'Issue invoice|Émettre la facture': {
        when: (r) => rawOf(r).status === 'DRAFT', fields: [], note: 'The person who made the draft cannot issue it.|La personne qui a créé le brouillon ne peut pas l’émettre.',
        submit: async ({ row, key, ctx }) => { const r = await send(ctx, `invoices/${seg(row!.id)}/issue`, { expectedVersion: rawOf(row).version }, key); const no = docNo('INV', r.invoiceNumber); return { kind: 'sent', message: `Invoice issued. ${no}|Facture émise. ${no}` }; },
      },
    },
  },
};

export const HOME: HomeWire = async () => {
  const got = await readable<unknown>([bill('worklists/uninvoiced', { limit: 200 }), bill('invoices', { status: 'DRAFT', limit: 200 }), bill('disputes'), debts('UNCLEARED')]); const [open, drafts, disputes, owing] = got;
  return [...[
    { label: 'Charges to put on an invoice|Frais à facturer', count: n((open as Rec | null)?.total) || rowsOf(open).length, screen: 'w-charges', tone: 'warn' as Tone },
    { label: 'Draft invoices to issue|Factures en brouillon à émettre', count: rowsOf(drafts).length, screen: 'w-invoices', tone: 'info' as Tone },
    { label: 'Open disputes|Litiges ouverts', count: rowsOf(disputes).filter((d) => d.status === 'OPEN').length, screen: 'w-invoices', tone: 'bad' as Tone },
    { label: 'Accounts that still owe money|Comptes encore débiteurs', count: n((owing as Rec | null)?.total), screen: 'w-patient-accounts', tone: 'plain' as Tone },
  ].filter((x) => x.count > 0), ...unreadIn(got)];
};
