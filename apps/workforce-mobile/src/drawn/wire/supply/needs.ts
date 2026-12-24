/**
 * The rights each supply page and button asks for, as the Java handlers check them (operations-core M21, M22, M23; nutrition-core M26).
 * A page's print of what it shows needs only the page's own right. The service checks every call again: this only decides what is offered.
 */
import type { Needs, ScreenMap, Wire } from '../types';

/** The page's right, then the buttons that need another one, by their English label. */
export type NeedsMap = Record<string, [page: Needs, buttons?: Record<string, Needs>]>;
const en = (label: string) => label.split('|')[0];

/** Writes the rights on a copy of every page and button. Every button without a line of its own takes the page's right. */
export function withNeeds(screens: ScreenMap, map: NeedsMap): ScreenMap {
  return Object.fromEntries(Object.entries(screens).map(([id, wire]) => {
    const [page, own = {}] = map[id] ?? [];
    if (!page) return [id, wire];
    const of = <T extends Wire>(buttons: Record<string, T> | undefined) => buttons && Object.fromEntries(Object.entries(buttons).map(([label, w]) => [label, w.kind === 'missing' ? w : { ...w, needs: own[en(label)] ?? page }]));
    return [id, { ...wire, needs: page, actions: of(wire.actions), rowActions: of(wire.rowActions) }];
  })) as ScreenMap;
}

const READ: Needs = ['m22:read'], BUY: Needs = ['m21:read'], ADJUST: Needs = ['m22:adjust'], COUNT: Needs = ['m22:count'], SETUP: Needs = ['m22:configure'], RECEIVE: Needs = ['m22:receive'];
const APPROVE: Needs = ['m22:approve'], CREATE: Needs = ['m21:create'], WORK: Needs = ['m23:maintenance'], ASSETS: Needs = ['m23:read'], TRAY: Needs = ['m26:delivery_record'], INCIDENT: Needs = ['m26:incident_escalate'];
const requests: [Needs, Record<string, Needs>] = [READ, { Approve: APPROVE, Reject: APPROVE }];

export const SUPPLY_NEEDS: NeedsMap = {
  approve: requests, 'w-request-queue': requests,
  'w-picking-queue': [READ, { Pick: ['m22:reserve'], 'Undo pick': ['m22:reserve'], Issue: ['m22:issue'] }],
  'w-items': [READ, { 'New item': ['m22:reorder'], 'Edit item profile': ['m22:reorder'] }],
  'w-scan': [READ], 'w-issue-notes': [READ],
  'w-receiving-queue': [READ, { 'Goods received note': BUY, 'Receive goods': ['m21:receive'], 'Inspect and release': ADJUST, 'Delivery is complete': ['m21:receive'] }],
  'buyer:w-receiving-queue': [BUY],
  'w-stock-counts': [READ, { 'Allow movements again': COUNT, 'Freeze and start': COUNT, 'Enter count': COUNT, 'Sign the count': ADJUST, 'Ask to count again': ADJUST }],
  'w-ward-par-levels': [READ, { 'Top up': ['m22:reorder', 'm22:request'], 'Record what is in the cupboard': ['m22:count', 'm22:request', 'm22:receive'] }],
  'w-transfers': [READ, { 'New transfer': ['m22:transfer'], Receive: ['m22:transfer', 'm22:receive'] }],
  'w-returns': [READ, { 'Accept into stock': ADJUST, 'Record the condition': ADJUST, 'Destroy the return': ADJUST, 'Send back to the supplier': ADJUST }],
  'w-loans-and-consignment': [READ, { 'Record return': ['m22:receive', 'm22:return', 'm22:create'], 'Approve and move stock': ADJUST, 'Cancel this loan': ['m22:create', 'm22:receive', 'm22:issue'] }],
  'w-batches-and-expiry': [READ, { 'Use first': RECEIVE }],
  'w-stores-and-bins': [READ, { 'New store': SETUP, 'New bin': SETUP, 'Allow requester': SETUP, 'Move stock': ADJUST }],
  'w-cold-chain': [READ, { 'Record temperature': RECEIVE, 'Report an excursion': ADJUST }],
  'w-kits': [READ],
  'w-supplier-returns': [READ, { 'Open supplier profile': BUY, 'Supplier statement': BUY, 'Record supplier credit': ['m21:match'] }],
  'w-donations': [READ, { 'Record donation': RECEIVE, 'Accept or refuse': ADJUST }],
  'w-adjustments': [READ, { 'Approve adjustment': ADJUST, 'Refuse adjustment': ADJUST }],
  'w-recall-and-quarantine': [READ, { 'Trace and block': ADJUST, 'Close recall': ADJUST }],
  'w-disposal': [READ, { 'Record destruction': ADJUST, 'Approve disposal': ADJUST, 'Refuse disposal': ADJUST }],
  'w-quality-complaints': [READ, { 'Send to supplier': ADJUST, 'Close complaint': ADJUST }],
  'w-store-inspections': [READ, { 'Record inspection': COUNT }],
  'w-count-reconciliation': [READ, { 'Explain difference': ['m22:count', 'm22:adjust'] }],
  'w-issued-vs-received': [READ, { 'Resolve difference': ADJUST }],
  'w-controlled-register': [READ, { 'Witnessed check': COUNT }],
  'w-batch-trace': [READ],
  'w-stk-control': [READ, { 'Plan a count': COUNT, 'New adjustment': COUNT, 'Report damaged or expired stock': COUNT }],
  'w-stk-ledger': [READ, { 'Close the month': ADJUST, 'Sign a closed month': ADJUST }],

  suppliers: [BUY, { 'New supplier': CREATE, 'Start a purchase order': ['m21:create+m22:read'], 'Suspend supplier': ['m21:create', 'm21:qualify'], 'Approve supplier': ['m21:qualify'], 'Decide change': ['m21:qualify'] }],
  'w-reorder': [READ, { 'Create requisition': CREATE }],
  'w-purchase-requisitions': [BUY, { 'Create purchase order': ['m21:order'], 'Send for approval': ['m21:submit'], 'Approve purchase': ['m21:approve'], 'Refuse purchase': ['m21:approve'], 'Record a quotation': CREATE }],
  'w-purchase-orders': [BUY, { 'Approve or refuse order': ['m21:approve'], 'Cancel order': ['m21:order'] }],
  'w-quotations': [BUY, { 'Choose supplier': ['m21:order'], 'Record a quotation': CREATE }],
  'w-invoice-matching': [BUY, { 'Record decision': ['m21:match'] }], 'w-three-way-match': [BUY, { 'Record decision': ['m21:match'] }],
  'w-supplier-categories': [BUY, { 'Add a category': ['m21:configure'] }],
  'w-contracts': [BUY, { 'Start renewal': ['m21:configure'] }],
  'w-budgets': [BUY, { 'New budget': ['m21:configure+m22:read'] }],
  'w-supplier-statements': [BUY, { 'Confirm statement': ['m21:match'] }],
  'w-buy-follow': [BUY, { 'New requisition': ['m21:create+m22:read'], 'Record a quotation': CREATE, 'Chase a delivery': ['m21:order'] }],
  'w-buy-suppliers': [BUY, { 'Change supplier status': ['m21:qualify'], 'Report a product problem': READ, 'Check a statement': ['m21:match'] }],

  'w-kitchen-trays': [['m26:delivery_read'], { 'Put on a tray': TRAY, 'Mark ready': TRAY, 'Give to the patient': TRAY, 'Scan the wristband': TRAY, 'Report a problem': INCIDENT }],
  'w-meal-delivery': [['m26:delivery_read'], { 'Mark delivered': TRAY, 'Tray is back': TRAY, 'Report a problem': INCIDENT }],
  'w-kit-production': [['m26:worklist_read'], {
    'Plan a meal': ['m26:plan_manage'], 'Cancel this meal': ['m26:plan_manage'], 'Close the list': ['m26:plan_release'], 'Meals are cooked': ['m26:prep_record'], 'Allow to leave': ['m26:dispatch_approve'], 'Check a tray': TRAY, 'Report a tray problem': INCIDENT,
  }],

  'w-work-orders': [ASSETS, {
    'Report a fault': ['m23:create'], 'Take this fault': WORK, 'Fault is repaired': WORK, 'Close this fault': WORK, 'Not repaired yet': WORK, 'Cancel this fault': WORK, 'Verify the repair': ['m23:return'],
    'Start work': WORK, 'Close work order': WORK, 'Open this work': WORK, 'Wait for parts': WORK, 'Parts have arrived': WORK, 'Ask for help': WORK, 'Take this work back': WORK,
  }],
  'biomedical:w-equipment': [ASSETS, { 'Add equipment': ['m23:create'], 'Report a fault': ['m23:create'], 'Log maintenance': WORK, 'Record calibration': ['m23:calibrate'], Retire: ['m23:retire'] }],
  'stock:w-print-documents': [READ, { 'Goods received note · A4': BUY }],
  'buyer:w-print-documents': [BUY],
  'kitchen:w-print-documents': [['m26:delivery_read', 'm26:worklist_read'], { 'Diet sheet and tray label · A5': ['m26:delivery_read'], 'Production list · A4': ['m26:worklist_read'], 'Tray labels · A4': ['m26:worklist_read'] }],
  'biomedical:w-print-documents': [ASSETS],
  'w-bio-safety': [ASSETS, {
    'Commission new equipment': ['m23:create'], 'Mark unsafe': ['m23:hold_place'], 'Return to service': ['m23:hold_release'], 'Record the tests': ['m23:commission'], 'Refuse this equipment': ['m23:commission'], 'Put in use': ['m23:activate'],
    'Put in maintenance': WORK, 'Back in use': ['m23:return'],
  }],
  'w-bio-plan': [ASSETS, { 'Plan maintenance': ['m23:pm_propose'], 'Ask for a spare part': ['m22:request'] }],
};
