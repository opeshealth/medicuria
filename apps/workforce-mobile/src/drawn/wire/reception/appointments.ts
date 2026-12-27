/** Appointments of the day, the waiting list and the free times (scheduling-core). Same steps as the web: identity proof, then the booking. */
import { allowedAppt, appointmentAction, type ApptAction } from '../../../clinic/api';
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, Option, ScreenWire, Tone, WireField, WireRow } from '../types';
import { hospitalInstant, hospitalToday, isoDate, join, serviceCode, showDate, showTime, stepKey } from '../util';
import { addDays, CHECKED_WITH, dayBounds, nameOf, noOf, once, optional, people, pick, plain, recordBy, refuse, statusOf, words } from './common';
import { pointOptions, ticketNo } from './queue';

const S = 'scheduling';
export type Appt = {
  appointmentId: string; status: string; version: number; patientRef?: string; startsAt: string; endsAt: string; resourceCode: string; resourceNameEn?: string | null; resourceNameFr?: string | null;
  reason?: string | null; visitType?: string | null;
};
type Wait = { id: string; status: string; version: number; patient_ref?: string; resource_id?: string; resource_code?: string; preferred_from?: string | null; preferred_until?: string | null };
type Slot = { slotId: string; startsAt: string; endsAt?: string };
type Resource = { id: string; resource_code: string; status: string; name_en?: string | null; name_fr?: string | null };
type Raw = { kind: 'appointment'; appt: Appt; number?: string } | { kind: 'wait'; wait: Wait } | { kind: 'slot' };

const ST: Record<string, { label: Bi; tone: Tone }> = {
  REQUESTED: { label: 'Asked for|Demandé', tone: 'warn' }, CONFIRMED: { label: 'Booked|Prévu', tone: 'info' }, ARRIVED: { label: 'Arrived|Arrivé', tone: 'ok' }, FULFILLED: { label: 'Seen|Vu', tone: 'plain' },
  CANCELLED: { label: 'Cancelled|Annulé', tone: 'plain' }, NO_SHOW: { label: 'Did not come|Absent', tone: 'bad' },
};
const VISIT: Record<string, Bi> = { CONSULTATION: 'Consultation|Consultation', FOLLOW_UP: 'Follow-up|Suivi', RESULTS_REVIEW: 'Results|Résultats', PROCEDURE: 'Procedure|Acte' };
const WAIT: Record<string, { label: Bi; tone: Tone }> = { WAITING: { label: 'Waiting for a time|Attend un créneau', tone: 'warn' }, OFFERED: { label: 'Time offered|Créneau proposé', tone: 'info' } };
const service = (a: { resourceNameEn?: string | null; resourceNameFr?: string | null; resourceCode: string }, ctx: Ctx) => pick(ctx, a.resourceNameEn || words(a.resourceCode), a.resourceNameFr || a.resourceNameEn || words(a.resourceCode));

export const appointmentsOn = async (iso: string) => (await mx.get<{ items?: Appt[] }>('scheduling', `${S}/appointments/day`, { ...dayBounds(iso), limit: 100 })).items ?? [];
const resources = async () => (await mx.get<Resource[]>('scheduling', `${S}/resources`, { limit: 100 })).filter((r) => r.status === 'ACTIVE');
const resourceName = (r: Resource, ctx: Ctx) => pick(ctx, r.name_en || words(r.resource_code), r.name_fr || r.name_en || words(r.resource_code));

/** The free times left today, service by service (at most 20). The service only pages appointments by day, never slots. */
async function freeToday(res: Resource[], day: { from: string; to: string }) {
  const now = new Date().toISOString(), from = day.from > now ? day.from : now;
  const got = await Promise.all(res.slice(0, 20).map(async (r) => (await optional(mx.get<{ slots?: Slot[] }>('scheduling', `${S}/resources/${seg(r.id)}/availability`, { from, to: day.to, limit: 50 }), {})).slots?.map((slot) => ({ slot, r })) ?? []));
  return got.flat().sort((a, b) => Date.parse(a.slot.startsAt) - Date.parse(b.slot.startsAt));
}

/** Whether this person may open clinic times now, as the service last said (hospital setting m02.reception.mayPublishSlots). Not read: the service decides. */
let mayOpen = true;
/** Appointments of three days, the waiting list and the free times of today. */
async function load(ctx: Ctx): Promise<WireRow[]> {
  const today = hospitalToday(), day = dayBounds(today);
  const [now, next, after, waits, { res, free }] = await Promise.all([
    appointmentsOn(today), appointmentsOn(addDays(today, 1)), appointmentsOn(addDays(today, 2)),
    optional(mx.get<{ items?: Wait[] }>('scheduling', `${S}/waitlist/page`, { limit: 50 }), { items: [] }),
    optional(resources(), []).then(async (r) => ({ res: r, free: await freeToday(r, day) })),
    // Kept as soon as it is answered: a list that fails to load does not bring the button back.
    mx.get<{ viewerMayPublish?: boolean }>('scheduling', `${S}/reception-publish-settings`).then((p) => { mayOpen = p?.viewerMayPublish !== false; }, () => { mayOpen = true; }),
  ]);
  const waiting = (waits.items ?? []).filter((w) => WAIT[w.status]);
  const names = await people([...now, ...next, ...after].map((a) => a.patientRef).concat(waiting.map((w) => w.patient_ref)));
  const named = (code?: string, id?: string) => { const r = res.find((x) => x.id === id || (!!code && x.resource_code === code)); return r ? resourceName(r, ctx) : words(code); };
  const row = (a: Appt, isToday: boolean): WireRow => ({
    id: a.appointmentId, title: nameOf(names, a.patientRef, ctx) || pick(ctx, 'Name not shown to your job', 'Nom non visible pour votre poste'),
    sub: join(isToday ? null : showDate(a.startsAt, ctx.lang), showTime(a.startsAt, ctx.lang), service(a, ctx)), status: ST[a.status] ?? { label: words(a.status) }, tags: isToday ? ['Today', 'Calendar'] : ['Calendar'],
    facts: [['Date|Date', showDate(a.startsAt, ctx.lang)], ['Time|Heure', `${showTime(a.startsAt, ctx.lang)} – ${showTime(a.endsAt, ctx.lang)}`], ['Service|Service', service(a, ctx)], ['Visit type|Type de visite', a.visitType && VISIT[a.visitType]],
      ['Reason|Motif', a.reason], ['Record number|Numéro de dossier', a.patientRef && noOf(names, a.patientRef)]],
    raw: { kind: 'appointment', appt: a, number: a.patientRef && noOf(names, a.patientRef), patientId: a.patientRef ?? null },
  });
  return [
    ...now.map((a) => row(a, true)), ...[...next, ...after].map((a) => row(a, false)),
    ...waiting.map((w): WireRow => ({
      id: w.id, title: nameOf(names, w.patient_ref, ctx) || pick(ctx, 'Name not shown to your job', 'Nom non visible pour votre poste'), sub: join(named(w.resource_code, w.resource_id), showDate(w.preferred_from, ctx.lang)), status: WAIT[w.status], tags: ['Waiting list'],
      facts: [['Service|Service', named(w.resource_code, w.resource_id)], ['From|À partir du', showDate(w.preferred_from, ctx.lang)], ['Until|Jusqu’au', showDate(w.preferred_until, ctx.lang)]], raw: { kind: 'wait', wait: w, patientId: w.patient_ref ?? null },
    })),
    ...free.map(({ slot: x, r }): WireRow => ({
      id: x.slotId, title: `${showTime(x.startsAt, ctx.lang)}${x.endsAt ? ` – ${showTime(x.endsAt, ctx.lang)}` : ''}`, sub: resourceName(r, ctx), status: { label: 'Free|Libre', tone: 'ok' }, tags: ['Clinic slots'],
      facts: [['Service|Service', resourceName(r, ctx)], ['Date|Date', showDate(x.startsAt, ctx.lang)]], raw: { kind: 'slot' },
    })),
  ];
}
const raw = (r: WireRow | null) => r!.raw as Raw;
const appt = (r: WireRow | null) => (raw(r) as { appt: Appt }).appt;
/** Whether the step may be taken now: the same rule as the full page (clinic/api.ts). */
const may = (step: ApptAction) => (r: WireRow) => { const x = raw(r); return x.kind === 'appointment' && allowedAppt(x.appt.status, x.appt.startsAt).includes(step); };
const is = (...s: string[]) => (r: WireRow) => { const x = raw(r); return x.kind === 'appointment' && s.includes(x.appt.status); };

/** A free time of one service that day: the one asked for, or the first. Kept with the key, or a second send would take another time. */
const freeSlot = (ctx: Ctx, resourceId: string, date: string, time: string, key: string) => once(`${key}:slot:${resourceId}:${date}:${time}`, async () => {
  const iso = isoDate(date)!, day = dayBounds(iso), now = new Date().toISOString();
  if (day.to <= now) throw refuse(ctx, 'This date has passed.', 'Cette date est passée.');
  const { slots } = await mx.get<{ slots: { slotId: string; startsAt: string }[] }>('scheduling', `${S}/resources/${seg(resourceId)}/availability`, { from: day.from > now ? day.from : now, to: day.to, limit: 100 });
  const at = time ? Date.parse(hospitalInstant(date, time)!) : null;
  const hit = at === null ? slots[0] : slots.find((s) => Date.parse(s.startsAt) === at);
  if (hit) return hit;
  const free = slots.slice(0, 6).map((s) => showTime(s.startsAt, ctx.lang)).join(', ');
  throw free ? refuse(ctx, `This time is not free. Free that day: ${free}.`, `Cette heure n’est pas libre. Libres ce jour-là : ${free}.`) : refuse(ctx, 'No free time that day for this service. Choose another date.', 'Aucun créneau libre ce jour-là pour ce service. Choisissez une autre date.');
});
const when = (iso: string): Bi => `${showDate(iso, 'en')}, ${showTime(iso, 'en')}|${showDate(iso, 'fr')}, ${showTime(iso, 'fr')}`;
const both = (en: string, fr: string, at: string): Bi => { const [e, f] = when(at).split('|'); return `${en} ${e}.|${fr} ${f}.`; };
const TIME: WireField = { l: 'Time|Heure', ty: 'time', hint: 'Leave empty for the first free time of the day.|Laissez vide pour la première heure libre du jour.' };

const book: FormWire = {
  needs: ['m02:book+m02:read_patient+patient:identity-proof+patient:search+patient:read'],
  fields: [
    { l: 'Patient: record number or telephone|Patient : numéro de dossier ou téléphone', ty: 'text', req: true }, { l: 'Date of birth of the patient|Date de naissance du patient', ty: 'date', req: true },
    { l: 'Date|Date', ty: 'date', req: true }, TIME,
    { l: 'Service|Service', ty: 'select', req: true, options: async (ctx): Promise<Option[]> => (await resources()).map((r) => ({ value: r.id, label: resourceName(r, ctx) })) },
    { l: 'Reason|Motif', ty: 'text' },
  ],
  async submit({ values: v, key, ctx }) {
    const p = await once(`${key}:${v[0]}:${v[1]}`, () => recordBy(ctx, v[0], v[1]));
    const slot = await freeSlot(ctx, v[4], v[2], v[3] ?? '', key), reason = (v[5] ?? '').trim();
    const proof = await mx.command<{ token: string }>('clinical', 'POST', `clinical/patients/${seg(p.patientId)}/identity-proofs`, { commandId: key, purpose: 'BOOK', evidenceKind: 'DEMOGRAPHICS', legalName: p.legalName, dateOfBirth: p.dateOfBirth }, key).catch(plain(ctx));
    const kept = await mx.command<{ proofId: string; patientRef: string }>('scheduling', 'POST', `${S}/patient-proofs`, { token: proof.token }, stepKey(key, 1)).catch(plain(ctx));
    await mx.command('scheduling', 'POST', `${S}/appointments`, { patientRef: kept.patientRef, proofId: kept.proofId, slotId: slot.slotId, ...(reason.length > 1 ? { reason: reason.slice(0, 500) } : {}) }, stepKey(key, 2));
    return { kind: 'sent', message: both(`Booked for ${p.legalName}:`, `Rendez-vous pris pour ${p.legalName} :`, slot.startsAt) };
  },
};

const minute = (iso: string, n: number) => new Date(Date.parse(iso) + n * 60_000).toISOString();
/** The open times of one service on one day: nothing can be booked before these exist. Each time is sent with its own key, so a second send adds none. */
const openTimes: FormWire & { offered: () => boolean } = {
  offered: () => mayOpen,
  title: 'Open clinic times|Ouvrir des créneaux', submitLabel: 'Open clinic times|Ouvrir des créneaux', needs: ['m02:slot_publish', 'm02:book+m02:arrive'],
  fields: [
    { l: 'Service|Service', ty: 'select', req: true, options: async (ctx): Promise<Option[]> => (await resources()).map((r) => ({ value: r.id, label: resourceName(r, ctx) })) },
    { l: 'Date|Date', ty: 'date', req: true }, { l: 'From|De', ty: 'time', req: true }, { l: 'To|À', ty: 'time', req: true },
    { l: 'Minutes for each patient|Minutes par patient', ty: 'number', req: true },
  ],
  initial: (): Record<string, string> => ({ 4: '20' }),
  async submit({ values: v, key, ctx }) {
    const from = hospitalInstant(v[1], v[2])!, to = hospitalInstant(v[1], v[3])!, each = Number(v[4]);
    if (!Number.isInteger(each) || each < 5 || each > 240) throw refuse(ctx, 'Give 5 to 240 minutes for each patient.', 'Indiquez de 5 à 240 minutes par patient.');
    const n = Math.floor((Date.parse(to) - Date.parse(from)) / (each * 60_000));
    if (n < 1) throw refuse(ctx, 'The end is too soon after the start.', 'La fin est trop proche du début.');
    if (n > 60) throw refuse(ctx, 'At most 60 times in one go. Choose a shorter period.', 'Au plus 60 créneaux à la fois. Choisissez une période plus courte.');
    if (Date.parse(from) <= Date.now() && !pushed.has(key)) throw refuse(ctx, 'The start has already passed.', 'Le début est déjà passé.');
    pushed.add(key);
    // One after the other: when one is refused, those before it stay open and the same key continues where it stopped.
    for (let i = 0; i < n; i++) {
      try {
        await mx.command('scheduling', 'POST', `${S}/slots`, { resourceId: v[0], startsAt: minute(from, i * each), endsAt: minute(from, (i + 1) * each) }, stepKey(key, i + 1));
      } catch (e) {
        if (!i && statusOf(e) === 409) throw refuse(ctx, 'Times are already open for this service at that moment. Choose another start.', 'Des créneaux sont déjà ouverts pour ce service à ce moment. Choisissez un autre début.');
        if (!i || statusOf(e) === null || statusOf(e) === 0) throw e;
        return { kind: 'sent', message: `${i} of ${n} times are open. The next one was refused: look at the list, it may already be open.|${i} créneaux sur ${n} sont ouverts. Le suivant a été refusé : regardez la liste, il est peut-être déjà ouvert.` };
      }
    }
    return { kind: 'sent', message: `${n} times are open for booking.|${n} créneaux sont ouverts à la réservation.` };
  },
};
const pushed = new Set<string>();

/** The identity check made when booking lasts only some days (hospital setting m01.identityProof.provisionalDays): the service then asks for a new one. */
const checkEnded = (e: unknown) => statusOf(e) === 409 && serviceCode(e) === 'evidence_unavailable';
/** Checks the person again on arrival. The date of birth is the one they said: the registry compares it, the phone never fills it in. */
async function checkAgain(ctx: Ctx, a: Appt, birth: string | undefined, key: string) {
  const dateOfBirth = birth ? isoDate(birth) : null;
  if (!dateOfBirth) throw refuse(ctx, 'The identity check of this booking has ended. Ask the person their date of birth, fill it in and send again.', 'Le contrôle d’identité de ce rendez-vous a expiré. Demandez à la personne sa date de naissance, saisissez-la et renvoyez.');
  const p = a.patientRef ? (await people([a.patientRef])).get(a.patientRef) : undefined;
  if (!p?.legalName) throw refuse(ctx, 'The name on this record cannot be read, so the identity cannot be checked here. Use the desk computer.', 'Le nom de ce dossier ne peut pas être lu : l’identité ne peut pas être contrôlée ici. Utilisez l’ordinateur de l’accueil.');
  const proof = await mx.command<{ token: string }>('clinical', 'POST', `clinical/patients/${seg(p.patientId)}/identity-proofs`, { commandId: stepKey(key, 3), purpose: 'ARRIVAL', evidenceKind: 'DEMOGRAPHICS', legalName: p.legalName, dateOfBirth }, stepKey(key, 3)).catch(plain(ctx));
  await mx.command('scheduling', 'POST', `${S}/patient-proofs`, { token: proof.token }, stepKey(key, 4)).catch(plain(ctx));
}

/** Marks the appointment arrived (confirming it first when it was only asked for), then asks for today's ticket. */
export async function arrive(ctx: Ctx, a: Appt, pointId: string | undefined, key: string, birth?: string): Promise<{ queueNumber: number | null; deceased?: boolean }> {
  if (a.status !== 'ARRIVED') {
    // A refused step is not kept by the service, so the same keys are good for the second try.
    const mark = () => appointmentAction(a.appointmentId, 'arrive', a.version, null, key, a.status);
    await mark().catch(async (e: unknown) => {
      if (!checkEnded(e)) throw e;
      await checkAgain(ctx, a, birth, key);
      return mark().catch((again: unknown) => {
        throw checkEnded(again) ? refuse(ctx, 'The identity on this booking is no longer valid. Cancel it and book again.', 'L’identité de ce rendez-vous n’est plus valable. Annulez-le et reprenez un rendez-vous.') : again;
      });
    }).catch((e: unknown) => {
      if (a.status !== 'NO_SHOW' || serviceCode(e) !== 'invalid_transition') throw e;
      throw refuse(ctx, 'This appointment was marked “did not come” and cannot be opened again. Add the person as a walk-in, or book a new time.', 'Ce rendez-vous a été noté « absent » et ne peut plus être rouvert. Ajoutez la personne sans rendez-vous, ou réservez une nouvelle heure.');
    });
  }
  const ticket = stepKey(key, 2);
  try {
    const t = await mx.command<{ queueNumber: number }>('clinical', 'POST', 'triage/consultation-arrivals/from-appointment', { commandId: ticket, appointmentId: a.appointmentId, language: ctx.lang, ...(pointId ? { pointId } : {}) }, ticket);
    return { queueNumber: t.queueNumber };
  } catch (e) {
    // The arrival is recorded; only the ticket was refused (no point chosen for this service, or this job gives no tickets). The answer says so.
    if (serviceCode(e) === 'patient_deceased') return { queueNumber: null, deceased: true };
    if ([403, 404, 409, 422, 503].includes(statusOf(e) ?? 0)) return { queueNumber: null };
    throw e;
  }
}
const REASONS: [string, Bi][] = [
  ['PATIENT_REQUEST', 'The patient asked|À la demande du patient'], ['CLINICIAN_UNAVAILABLE', 'The doctor is not available|Médecin indisponible'],
  ['RESOURCE_UNAVAILABLE', 'The room or equipment is not available|Salle ou équipement indisponible'], ['BOOKED_IN_ERROR', 'Booked by mistake|Réservé par erreur'],
];
const why: WireField = { l: 'Reason|Motif', ty: 'select', req: true, o: REASONS.map(([, l]) => l) };
const reasonCode = (v: string) => REASONS.find(([, l]) => l.startsWith(`${v}|`))![0];

const slip: DocWire = {
  needs: ['m02:read'],
  kind: 'doc',
  load: async (ctx, row) => {
    if (raw(row).kind !== 'appointment') throw refuse(ctx, 'There is no appointment to print yet.', 'Il n’y a pas encore de rendez-vous à imprimer.');
    const a = appt(row), { number } = raw(row) as { number?: string };
    return { facts: [['Patient|Patient', row!.title], ['Record number|Numéro de dossier', number], ['Date|Date', showDate(a.startsAt, ctx.lang)], ['Time|Heure', showTime(a.startsAt, ctx.lang)], ['Service|Service', service(a, ctx)], ['Reason|Motif', a.reason]] };
  },
};
const todayList: DocWire = {
  needs: ['m02:read'],
  kind: 'doc',
  load: async (ctx) => {
    const day = await appointmentsOn(hospitalToday()), names = await people(day.map((a) => a.patientRef));
    return { number: showDate(new Date().toISOString(), ctx.lang), lines: day.map((a) => [showTime(a.startsAt, ctx.lang), nameOf(names, a.patientRef, ctx), service(a, ctx), ST[a.status]?.label ?? words(a.status)]), totals: [['Total|Total', String(day.length)]] };
  },
};
export const appointments: ScreenWire = {
  needs: ['m02:read'],
  list: { load, empty: 'No appointment today or in the next two days.|Aucun rendez-vous aujourd’hui ni dans les deux jours à venir.' },
  actions: { 'Book appointment': book, 'Open clinic times|Ouvrir des créneaux': openTimes, 'Print today’s list': todayList },
  rowActions: {
    'Appointment slip': { ...slip, when: (r) => raw(r).kind === 'appointment' },
    'Patient has arrived': {
      needs: ['m02:arrive'],
      when: may('arrive'),
      fields: [CHECKED_WITH, { l: 'Check-in point for the ticket|Point d’enregistrement pour le ticket', ty: 'select', options: (ctx) => optional(pointOptions(ctx), []), hint: 'Needed only when the hospital has not linked this service to a point.|Utile seulement si l’hôpital n’a pas lié ce service à un point.' },
        { l: 'Date of birth the person says|Date de naissance donnée par la personne', ty: 'date', hint: 'Needed only when the booking was made some days ago.|Utile seulement si le rendez-vous a été pris il y a plusieurs jours.' }],
      async submit({ values: v, row, key, ctx }) {
        const { queueNumber: n, deceased } = await arrive(ctx, appt(row), v[1] || undefined, key, v[2] || undefined);
        if (deceased) return { kind: 'sent', message: 'No ticket was given: this record says the patient has died. Check the patient number; if the record is wrong, tell the records office.|Aucun ticket n’a été donné : ce dossier indique que le patient est décédé. Vérifiez le numéro du patient ; si le dossier est faux, prévenez les archives.' };
        return { kind: 'sent', message: n === null ? 'Arrival recorded, but no ticket was given. Add the person in Arrivals.|Arrivée enregistrée, mais aucun ticket n’a été donné. Ajoutez la personne dans Arrivées.'
          : `Arrival recorded. Ticket ${ticketNo(n)}. Confirm the person in Arrivals.|Arrivée enregistrée. Ticket ${ticketNo(n)}. Confirmez la personne dans Arrivées.` };
      },
    },
    Reschedule: {
      needs: ['m02:book'],
      when: is('REQUESTED', 'CONFIRMED'), fields: [{ l: 'New date|Nouvelle date', ty: 'date', req: true }, TIME, why],
      async submit({ values: v, row, key, ctx }) {
        const a = appt(row), slot = await once(`${key}:move:${v[0]}:${v[1]}`, async () => {
          const d = await mx.get<{ resourceId: string }>('scheduling', `${S}/appointments/${seg(a.appointmentId)}`);
          return freeSlot(ctx, d.resourceId, v[0], v[1] ?? '', key);
        });
        await mx.command('scheduling', 'POST', `${S}/appointments/${seg(a.appointmentId)}/reschedule`, { expectedVersion: a.version, slotId: slot.slotId, reasonCode: reasonCode(v[2]) }, key);
        return { kind: 'sent', message: both('Moved to', 'Reporté au', slot.startsAt) };
      },
    },
    'Did not come|Patient absent': {
      needs: ['m02:no_show'], title: 'Did not come|Patient absent', submitLabel: 'Did not come|Patient absent', fields: [],
      when: may('no-show'),
      async submit({ row, key, ctx }) {
        const a = appt(row);
        // One that was only asked for is confirmed first, and that needs an identity check that still stands: nobody is here to make a new one.
        await appointmentAction(a.appointmentId, 'no-show', a.version, 'PATIENT_DID_NOT_ATTEND', key, a.status).catch((e: unknown) => {
          throw checkEnded(e) ? refuse(ctx, 'This booking was never confirmed and its identity check has ended. Use “Cancel appointment”.', 'Ce rendez-vous n’a jamais été confirmé et son contrôle d’identité a expiré. Utilisez « Annuler le rendez-vous ».') : e;
        });
        return { kind: 'sent', message: 'Recorded: the patient did not come.|Noté : le patient n’est pas venu.' };
      },
    },
    'Cancel appointment': {
      needs: ['m02:cancel'],
      when: (r) => is('REQUESTED', 'CONFIRMED')(r) || raw(r).kind === 'wait', fields: [why],
      async submit({ values: v, row, key }) {
        const x = raw(row), [path, version] = x.kind === 'wait' ? [`waitlist/${seg(x.wait.id)}`, x.wait.version] : [`appointments/${seg(appt(row).appointmentId)}`, appt(row).version];
        await mx.command('scheduling', 'POST', `${S}/${path}/cancel`, { expectedVersion: version, reasonCode: reasonCode(v[0]) }, key);
        return { kind: 'sent', message: x.kind === 'wait' ? 'Taken off the waiting list.|Retiré de la liste d’attente.' : 'Appointment cancelled.|Rendez-vous annulé.' };
      },
    },
  },
};
