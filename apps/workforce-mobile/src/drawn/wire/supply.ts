/** Supply desks: stock office, purchasing, kitchen and biomedical maintenance. Each part has its own file in ./supply. */
import type { ScreenMap } from './types';
import { BUYING } from './supply/buying';
import { KITCHEN } from './supply/kitchen';
import { MAINTENANCE } from './supply/maintenance';
import { SUPPLY_NEEDS, withNeeds } from './supply/needs';
import { PAPERS } from './supply/papers';
import { STOCK } from './supply/stock';
import { STORES } from './supply/stores';

export const SCREENS: ScreenMap = withNeeds({ ...STOCK, ...STORES, ...BUYING, ...KITCHEN, ...MAINTENANCE, ...PAPERS }, SUPPLY_NEEDS);
export { HOME } from './supply/home';
