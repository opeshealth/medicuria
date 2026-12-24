/** Words of the duty timetable in English and French. */
import { useA11y } from '../a11y/A11yProvider';

const en = {
  title: 'Duty timetable', allDepartments: 'All departments', thisWeek: 'This week', prevWeek: 'Previous week', nextWeek: 'Next week',
  onDutyNow: 'On duty now', ofScheduled: (n: number) => `of ${n} scheduled today`, attendance: 'Attendance this week',
  late: 'Late arrivals', avgLate: (m: number) => `average ${m} min`, noneThisWeek: 'None this week',
  missed: 'Missed shifts', notInYetCount: (n: number) => `${n} not in yet`, noMissed: 'No clock-in after the shift',
  day: 'Day', night: 'Night', off: 'Off', today: 'today', noShifts: 'No shifts this week.',
  present: 'Present', inAt: (t: string) => `In ${t}`, lateMin: (m: number) => `Late ${m} min`, notInYet: 'Not in yet', absent: 'Absent', upcoming: 'Scheduled', lateWord: 'Late',
  monthTitle: (m: string) => `Attendance · ${m}`, workedOf: (w: number, p: number) => `${w} of ${p}`, hours: (h: number) => `${h} h`,
  lateN: (n: number) => `${n} late`, absentN: (n: number) => `${n} absent`, noMonth: 'No shifts yet this month.',
  monthHint: 'Shifts worked against planned',
  loadError: 'Could not load the timetable. Pull down to try again.',
  shiftLabel: (kind: string, from: string, to: string, status: string) => `${kind} shift ${from} to ${to}. ${status}`,
  recent: 'Last 7 days', upcomingTitle: 'Coming up', since: (t: string) => `On duty since ${t}`, notOnDuty: 'Not on duty',
  roles: { doctor: 'Doctor', nurse: 'Nurse', admin: 'Admin', lab: 'Lab', pharmacist: 'Pharmacist', cashier: 'Cashier', security: 'Security' } as Record<string, string>,
};

type Dict = typeof en;

const fr: Dict = {
  title: 'Planning des gardes', allDepartments: 'Tous les services', thisWeek: 'Cette semaine', prevWeek: 'Semaine précédente', nextWeek: 'Semaine suivante',
  onDutyNow: 'En service', ofScheduled: (n) => `sur ${n} prévus aujourd’hui`, attendance: 'Présence cette semaine',
  late: 'Retards', avgLate: (m) => `en moyenne ${m} min`, noneThisWeek: 'Aucun cette semaine',
  missed: 'Gardes manquées', notInYetCount: (n) => `${n} pas encore arrivé(s)`, noMissed: 'Aucun pointage après la garde',
  day: 'Jour', night: 'Nuit', off: 'Repos', today: 'aujourd’hui', noShifts: 'Aucune garde cette semaine.',
  present: 'Présent', inAt: (t) => `Arrivé ${t}`, lateMin: (m) => `Retard ${m} min`, notInYet: 'Pas encore arrivé', absent: 'Absent', upcoming: 'Prévu', lateWord: 'Retard',
  monthTitle: (m) => `Présence · ${m}`, workedOf: (w, p) => `${w} sur ${p}`, hours: (h) => `${h} h`,
  lateN: (n) => `${n} retard(s)`, absentN: (n) => `${n} absence(s)`, noMonth: 'Aucune garde ce mois-ci.',
  monthHint: 'Gardes effectuées par rapport au planning',
  loadError: 'Impossible de charger le planning. Tirez vers le bas pour réessayer.',
  shiftLabel: (kind, from, to, status) => `Garde de ${kind.toLowerCase()} de ${from} à ${to}. ${status}`,
  recent: '7 derniers jours', upcomingTitle: 'À venir', since: (t) => `En service depuis ${t}`, notOnDuty: 'Hors service',
  roles: { doctor: 'Médecin', nurse: 'Infirmier', admin: 'Admin', lab: 'Laboratoire', pharmacist: 'Pharmacien', cashier: 'Caisse', security: 'Sécurité' },
};

export function useT(): Dict {
  return useA11y().language === 'fr' ? fr : en;
}
