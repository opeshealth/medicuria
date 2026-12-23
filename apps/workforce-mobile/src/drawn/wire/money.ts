/** Cash desk, billing, finance and insurance pages, joined to the hospital's billing and insurance services. */
import type { HomeMap, ScreenMap } from './types';
import * as billing from './money/billing';
import * as cashier from './money/cashier';
import * as finance from './money/finance';
import * as insurance from './money/insurance';

export const SCREENS: ScreenMap = { ...cashier.SCREENS, ...billing.SCREENS, ...finance.SCREENS, ...insurance.SCREENS };
export const HOME: HomeMap = { cashier: cashier.HOME, billing: billing.HOME, finance: finance.HOME, insurance: insurance.HOME };
