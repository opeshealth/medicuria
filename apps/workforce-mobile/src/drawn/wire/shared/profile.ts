/**
 * The patient's profile for a job at a desk (drawing 22, "w-patient360"): each part only for the desks the drawing gives it to, and only when the
 * job holds the right its service checks. Each part is read when it is opened. Doctors and nurses open the full chart, and the pharmacy its own paper.
 */
import { orderResults, patientLabOrders } from '../../../consult/results';
import { flagText } from '../../../consult/text';
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import { bill, money, rowsOf } from '../money/kit';
import type { Ctx, Needs, Tone, WireRow } from '../types';
import { join, showDate, showDateTime, showSex } from '../util';
import { keepNumbers, recordNo, say, words, type PatientName } from './common';

export type Line = { id: string; title: string; sub?: string; status?: { label: Bi; tone?: Tone } };
export type Part = { facts?: NonNullable<WireRow['facts']>; lines?: Line[]; /** Said when there are no lines. */ none?: Bi; /** A sentence that must be read first. */ alert?: Bi };
type Tab = { key: string; label: Bi; needs: Needs; desks: readonly string[]; load(ctx: Ctx, patientId: string): Promise<Part> };

const DESKS = ['reception', 'records', 'cashier', 'billing', 'finance', 'insurance', 'lab', 'radiologist', 'sonographer'] as const;

export type Person = PatientName & { identityStatus?: string | null };
/** Names, number, age and sex from the registry. */
export async function person(patientId: string): Promise<Person> {
  const p = await mx.get<Person>('clinical', `clinical/patients/${seg(patientId)}`);
  keepNumbers([{ patientId, patientNumber: p.patientNumber }]);
  return { ...p, patientId };
}
const IDENTITY: Record<string, Bi> = { VERIFIED: 'Verified|Vérifiée', PROVISIONAL: 'Not verified yet|Pas encore vérifiée', MERGED: 'Joined to another record|Fusionnée avec un autre dossier' };
async function overview(ctx: Ctx, id: string): Promise<Part> {
  const p = await person(id);
  return { facts: [
    ['Record number|N° de dossier', recordNo(id)], ['Date of birth|Date de naissance', showDate(p.dateOfBirth, ctx.lang)],
    ['Age (estimated)|Âge (estimé)', p.dateOfBirth ? null : p.estimatedAgeYears], ['Sex|Sexe', showSex(p.administrativeSex, ctx.lang)],
    ['Identity|Identité', p.identityStatus && say(IDENTITY[p.identityStatus] ?? words(p.identityStatus), ctx.lang), p.identityStatus === 'VERIFIED' ? 'ok' : 'warn'],
  ] };
}

type Attribute = { attributeId: string; kind: string; code: string | null; fields?: Record<string, string | undefined> };
const CONTACT: Record<string, Bi> = { PHONE: 'Phone|Téléphone', NEXT_OF_KIN_PHONE: 'Phone of the next of kin|Téléphone du proche', EMAIL: 'Email|E-mail' };
/** Contacts only: card and identity numbers stay on the hospital computer. */
async function contacts(ctx: Ctx, id: string): Promise<Part> {
  const items = (await mx.get<{ items?: Attribute[] }>('clinical', `clinical/patients/${seg(id)}/attributes`)).items ?? [];
  const facts = items.flatMap((a): NonNullable<WireRow['facts']> => {
    const f = a.fields ?? {};
    if (a.kind === 'CONTACT') return [[CONTACT[a.code ?? ''] ?? words(a.code), f.value]];
    if (a.kind === 'ADDRESS') return [['Address|Adresse', [f.line1, f.line2, f.locality, f.region].filter(Boolean).join(', ')]];
    return a.kind === 'ALIAS' ? [['Other name|Autre nom', f.value]] : [];
  });
  return { facts, none: 'No telephone or address is recorded.|Aucun téléphone ni adresse enregistré.' };
}

const REQUESTS = 10;
/** The ten latest requests. A result nobody verified yet is said to be waiting, without its value. */
async function laboratory(ctx: Ctx, id: string): Promise<Part> {
  const orders = (await patientLabOrders(id)).filter((o) => o.status !== 'CANCELLED').slice(0, REQUESTS);
  const lines = await Promise.all(orders.map(async (o): Promise<Line[]> => {
    const done = (await orderResults(o.orderId)).filter((r) => r.status === 'VERIFIED');
    if (!done.length) return [{ id: o.orderId, title: (o.testCodes ?? []).map(words).join(', ') || say('Laboratory request|Demande de laboratoire', ctx.lang), sub: showDate(o.requestedAt, ctx.lang), status: { label: 'Waiting|En attente', tone: 'warn' } }];
    return done.map((r) => {
      const flag = r.interpretation && r.interpretation !== 'NOT_EVALUATED' ? r.interpretation : '', plain = !flag || /^(normal|n|within)/i.test(flag);
      return {
        id: r.resultId, title: `${words(r.analyteCode)}: ${join([r.valueNumeric ?? r.valueText, r.unit].filter((v) => v != null && v !== '').join(' '))}`, sub: join(words(r.testCode), showDateTime(r.verifiedAt, ctx.lang)),
        status: flag ? { label: flagText(flag, ctx.lang), tone: plain ? 'ok' : 'bad' } : { label: 'Verified|Validé', tone: 'plain' },
      };
    });
  }));
  return { lines: lines.flat(), none: 'No laboratory request.|Aucune demande de laboratoire.' };
}
type Imaging = { requestId: string; procedureDisplay?: string | null; modalityCode?: string | null; createdAt?: string | null; lifecycleState?: string | null; cancelledAt?: string | null; releasedAt?: string | null };
async function imaging(ctx: Ctx, id: string): Promise<Part> {
  const items = (await mx.get<{ items?: Imaging[] }>('clinical', `imaging/patients/${seg(id)}/requests`)).items ?? [];
  return {
    none: 'No imaging request.|Aucune demande d’imagerie.',
    lines: items.map((x) => ({
      id: x.requestId, title: x.procedureDisplay || words(x.modalityCode), sub: showDate(x.createdAt, ctx.lang),
      status: x.cancelledAt ? { label: 'Cancelled|Annulé', tone: 'plain' } : x.releasedAt ? { label: 'Released|Remis', tone: 'ok' } : x.lifecycleState === 'VERIFIED' ? { label: 'Report verified|Compte rendu vérifié', tone: 'ok' } : { label: 'In progress|En cours', tone: 'warn' },
    })),
  };
}

type Appointment = { appointmentId: string; status: string; startsAt: string; resourceNameEn?: string | null; resourceNameFr?: string | null; resourceCode?: string | null };
const BOOKED: Record<string, { label: Bi; tone: Tone }> = {
  REQUESTED: { label: 'Asked for|Demandé', tone: 'warn' }, CONFIRMED: { label: 'Booked|Prévu', tone: 'info' }, ARRIVED: { label: 'Arrived|Arrivé', tone: 'ok' }, FULFILLED: { label: 'Seen|Vu', tone: 'plain' },
  CANCELLED: { label: 'Cancelled|Annulé', tone: 'plain' }, NO_SHOW: { label: 'Did not come|Absent', tone: 'bad' },
};
async function appointments(ctx: Ctx, id: string): Promise<Part> {
  const items = (await mx.get<{ items?: Appointment[] }>('scheduling', `scheduling/patients/${seg(id)}/appointments`, { limit: 50 })).items ?? [];
  return { none: 'No appointment.|Aucun rendez-vous.', lines: items.map((a) => ({ id: a.appointmentId, title: showDateTime(a.startsAt, ctx.lang), sub: (ctx.lang === 'fr' && a.resourceNameFr) || a.resourceNameEn || words(a.resourceCode), status: BOOKED[a.status] ?? { label: words(a.status), tone: 'plain' } })) };
}

const PAGE = 200, PAGES = 10;
/** The service lists the open accounts, not one patient's: the list is read until the patient is found. When it is longer than what was read, that is said. */
async function account(ctx: Ctx, id: string): Promise<Part> {
  const m = await money(ctx);
  for (let i = 0; i < PAGES; i++) {
    const got = rowsOf(await bill('worklists/patient-debt', { kind: 'ALL', offset: i * PAGE, limit: PAGE })), mine = got.filter((a) => String(a.patientRef ?? '').toLowerCase() === id.toLowerCase());
    if (mine.length) {
      return { facts: mine.flatMap((a): NonNullable<WireRow['facts']> => [
        ['Not billed yet|Pas encore facturé', m.show(a.unbilledWipMinor, a.currency)], ['Billed and due|Facturé et dû', m.show(a.billedDueMinor, a.currency)],
        ['Deposits held|Avances détenues', m.show(a.depositsHeldMinor, a.currency)], ['Balance to pay|Solde à payer', m.show(a.netPayableMinor, a.currency), a.cleared === true ? 'ok' : 'warn'],
      ]) };
    }
    if (got.length < PAGE) return { none: 'No open account.|Aucun compte ouvert.' };
  }
  return { alert: 'Not found among the first accounts. Look for the patient on the accounts page.|Introuvable parmi les premiers comptes. Cherchez le patient sur la page des comptes.' };
}

const CONSENT: Record<string, { label: Bi; tone: Tone }> = {
  RECORDED: { label: 'Consent given|Consentement donné', tone: 'ok' }, REFUSED: { label: 'Refused|Refusé', tone: 'bad' }, WAITING_APPROVAL: { label: 'Waiting for approval|En attente d’approbation', tone: 'warn' },
  EMERGENCY: { label: 'Emergency care|Soins d’urgence', tone: 'warn' }, EMERGENCY_ENDED: { label: 'Emergency care ended|Soins d’urgence terminés', tone: 'plain' }, NOT_RECORDED: { label: 'Nothing recorded|Rien d’enregistré', tone: 'warn' },
};
async function consent(ctx: Ctx, id: string): Promise<Part> {
  const c = await mx.get<{ state: string; recordedAt?: string | null; expiresAt?: string | null }>('privacy', 'privacy/care-consents', { subjectRef: id }), st = CONSENT[c.state] ?? { label: words(c.state), tone: 'plain' as Tone };
  return { facts: [['Consent to care|Consentement aux soins', st.label, st.tone], ['Recorded|Enregistré', showDateTime(c.recordedAt, ctx.lang)], ['Valid until|Valable jusqu’au', showDateTime(c.expiresAt, ctx.lang)]] };
}

export const TABS: Tab[] = [
  { key: 'overview', label: 'Overview|Vue d’ensemble', needs: ['patient:read'], desks: DESKS, load: overview },
  { key: 'identity', label: 'Contacts|Contacts', needs: ['patient:attribute-read'], desks: ['reception', 'records', 'cashier', 'billing', 'finance', 'insurance'], load: contacts },
  { key: 'results', label: 'Laboratory|Laboratoire', needs: ['lab:read'], desks: ['lab'], load: laboratory },
  { key: 'imaging', label: 'Imaging|Imagerie', needs: ['imaging:read'], desks: ['radiologist', 'sonographer'], load: imaging },
  { key: 'appts', label: 'Appointments|Rendez-vous', needs: ['m02:read_patient+service:scheduling'], desks: ['reception'], load: appointments },
  { key: 'billing', label: 'Account|Compte', needs: ['m19:read'], desks: ['cashier', 'billing', 'finance', 'insurance'], load: account },
  { key: 'cover', label: 'Consent|Consentement', needs: ['m32:read+service:privacy'], desks: ['reception', 'records', 'cashier', 'billing', 'finance', 'insurance'], load: consent },
];
const holds = (needs: Needs, held: readonly string[]) => needs.some((n) => n.split('+').every((r) => held.includes(r)));
/** The parts this person sees; none when the desk has no profile or the job may not read patients. */
export const profileTabs = (desk: string, held: readonly string[]): Tab[] => (held.includes('patient:read') ? TABS.filter((t) => t.desks.includes(desk) && holds(t.needs, held)) : []);
