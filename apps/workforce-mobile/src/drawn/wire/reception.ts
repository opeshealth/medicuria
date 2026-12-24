/** Pages of the reception, kiosk, records and security desks. The work is in ./reception/*.ts; see types.ts for the contract. */
import { Ticket } from '../pages/reception/Ticket';
import type { FormWire, HomeMap, ScreenMap, ScreenWire, WireRow } from './types';
import { afterSend, hospitalToday, stepKey } from './util';
import { announce } from './reception/announce';
import { appointments, appointmentsOn } from './reception/appointments';
import { homeLines, missing, RIGHT, statusOf } from './reception/common';
import { badges, gateHome, gatePasses, gateRoll, gateVisitors, roll, rounds, visitorCheck, visitors } from './reception/gate';
import { kiosk } from './reception/kiosk';
import { correctionNotice } from './reception/papers';
import { checkInPoints } from './reception/points';
import {
  addWalkIn, arrivalsRegister, CALL, callActions, cardDoc, confirmArrival, emergencyNoPayment, identify, emergency, live, loadArrivals, queueList, readDay, removeFromPage, removeRow, sendAgain, ticketDoc, ticketNo, toTriage,
} from './reception/queue';
import { clinicalDocuments, correctDetails, corrections, duplicates, noRegister, patientDocuments, recordDocuments, recordsClinicalDocuments, recordsHome, release, requestMerge } from './reception/records';
import { birthProblems, createPatient, newRecordFields, newRecordFrom, notSavedWords, registerForm } from './reception/register';
import { PATIENT_SCREENS } from './shared/patients';

const inList = missing('Open the person in the list first.|Ouvrez d’abord la personne dans la liste.');
/** Someone at the desk who has no record: the record is made, then named on the ticket they already hold. */
const newRecord: FormWire & { when: (r: WireRow) => boolean } = {
  needs: RIGHT.register, title: 'New record|Nouveau dossier', submitLabel: 'New record|Nouveau dossier', when: (r) => live(r).step === 'New', fields: newRecordFields, check: (v) => birthProblems(newRecordFrom(v)),
  initial: (_c, row): Record<string, string> => ({ 5: live(row).arrival.declaredPhone ?? '' }),
  async submit({ values: v, row, key, ctx }) {
    const a = live(row).arrival, { patientId, number: no, notSaved } = await createPatient(ctx, newRecordFrom(v), key), left = notSavedWords(notSaved);
    let p: Awaited<ReturnType<typeof identify>>;
    try { p = await identify(a.arrivalId, a.revision, { patientId, ...(v[8]?.trim() ? emergency(v[8]) : {}) }, stepKey(key, 6)); } catch (e) {
      // The record is made. A refusal thrown here would give the form a new key, and sending again would make a second record.
      const status = statusOf(e);
      if (status === null || afterSend(status) !== 'refused') throw e;
      return { kind: 'sent', message: `Record made. Record number ${no}. The ticket is not confirmed: open the person in Arrivals and choose Confirm arrival.${left.en}|Dossier créé. Numéro de dossier ${no}. Le ticket n’est pas confirmé : ouvrez la personne dans Arrivées et choisissez Confirmer l’arrivée.${left.fr}` };
    }
    return { kind: 'sent', message: `Record made. Ticket ${ticketNo(p.queueNumber)}. ${p.en}${left.en}|Dossier créé. Ticket ${ticketNo(p.queueNumber)}. ${p.fr}${left.fr}` };
  },
};
const list = { load: loadArrivals, empty: 'Nobody has arrived yet today.|Personne n’est encore arrivé aujourd’hui.' } as const;

const allPatients = PATIENT_SCREENS['w-patients'], READ_PATIENT = ['patient:read'] as const;
/** Drawn at other desks, not on the records officer's page, so their French is named here. */
const IN_FRENCH: Record<string, string> = { 'Patient card': 'Patient card|Carte patient', 'Start a visit today': 'Start a visit today|Commencer une visite', 'Book an appointment': 'Book an appointment|Prendre rendez-vous', 'Vaccination card': 'Vaccination card|Carnet de vaccination' };
/** The shared page, with every button naming its right, and the notice of what was corrected. */
const recordsPatients: ScreenWire = {
  ...allPatients,
  actions: Object.fromEntries(Object.entries(allPatients.actions ?? {}).map(([k, w]) => [k, w.kind === 'missing' ? w : { ...w, needs: w.needs ?? READ_PATIENT }])),
  rowActions: { ...Object.fromEntries(Object.entries(allPatients.rowActions ?? {}).map(([k, w]) => [IN_FRENCH[k] ?? k, w.kind === 'missing' ? w : { ...w, needs: w.needs ?? READ_PATIENT }])), 'Record correction notice|Avis de correction du dossier': correctionNotice, 'Release a copy': missing(noRegister) },
};

export const SCREENS: ScreenMap = {
  arrivals: {
    needs: RIGHT.arrivals,
    list: { ...list, load: (ctx) => loadArrivals(ctx) },
    actions: { 'Add walk-in': addWalkIn, 'Confirm identity': inList, 'Remove from the queue': removeFromPage, 'Print queue ticket': inList, 'Print arrivals register': arrivalsRegister },
    rowActions: {
      'Confirm arrival': confirmArrival, 'New record|Nouveau dossier': newRecord, 'Send to triage|Envoyer au triage': toTriage, 'Emergency: skip payment': emergencyNoPayment, 'Call patient|Appeler': CALL('Call patient|Appeler'), ...callActions,
      'Send to the queue again|Remettre dans la file': sendAgain, 'Remove from the queue|Retirer de la file': removeRow, 'Patient card': { ...cardDoc, when: (r) => !!live(r).patientId }, 'Queue ticket': ticketDoc,
    },
  },
  'reception:register': { needs: RIGHT.register, actions: { Register: registerForm } },
  'w-appointments': appointments,
  'w-today-s-queue': {
    needs: RIGHT.arrivals,
    list: { ...list, load: (ctx) => loadArrivals(ctx, (a) => a.state !== 'AWAITING_IDENTITY'), empty: 'Nobody is in the queue yet today.|Personne n’est encore dans la file aujourd’hui.' },
    actions: { 'Remove from the queue': removeFromPage, 'Print ticket': inList, 'Print queue list': queueList },
    rowActions: { 'Send to triage|Envoyer au triage': toTriage, 'Call patient': CALL('Call patient|Appeler'), ...callActions, 'Send to the queue again|Remettre dans la file': sendAgain, 'Remove from the queue|Retirer de la file': removeRow, 'Patient card': { ...cardDoc, when: (r) => !!live(r).patientId }, 'Queue ticket': ticketDoc },
  },
  'w-check-in-points': checkInPoints,
  'w-patient-phone': {
    needs: RIGHT.arrivals,
    list: { load: (ctx) => loadArrivals(ctx, (a) => a.channel === 'SELF'), empty: 'Nobody has checked in with their own phone today.|Personne ne s’est enregistré avec son téléphone aujourd’hui.' },
    actions: { 'Get my queue number': missing('The patient does this on their own phone, by scanning the code on the check-in poster.|Le patient le fait sur son propre téléphone, en scannant le code de l’affiche d’enregistrement.') },
    rowActions: { 'Verify identity': confirmArrival, 'New record|Nouveau dossier': newRecord, 'Patient card': { ...cardDoc, when: (r) => !!live(r).patientId } },
  },
  'w-waiting-room-screen': {
    needs: RIGHT.arrivals,
    // Tickets only, as on the wall: the names stay on the reception lists.
    list: {
      empty: 'No ticket is waiting.|Aucun ticket en attente.',
      load: async (ctx) => (await loadArrivals(ctx)).filter((r) => ['Called', 'Waiting'].includes(live(r).step)).map((r) => ({ ...r, title: ticketNo(live(r).arrival.queueNumber), sub: ctx.lang === 'fr' ? live(r).arrival.pointNameFr : live(r).arrival.pointNameEn, facts: r.facts?.filter(([l]) => /^(Ticket|Service|Arrived|Called)\|/.test(l)), tags: undefined })),
    },
    actions: { 'Play in English': announce('en'), 'Play in French': announce('fr') },
    rowActions: { 'Call next ticket': CALL('Call this ticket|Appeler ce ticket'), ...callActions, 'Queue ticket': ticketDoc },
  },
  // Reception alone holds the right to ask for a merge and to correct a record not yet verified; both are done where the patients are looked up.
  // The shared page's buttons that belong to other desks' drawings and cannot work are left out: here they would be neither drawn nor of use.
  'reception:w-patients': { ...PATIENT_SCREENS['w-patients'], rowActions: Object.fromEntries(Object.entries(PATIENT_SCREENS['w-patients'].rowActions ?? {}).filter(([, w]) => w.kind !== 'missing')), actions: { ...PATIENT_SCREENS['w-patients'].actions, 'Request merge|Demander une fusion': requestMerge.actions!['Request merge'], 'Correct details|Corriger les données': correctDetails } },
  // The records officer reads what was corrected on a record; correcting stays with the person who holds that right.
  'records:w-patients': recordsPatients,
  'w-patient-documents': patientDocuments,
  'w-visitors': visitors,
  'security:w-visitors': gateVisitors,
  'w-clinical-documents': clinicalDocuments,
  'records:w-clinical-documents': recordsClinicalDocuments,
  'kiosk:ticket': { ...kiosk, page: Ticket },
  'w-visitor-check': visitorCheck,
  'w-scan-staff-badges': badges,
  'w-gate-roll': roll,
  'security:w-gate-roll': gateRoll,
  'w-sec-gate': gatePasses,
  'w-sec-rounds': rounds,
  'w-record-corrections': corrections,
  'w-duplicate-records': duplicates,
  'w-request-a-merge': requestMerge,
  'w-rec-documents': recordDocuments,
  'w-rec-release': release,
};

export const HOME: HomeMap = {
  reception: () => homeLines([
    readDay().then((d) => {
      const n = d.counts?.byStage ?? {};
      return [
        { label: 'Arrivals to confirm|Arrivées à confirmer' as const, count: n.TO_CONFIRM ?? 0, screen: 'arrivals', tone: 'warn' as const },
        { label: 'Waiting to be called|En attente d’appel' as const, count: n.WAITING ?? 0, screen: 'w-today-s-queue', tone: 'info' as const },
        { label: 'At the cashier|À la caisse' as const, count: n.AT_CASHIER ?? 0, screen: 'arrivals', tone: 'info' as const },
      ].filter((x) => x.count > 0);
    }),
    appointmentsOn(hospitalToday()).then((a) => [{ label: 'Appointments not arrived yet|Rendez-vous pas encore arrivés' as const, count: a.filter((x) => ['REQUESTED', 'CONFIRMED'].includes(x.status)).length, screen: 'w-appointments', tone: 'info' as const }].filter((x) => x.count > 0)),
  ]),
  records: recordsHome,
  security: gateHome,
};
