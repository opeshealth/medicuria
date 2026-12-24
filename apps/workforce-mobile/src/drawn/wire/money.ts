/** Cash desk, billing, finance and insurance pages, joined to the hospital's billing and insurance services. */
import type { HomeMap, ScreenMap } from './types';
import * as billing from './money/billing';
import * as cashier from './money/cashier';
import * as finance from './money/finance';
import * as insurance from './money/insurance';
import { missing } from './money/kit';
import { withRights } from './money/rights';
import { WORK_SCREENS } from './shared/work';

const MINE = WORK_SCREENS['w-my-shifts'], PAPERS = ['Cashier shift report', 'Denomination count sheet', 'Cash book', 'Bank or mobile money deposit slip'];
/** The papers of a till are printed from the till itself: the working hours of the person do not name one. */
const TILL_PAPERS = {
  'cashier:w-my-shifts': { ...MINE, rowActions: { ...MINE.rowActions, ...Object.fromEntries(PAPERS.map((k) => [k, { needs: ['m19:cashier'], kind: 'open' as const, href: () => '/(staff)/desk/w-my-shift' }])) } },
  'finance:w-my-shifts': { ...MINE, rowActions: { ...MINE.rowActions, ...Object.fromEntries(PAPERS.map((k) => [k, missing('Each cashier prints this from their own till.|Chaque caissier imprime ceci depuis sa propre caisse.')])) } },
};

export const SCREENS: ScreenMap = { ...withRights({ ...cashier.SCREENS, ...billing.SCREENS, ...finance.SCREENS, ...insurance.SCREENS }), ...TILL_PAPERS };
export const HOME: HomeMap = { cashier: cashier.HOME, billing: billing.HOME, finance: finance.HOME, insurance: insurance.HOME };
