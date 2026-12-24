/** Pharmacy pages, joined to the hospital's pharmacy service. Preparing and handing over stay on the working dispensing screen. */
import type { HomeMap, HomeWire, ScreenMap, Tone } from './types';
import { readable } from './money/kit';
import * as care from './pharmacy/care';
import { read, type Rec } from './pharmacy/kit';
import { PHARMACY_NEEDS } from './pharmacy/needs';
import * as stock from './pharmacy/stock';
import { withNeeds } from './supply/needs';
import { unreadIn } from './unread';

export const SCREENS: ScreenMap = withNeeds({ ...care.SCREENS, ...stock.SCREENS }, PHARMACY_NEEDS);

const home: HomeWire = async () => {
  const got = await readable<Rec[] | care.Arrivals>([care.waitingOrders(), stock.stockRows(), read('low-stock'), read('counselling'), care.arrivals()]);
  const [queue, lots, low, talk, link] = got as [Rec[]?, Rec[]?, Rec[]?, Rec[]?, care.Arrivals?];
  return [...[
    { label: 'New prescriptions are not arriving|Les nouvelles ordonnances n’arrivent pas', count: link?.still ? 1 : 0, screen: 'w-prescription-queue', tone: 'bad' as Tone },
    { label: 'Prescriptions not received|Ordonnances non reçues', count: link?.missing.length ?? 0, screen: 'w-prescription-queue', tone: 'bad' as Tone },
    { label: 'Prescriptions waiting|Ordonnances en attente', count: queue?.length ?? 0, screen: 'w-prescription-queue', tone: 'warn' as Tone },
    { label: 'Expired batches still on the shelves|Lots périmés encore en rayon', count: (lots ?? []).filter(stock.isExpired).length, screen: 'w-returns-waste', tone: 'bad' as Tone },
    { label: 'Medicines running low|Médicaments bientôt en rupture', count: low?.length ?? 0, screen: 'w-inventory', tone: 'warn' as Tone },
    { label: 'Patients to counsel|Patients à conseiller', count: (talk ?? []).filter((c) => c.status === 'WAITING').length, screen: 'w-counselling', tone: 'info' as Tone },
  ].filter((x) => x.count > 0), ...unreadIn(got)];
};
export const HOME: HomeMap = { pharmacist: home };
