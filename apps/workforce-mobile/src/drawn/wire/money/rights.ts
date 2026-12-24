/**
 * The rights each money page and button needs, as the services check them (operations-core billing/*Service.java, insurance-core InsuranceStore and the
 * steps in V537, operations-core TransportBoardService). One table, so that a right changed in a service is changed in one place here.
 * '' is the page itself. A document only reads, so it needs what its page needs to be read.
 */
import type { Needs, ScreenMap, Wire } from '../types';

const READ = ['m19:read'], CASH = ['m19:cashier'], CAPTURE = ['m19:capture'], CONFIG = ['m19:config'], POST = ['m19:post'], CLAIMS = ['m20:read'], ANSWER = ['m20:auth_record'], ASK = ['m20:auth_request'];
const DECIDE = ['m19:refund_approve', 'm19:discount_approve', 'm19:coverage_approve'], SAME = ['m19:config_approve'];
const PRINT = ['m19:print'];
const BILL = { 'Take payment': CASH, 'Part payment': CASH, 'Use an advance': CASH };
const RIGHTS: Record<string, Record<string, Needs>> = {
  invoice: { '': CASH, ...BILL, 'Defer payment': ['m19:coverage_request'], 'Ask for a discount': CAPTURE, 'Insurance settlement': ['m19:payer_share', 'm19:payer'] },
  'w-take-payment': { '': CASH, ...BILL },
  'w-cash-queue': { '': CASH, ...BILL },
  'w-my-shift': { '': CASH, 'Open shift': CASH, 'Cash up and close': CASH, 'Hand over shift': CASH, 'Denomination count sheet': PRINT, 'Cash book': PRINT, 'Bank or mobile money deposit slip': PRINT },
  'w-direct-payment': { '': CASH, 'Take a direct payment': ['m19:cashier+patient:search'] },
  'w-receipts-refunds': { '': READ, 'Ask for a refund': ['m19:refund_request'], 'Raise a credit note': ['m19:cancel_invoice'], 'Reprint a receipt': PRINT, 'Print receipt': PRINT, 'Print exit pass': PRINT },
  'w-refunds': { '': READ, 'Pay the refund': CASH, 'Record payment': CASH },
  'w-check-a-document': { '': READ, Check: READ, 'Use camera or QR picture': READ },
  'w-price-list': { '': READ, 'Ask to change a price': CONFIG, 'Proforma estimate': PRINT, 'Preview quotation': PRINT },
  'w-patient-accounts': { '': READ, 'Open account': ['m19:capture+patient:search'], 'Charge ward days': CAPTURE, 'Raise invoice': ['m19:invoice'] },
  'w-charges': { '': READ, 'Add a charge': CAPTURE, 'Reverse a charge': ['m19:reverse_charge'], 'Post charge': POST },
  'w-invoices': { '': READ, 'New invoice': ['m19:invoice'], 'Record a dispute': ['m19:dispute'], 'Issue invoice': ['m19:issue'] },
  'w-director-approvals': { '': DECIDE, Approve: DECIDE, Refuse: DECIDE },
  'w-ledger-entries': { '': READ, 'New journal entry': POST },
  'w-bank-reconciliation': { '': READ, 'New reconciliation': POST, 'Match lines': POST },
  'w-approvals': { '': ['m19:shift_approve', 'm19:config_approve', 'm19:dispute_resolve', 'm20:payer_activate'], 'Approve or refuse': ['m19:config_approve', 'm19:dispute_resolve', 'm20:payer_activate'], 'Close a cashier shift': ['m19:shift_approve'], 'Close this shift': ['m19:shift_approve'] },
  'w-expenses': { '': READ, 'New bill': POST, 'Record a payment': CASH, 'Approve bill': ['m19:refund_approve'], 'Record payment': CASH },
  'w-months': { '': READ, 'Ask to close a month': POST },
  'w-billing-setup': { '': READ, 'Propose a change': CONFIG, Approve: SAME, Refuse: SAME },
  'w-cover-checks': { '': CLAIMS, 'New cover check': ['m20:eligibility+patient:search'], 'Record cover': ['m20:eligibility'], 'Record permission': ANSWER, 'Mark as sent': ASK },
  'w-ins-auth': { '': CLAIMS, 'New request': ['m20:auth_request+patient:search'], 'Chase the payer': ANSWER, 'Mark as sent': ASK, 'Record permission': ANSWER },
  'w-claims-and-shift-report': { '': CLAIMS, 'Prior authorization request': CLAIMS, 'Insurer remittance': ['m19:print+m19:read'], 'New claim': ['m20:claim_prepare+patient:search'], 'Send claim': ['m20:claim_validate', 'm20:claim_submit'], 'Give back': ['m20:claim_validate'], 'Record the insurer’s answer': ['m20:adjudicate'], 'Correct and send again': ['m20:claim_submit'] },
  'w-ins-money': { '': CLAIMS, 'Record a payment answer': ['m20:adjudicate'], 'New appeal': ['m20:appeal'], 'New payer or plan': ['m20:configure'], 'Add a code': ['m20:configure'], 'Send appeal': ['m20:appeal'], 'Appeal won': ['m20:appeal_record'], 'Appeal lost': ['m20:appeal_record'] },
  'w-transport': { '': ['m25:read'], 'Start trip': ['m25:respond'], 'End trip': ['m25:respond'] },
};

/** The same pages with their rights. A button left out of the table stays without, and tests/wire-money.test.mjs names it. */
export function withRights(screens: ScreenMap): ScreenMap {
  const button = <T extends Wire>(rights: Record<string, Needs>, map?: Record<string, T>) =>
    map && Object.fromEntries(Object.entries(map).map(([label, w]) => [label, w.kind === 'missing' ? w : { ...w, needs: rights[label.split('|')[0]] ?? (w.kind === 'doc' ? rights[''] : undefined) }])) as Record<string, T>;
  return Object.fromEntries(Object.entries(screens).map(([id, page]) => {
    const r = RIGHTS[id] ?? RIGHTS[id.split(':').pop()!] ?? {};
    return [id, { ...page, needs: r[''], actions: button(r, page.actions), rowActions: button(r, page.rowActions) }];
  }));
}
