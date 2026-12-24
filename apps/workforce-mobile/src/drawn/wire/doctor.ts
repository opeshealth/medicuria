/** Doctor, paediatrician, obstetrician, maternity and health programme desks. The pages are in ./doctor/. */
import type { Bi } from '../spec';
import { CLINIC, episodes, followUps, imagingToRead, openCritical, queue } from './doctor/clinic';
import { counted, str, type Raw } from './doctor/common';
import { births, labours, MATERNITY } from './doctor/maternity';
import { DOCTOR_NEEDS } from './doctor/needs';
import { ORDERS } from './doctor/orders';
import { malariaOpen, PROGRAMMES, reports } from './doctor/programmes';
import { maternityRequests, theatreNow, WARD } from './doctor/ward';
import { withNeeds } from './supply/needs';
import type { HomeMap, HomeWire, ScreenMap, Tone } from './types';
import { unreadIn } from './unread';

export const SCREENS: ScreenMap = withNeeds({ ...CLINIC, ...ORDERS, ...WARD, ...MATERNITY, ...PROGRAMMES }, DOCTOR_NEEDS);

type Line = { label: Bi; count: number; screen: string; tone?: Tone };
/** One cheap call per line; a line with nothing to do is not shown. */
const line = (load: () => Promise<Raw[]>, keep: (r: Raw) => boolean, label: Bi, screen: string, tone: Tone = 'warn') => async (): Promise<Line> => ({ label, count: (await load()).filter(keep).length, screen, tone });
const home = (...parts: (() => Promise<Line>)[]): HomeWire => async () => { const got = await counted(parts); return [...got.filter((l) => l.count > 0), ...unreadIn(got)]; };
const any = () => true;
const waiting = line(() => queue(), (r) => ['WAITING', 'CALLED'].includes(str(r.state)), 'Patients waiting|Patients en attente', 'w-patient-queue', 'info');
const critical = line(openCritical, any, 'Critical results to read|Résultats critiques à lire', 'w-results-inbox', 'bad');
const images = line(imagingToRead, any, 'Imaging reports to read|Comptes rendus d’imagerie à lire', 'w-results-inbox');
const missed = line(followUps, (r) => str(r.stands) === 'MISSED', 'Missed follow-ups|Suivis manqués', 'w-follow-ups');
const labour = line(() => labours('ACTIVE'), any, 'Women in labour|Femmes en travail', 'w-labour-ward', 'info');
const alerts = line(() => labours('ACTIVE'), (r) => !!r.lastAlert, 'Partographs to check now|Partogrammes à voir maintenant', 'w-labour-ward', 'bad');

export const HOME: HomeMap = {
  doctor: home(waiting, critical, images, missed),
  pediatrician: home(waiting, critical, images, missed),
  obstetrician: home(waiting, critical, alerts, line(theatreNow, any, 'In theatre now|Au bloc maintenant', 'w-in-theatre-now', 'info')),
  maternity: home(labour, alerts, line(births, (r) => r.notified !== true && str(r.outcome) !== 'STILLBIRTH', 'Births to notify|Naissances à déclarer', 'w-births'), line(maternityRequests, any, 'Waiting for a bed|En attente d’un lit', 'w-mat-admissions')),
  programmes: home(
    line(reports, (r) => str(r.reportState) === 'MISSING', 'Reports late|Rapports en retard', 'w-programme-reports', 'bad'), line(reports, (r) => str(r.reportState) === 'DUE', 'Reports to send|Rapports à envoyer', 'w-programme-reports'),
    line(malariaOpen, (r) => str(r.severity) === 'SEVERE', 'Severe malaria cases open|Cas de paludisme grave ouverts', 'w-prg-malaria', 'bad'), line(episodes, (r) => Number(r.followups_due) > 0, 'Programme visits due|Visites de programme à faire', 'w-follow-ups'),
  ),
};
