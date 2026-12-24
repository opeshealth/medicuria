/** What waits for each supply desk today. A refused list is left out; when none answers, the reason is shown. */
import { getTrays } from '../../../nutrition/api';
import { listItems } from '../../../stores/ops';
import type { Bi } from '../../spec';
import type { HomeMap, HomeWire, Tone } from '../types';
import { hospitalToday } from '../util';
import { PO, S, SO, amount, get, text, type Rec } from './common';
import { unreadOf } from '../unread';

type Line = [label: Bi, screen: string, tone: Tone, count: () => Promise<number>];
const home = (lines: Line[]): HomeWire => async () => {
  const got = await Promise.allSettled(lines.map((l) => l[3]()));
  if (got.every((g) => g.status === 'rejected')) throw (got[got.length - 1] as PromiseRejectedResult).reason;
  return [...lines.flatMap(([label, screen, tone], i) => { const g = got[i]; return g.status === 'fulfilled' && g.value > 0 ? [{ label, count: g.value, screen, tone }] : []; }), ...unreadOf(got)];
};
const requests = (status: string) => async () => (await get(`${S}/requests`, { scope: 'queue', status, limit: 200 })).length;

export const HOME: HomeMap = {
  stock: home([
    ['Requests to approve|Demandes à approuver', 'approve', 'warn', requests('SUBMITTED')], ['Requests to pick|Demandes à préparer', 'w-picking-queue', 'info', requests('APPROVED')], ['Picked, to hand over|Préparées, à remettre', 'w-picking-queue', 'info', requests('PICKED')],
    ['Deliveries to inspect|Livraisons à contrôler', 'w-receiving-queue', 'warn', async () => (await get(`${SO}/intake-holds`, { limit: 200 })).filter((h) => h.state === 'HELD').length],
  ]),
  buyer: home([
    ['Purchases to order|Achats à commander', 'w-purchase-requisitions', 'warn', async () => (await get(`${PO}/requisitions`, { limit: 100 })).filter((r) => r.status === 'APPROVED').length],
    ['Late deliveries|Livraisons en retard', 'w-buy-follow', 'bad', async () => { const t = hospitalToday(); return (await get(`${PO}/orders`, { limit: 200 })).filter((o) => o.status === 'ORDERED' && !['ORDER_REJECTION', 'ORDER_CANCEL'].includes(text(o, 'decision')) && !!text(o, 'dueDeliveryOn') && text(o, 'dueDeliveryOn') < t).length; }],
    ['Articles to buy|Articles à acheter', 'w-reorder', 'info', async () => (await get<{ items: Rec[] }>(`${SO}/reorder-suggestions`, { limit: 200 })).items.filter((r) => r.beingBought !== true).length],
    ['Orders with a difference|Commandes avec un écart', 'w-three-way-match', 'bad', async () => (await get(`${PO}/three-way`, { limit: 200 })).filter((r) => !!text(r, 'invoiceMinor') && (amount(r, 'differenceMinor') ?? 0) !== 0).length],
  ]),
  kitchen: home([
    ['Trays to check|Plateaux à vérifier', 'w-kitchen-trays', 'warn', async () => (await getTrays('LOADED')).total], ['Trays on their way|Plateaux en route', 'w-meal-delivery', 'info', async () => (await getTrays('IN_TRANSIT')).total], ['Tray problems|Problèmes de plateau', 'w-kit-production', 'bad', async () => (await getTrays('EXCEPTION')).total],
  ]),
  biomedical: home([
    ['Work to start|Travaux à prendre en charge', 'w-work-orders', 'warn', async () => (await listItems('M23', 100)).filter((i) => ['WORK_DRAFT', 'WORK_OPEN', 'FACILITY_REQUESTED', 'FACILITY_TRIAGED'].includes(i.status)).length],
    ['Unsafe equipment|Appareils dangereux', 'w-bio-safety', 'bad', async () => (await get('operations/M23/maintenance/holds', { activeOnly: true })).length],
  ]),
};
