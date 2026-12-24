/**
 * "Print documents" of the supply desks. A paper that is one list opens at once; a paper of one record asks which record, then opens that
 * record's own paper. Every paper is the one of its working page: nothing is made up here.
 */
import type { DocWire, ScreenMap, ScreenWire } from '../types';
import { BUYING, OFFER, COMPARISON, RFQ, rfqRows } from './buying';
import { paperOf } from './common';
import { KITCHEN } from './kitchen';
import { MAINTENANCE } from './maintenance';
import { STOCK } from './stock';
import { STORES } from './stores';

const noList: ScreenWire['noList'] = 'Choose the document to print.|Choisissez le document à imprimer.';
const whole = (page: ScreenWire, button: string) => page.actions![button] as DocWire;

export const PAPERS: ScreenMap = {
  'stock:w-print-documents': {
    noList, actions: {
      'Issue note · A4': paperOf('w-issue-notes', 'Issue note', 'Issue|Sortie', () => STOCK['w-issue-notes']),
      'Stock count sheet · A4': paperOf('w-stock-counts', 'Stock count sheet', 'Count|Inventaire', () => STOCK['w-stock-counts']),
      'Goods received note · A4': paperOf('w-receiving-queue', 'Goods received note', 'Delivery|Livraison', () => STOCK['w-receiving-queue']),
      'Stock card · A4': paperOf('w-items', 'Print stock card', 'Article|Article', () => STOCK['w-items']),
      'Count sheet · A4': whole(STORES['w-stk-control'], 'Print count sheet'), 'Bin labels · A4': whole(STORES['w-stk-control'], 'Print bin labels'), 'Stock ledger · A4': whole(STORES['w-stk-ledger'], 'Print stock ledger'),
    },
  },
  'buyer:w-print-documents': {
    noList, actions: {
      'Goods received note · A4': paperOf('w-receiving-queue', 'Goods received note', 'Delivery|Livraison', () => STOCK['buyer:w-receiving-queue']),
      'Purchase order · A4': paperOf('w-purchase-orders', 'Purchase order', 'Order|Commande', () => BUYING['w-purchase-orders']),
      'Supplier statement · A4': paperOf('w-supplier-statements', 'Supplier statement', 'Supplier|Fournisseur', () => BUYING['w-supplier-statements']),
      'Request for quotation · A4': RFQ, 'Quotation comparison · A4': COMPARISON, 'Supplier quotation · A4': OFFER, 'Orders register · A4': whole(BUYING['w-buy-suppliers'], 'Print orders register'),
    },
    // Not buttons of this page (it has no list): the papers of one purchase, under their own names, for the choices above and on "Quotations".
    rowActions: rfqRows,
  },
  'kitchen:w-print-documents': {
    noList, actions: {
      'Diet sheet and tray label · A5': paperOf('w-kitchen-trays', 'Diet sheet and tray label', 'Patient|Patient', () => KITCHEN['w-kitchen-trays']),
      'Production list · A4': whole(KITCHEN['w-kit-production'], 'Print production list'), 'Tray labels · A4': whole(KITCHEN['w-kit-production'], 'Print tray labels'),
    },
  },
  'biomedical:w-print-documents': {
    noList, actions: {
      'Work order · A4': paperOf('w-work-orders', 'Work order', 'Work order|Ordre de travail', () => MAINTENANCE['w-work-orders']),
      'Equipment register · A4': whole(MAINTENANCE['w-bio-safety'], 'Print equipment register'), 'Maintenance record · A4': whole(MAINTENANCE['w-bio-plan'], 'Print maintenance record'),
      'Maintenance and calibration due · A4': whole(MAINTENANCE['w-bio-plan'], 'Print what is due'),
    },
  },
};
