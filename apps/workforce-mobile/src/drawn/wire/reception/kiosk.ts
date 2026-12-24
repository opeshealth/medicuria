/**
 * The self check-in kiosk. There is no kiosk device service, so it works with the staff session opened on the tablet and the same arrivals
 * service as the desk. It never shows a name or a record: only a ticket number, and one same answer when nothing matches.
 */
import type { Ctx, ScreenWire } from '../types';
import { hospitalToday } from '../util';
import { appointmentsOn, arrive } from './appointments';
import { missing, once, recordBy, refuse, RIGHT } from './common';
import { byTicket, pointOptions, readDay, stepOf, ticketNo, walkIn } from './queue';

const sit = (n: number) => `Your ticket is ${ticketNo(n)}. Sit down: reception will call you to check who you are.|Votre ticket est le ${ticketNo(n)}. Asseyez-vous : l’accueil vous appellera pour vérifier votre identité.` as const;
const desk = (ctx: Ctx) => refuse(ctx, 'Please go to the reception desk.', 'Adressez-vous à l’accueil.');

export const kiosk: ScreenWire = {
  needs: RIGHT.ticket,
  actions: {
    'I have an appointment': {
      needs: ['m02:arrive+m02:read_patient+patient:search'],
      fields: [{ l: 'Telephone or record number|Téléphone ou numéro de dossier', ty: 'text', req: true }, { l: 'Date of birth|Date de naissance', ty: 'date', req: true }],
      async submit({ values: v, key, ctx }) {
        const a = await once(`${key}:${v[0]}:${v[1]}`, async () => {
          const p = await recordBy(ctx, v[0], v[1]);
          return (await appointmentsOn(hospitalToday())).find((x) => x.patientRef === p.patientId && ['REQUESTED', 'CONFIRMED', 'ARRIVED'].includes(x.status)) ?? null;
        });
        if (!a) throw refuse(ctx, 'No appointment today was found. Please go to the reception desk.', 'Aucun rendez-vous trouvé aujourd’hui. Adressez-vous à l’accueil.');
        const { queueNumber } = await arrive(ctx, a, undefined, key, v[1]);
        return { kind: 'sent', message: queueNumber === null ? 'Your arrival is recorded. Go to the reception desk for your ticket.|Votre arrivée est enregistrée. Allez à l’accueil pour votre ticket.' : sit(queueNumber) };
      },
    },
    'Where am I in the line?': {
      needs: RIGHT.arrivals,
      fields: [{ l: 'Ticket number|Numéro de ticket', ty: 'text', req: true, hint: 'For example G-012|Par exemple G-012' }],
      async submit({ values: v, ctx }) {
        const n = Number(v[0].replace(/\D/g, '')), { arrivals, serviceDay } = await readDay();
        // Numbers start again each day, and the list keeps people still waiting since an earlier day: today's ticket comes first.
        const same = arrivals.filter((a) => a.queueNumber === n), mine = same.find((a) => a.serviceDay === serviceDay) ?? same[0];
        if (!n || !mine) throw refuse(ctx, 'This ticket is not on today’s list. Check the number.', 'Ce ticket n’est pas sur la liste du jour. Vérifiez le numéro.');
        const step = stepOf(mine, null);
        if (step === 'Called') return { kind: 'sent', message: 'It is your turn. Go to the door shown on the screen.|C’est votre tour. Allez à la porte indiquée à l’écran.' };
        if (step === 'New') return { kind: 'sent', message: 'Reception will call you first, to check who you are.|L’accueil vous appellera d’abord pour vérifier votre identité.' };
        if (step === 'At cashier') return { kind: 'sent', message: 'Go to the cashier first, then sit down.|Passez d’abord à la caisse, puis asseyez-vous.' };
        if (step !== 'Waiting') throw desk(ctx);
        const ahead = arrivals.filter((a) => a.pointId === mine.pointId && byTicket(a, mine) < 0 && stepOf(a, null) === 'Waiting').length;
        return { kind: 'sent', message: `${ahead} waiting with a lower number. Urgent patients may go first.|${ahead} en attente avec un numéro plus petit. Les urgences peuvent passer avant.` };
      },
    },
    'Get my ticket': {
      needs: ['consultation:arrival+patient:search', 'triage:intake+patient:search'],
      fields: [{ l: 'Patient card or record number|Carte ou numéro de dossier', ty: 'text', req: true }, { l: 'Date of birth|Date de naissance', ty: 'date', req: true }, { l: 'Service|Service', ty: 'select', req: true, options: pointOptions }],
      async submit({ values: v, key, ctx }) {
        const p = await once(`${key}:${v[0]}:${v[1]}`, () => recordBy(ctx, v[0], v[1]));
        if (!p.legalName) throw desk(ctx);
        // By name, not as the record itself: reception still checks who is standing there.
        return { kind: 'sent', message: sit((await walkIn(ctx, { name: p.legalName, pointId: v[2] }, key)).queueNumber) };
      },
    },
    'I am new': {
      needs: RIGHT.ticket,
      fields: [
        { l: 'Family name|Nom', ty: 'text', req: true }, { l: 'First names|Prénoms', ty: 'text', req: true }, { l: 'Telephone|Téléphone', ty: 'tel', req: true }, { l: 'Service|Service', ty: 'select', req: true, options: pointOptions },
        { l: 'I agree that the hospital keeps my details for my care|J’accepte que l’hôpital conserve mes informations pour mes soins', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] },
      ],
      note: 'Reception asks for the rest when it makes your record.|L’accueil demandera le reste en créant votre dossier.',
      check: (v) => (v[4] === 'No' ? ['Nothing is sent without your agreement. Please go to the reception desk.|Rien n’est envoyé sans votre accord. Adressez-vous à l’accueil.'] : []),
      submit: async ({ values: v, key, ctx }) => ({ kind: 'sent', message: sit((await walkIn(ctx, { name: `${v[0]} ${v[1]}`, phone: v[2], pointId: v[3] }, key)).queueNumber) }),
    },
    'How to pay': missing('Go to the cashier with your ticket.|Allez à la caisse avec votre ticket.'),
    'Urgent help': missing('This tablet cannot call for help. Tell the nearest member of staff, or go straight to Emergency.|Cette tablette ne peut pas appeler à l’aide. Prévenez l’agent le plus proche, ou allez directement aux Urgences.'),
  },
};
