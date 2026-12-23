/** Supply desks: stock office, purchasing, kitchen and biomedical maintenance. Each part has its own file in ./supply. */
import type { ScreenMap } from './types';
import { BUYING } from './supply/buying';
import { KITCHEN } from './supply/kitchen';
import { MAINTENANCE } from './supply/maintenance';
import { STOCK } from './supply/stock';
import { STORES } from './supply/stores';

export const SCREENS: ScreenMap = { ...STOCK, ...STORES, ...BUYING, ...KITCHEN, ...MAINTENANCE };
export { HOME } from './supply/home';
