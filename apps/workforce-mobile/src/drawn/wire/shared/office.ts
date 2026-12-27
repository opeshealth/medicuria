/** Messages between staff, stock requests, help, incidents of the whole hospital, colleagues, reports, certificates and the phone's waiting list. */
import { reportList, runGet, runList, runsProcess, type ReportDef, type ReportRun, type RunSection } from '../../../admin/api';
import { casualtyBoard, casualtyCommand, DISPOSITION_TEXT, KIND_TEXT, LEVEL_TEXT, sexText, statusChange, statusGet, statusHistory, TAG_TEXT, type Casualty, type TriageTag } from '../../../emergency/api';
import { getHospitalIdentity } from '../../../hospital/identity';
import { mx, seg } from '../../../medicuria/gateway';
import { staffDirectory } from '../../../self/api';
import { SPEC, type Bi } from '../../spec';
import type { FormWire, MissingWire, Needs, Option, ScreenMap, ScreenWire, Tone, Values, WireRow } from '../types';
import { daysAfter, hospitalInstant, hospitalToday, isoDate, join, num, showDate, showDateTime, stepKey, typedDate, wireZone } from '../util';
import { addDays, can, ifAllowed, myProfile, NOT_LINKED, oneLine, page, rawOf, refuse, say, SELF, signedColleagues, staffNames, told, tooLong, tooShort, words, type HrProfile } from './common';

const missing = (why: Bi): MissingWire => ({ kind: 'missing', why });
const NOT_FROM_PHONE: Bi = 'The hospital’s system cannot take this from a phone yet.|Le système de l’hôpital ne peut pas encore recevoir ceci d’un téléphone.';
const IN_HR: Bi = 'Human resources does this on the hospital computer.|Les ressources humaines font ceci sur l’ordinateur de l’hôpital.';

// ---------------------------------------------------------------- messages

const M = 'operations/connectors/M37';
/** NotificationDeliveryService: the inbox, its read marks and confirmations; writing needs m37:create. */
const INBOX: Needs = ['m37:inbox', 'm37:acknowledge'], WRITE: Needs = ['m37:create'];
/** The service answers with its column names. */
type Message = { item_id: string; title: string | null; body?: string | null; sender_ref?: string | null; recipient_ref?: string | null; channel?: string | null; /** The system wrote it, not the colleague it is sent for. */ from_system?: boolean; state: string; created_at: string; read_at?: string | null; acknowledged_at?: string | null; actionRequired?: boolean; noteRequired?: boolean };
/** nameless: the sender is not a colleague of the staff list (a service of the hospital), so there is nobody to answer. */
type MessageRow = Message & { sent: boolean; nameless?: boolean };
/** A sender is the bare account id, a recipient carries "staff:". */
const personOf = (r: string | null | undefined) => (r ? /^(?:staff:)?([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.exec(r)?.[1] ?? null : null);
/** Times the emergency service writes without a zone are UTC; a time with its zone stays as it is. */
export const utcTime = (at: string | null | undefined) => (at && /^\d{4}-\d\d-\d\d[ T][\d:.]+$/.test(at) ? `${at.replace(' ', 'T')}Z` : at);
const msg = (r: WireRow) => r.raw as MessageRow;
const compose = async (to: string, text: string, lang: string, key: string) => {
  const line = oneLine(text), title = line.length > 80 ? `${line.slice(0, 79)}…` : line;
  await mx.command('operations', 'POST', `${M}/compose`, { recipientRef: to, title, body: text.trim(), severity: 'MEDIUM', locale: lang, commandId: key }, key);
  return { kind: 'sent' as const };
};
/** The hospital's own notices carry both languages in one title ("English / Français"): the reader's is shown. What a person wrote stays as written. */
const oneLanguage = (m: Message, l: 'en' | 'fr') => { const two = personOf(m.sender_ref) && !m.from_system ? [] : (m.title ?? '').split(' / '); return two.length === 2 ? two[l === 'fr' ? 1 : 0] : m.title; };
const messages: ScreenWire = {
  needs: INBOX,
  list: {
    async load(ctx) {
      const l = ctx.lang;
      const [inbox, sent, staff] = await Promise.all([mx.get<Message[]>('operations', `${M}/inbox`, { limit: 50 }), can('m37:create', 'm37:inbox') ? ifAllowed(mx.get<Message[]>('operations', `${M}/sent`, { limit: 50 })) : null, staffNames()]);
      const all: MessageRow[] = [...inbox.map((m) => ({ ...m, sent: false })), ...(sent ?? []).map((m) => ({ ...m, sent: true }))];
      return all.sort((a, b) => b.created_at.localeCompare(a.created_at)).map((m): WireRow => {
        const other = staff(personOf(m.sent ? m.recipient_ref : m.sender_ref)), read = m.sent || !!m.read_at || m.state === 'ACKNOWLEDGED';
        return {
          id: `${m.sent ? 'sent' : 'in'}:${m.item_id}`, title: oneLanguage(m, l) || say('Message|Message', l), sub: join(other || (!m.sent && (m.from_system || !personOf(m.sender_ref)) && say('Hospital system|Système de l’hôpital', l)), showDateTime(m.created_at, l)),
          status: m.sent ? (m.acknowledged_at || m.state === 'ACKNOWLEDGED' ? { label: 'Seen|Vu', tone: 'ok' } : { label: 'Sent|Envoyé', tone: 'plain' }) : read ? { label: 'Read|Lu', tone: 'plain' } : { label: 'Unread|Non lu', tone: 'info' },
          tags: [m.sent ? 'Sent' : read ? 'Read' : 'Unread'],
          facts: [[m.sent ? 'To|À' : 'From|De', other], ['Message|Message', m.body], ['Received|Reçu', showDateTime(m.created_at, l)], ['Confirmed|Confirmé', showDateTime(m.acknowledged_at, l)]], raw: { ...m, nameless: !m.sent && !other },
        };
      });
    },
    empty: 'No message.|Aucun message.',
  },
  actions: {
    'New message': {
      needs: WRITE,
      fields: [{ l: 'To|À', ty: 'select', req: true, options: signedColleagues }, { l: 'Message|Message', ty: 'textarea', req: true }],
      check: (v) => tooLong(v[1], 2000, 'Message|Message'),
      submit: ({ values, key, ctx }) => compose(`staff:${values[0]}`, values[1], ctx.lang, key),
    },
  },
  rowActions: {
    Reply: {
      needs: WRITE,
      when: (r) => !msg(r).sent && !msg(r).nameless && !!personOf(msg(r).sender_ref),
      check: (v) => tooLong(v[0], 2000, 'Reply|Réponse'),
      submit: ({ values, row, key, ctx }) => compose(`staff:${personOf(rawOf<MessageRow>(row).sender_ref)}`, values[0], ctx.lang, key),
    },
    'Mark as read|Marquer comme lu': {
      when: (r) => !msg(r).sent && !msg(r).read_at,
      fields: [],
      async submit({ row, key }) { await mx.command('operations', 'POST', `${M}/inbox/read`, { itemIds: [rawOf<MessageRow>(row).item_id] }, key); return { kind: 'sent' }; },
    },
    'Confirm you have seen it|Confirmer que vous l’avez vu': {
      // NotificationDeliveryService.acknowledge: delivered, or raised to a person (actionRequired).
      when: (r) => !msg(r).sent && msg(r).state !== 'ACKNOWLEDGED' && (['DELIVERED', 'ESCALATED'].includes(msg(r).state) || !!msg(r).actionRequired),
      fields: [{ l: 'What you did|Ce que vous avez fait', ty: 'textarea', hint: 'Needed for some alerts.|Demandé pour certaines alertes.' }],
      check: (v, _ctx, row) => (row && msg(row).noteRequired && !oneLine(v[0] ?? '') ? ['Write what you did about this alert.|Écrivez ce que vous avez fait pour cette alerte.'] : tooLong(v[0] ?? '', 500, 'What you did|Ce que vous avez fait')),
      async submit({ values, row, key, ctx }) {
        const note = oneLine(values[0] ?? '');
        await told(mx.command('operations', 'POST', `${M}/${seg(rawOf<MessageRow>(row).item_id)}/acknowledge`, note ? { note } : {}, key),
          { not_delivered: 'This message is still being delivered. Try again in a minute.|Ce message est encore en cours de remise. Réessayez dans une minute.' }, ctx.lang);
        return { kind: 'sent' };
      },
    },
  },
};

// ---------------------------------------------------------------- stock requests

const S = 'operations/M22/stores';
/** StockRequestService: every step of a department's own request. */
const ASK: Needs = ['m22:request'];
type StockRequest = { requestNo: string; unitCode: string; status: string; priority: string; neededBy: string | null; requestedByName?: string | null; createdAt: string; lineCount: number; firstTitle: string | null; version: number };
type StockLine = { lineNo: number; stockItemId: string; title: string; unit: string | null; quantityRequested: number; quantityIssued: number | null };
type StockDetail = StockRequest & { lines: StockLine[]; reason: string | null };
type Unit = { unitCode: string; en: string; fr: string; requestsOff?: boolean };
const STOCK: Record<string, { label: Bi; tone: Tone }> = {
  DRAFT: { label: 'Draft|Brouillon', tone: 'plain' }, HEAD_APPROVAL: { label: 'Head approval|Validation du chef', tone: 'warn' }, SUBMITTED: { label: 'Submitted|Transmis', tone: 'info' }, APPROVED: { label: 'Approved|Approuvé', tone: 'info' },
  PICKING: { label: 'Picking|Prélèvement en stock', tone: 'info' }, ISSUED: { label: 'Issued|Délivré', tone: 'warn' }, PART_ISSUED: { label: 'Part issued|Servi en partie', tone: 'warn' }, RECEIVED: { label: 'Received|Reçu', tone: 'ok' },
  REJECTED: { label: 'Rejected|Rejeté', tone: 'bad' }, CANCELLED: { label: 'Cancelled|Annulé', tone: 'plain' },
};
const stockOf = (r: WireRow) => r.raw as StockRequest;
const detail = (no: string) => mx.get<StockDetail>('operations', `${S}/requests/${seg(no)}`);
const less = (v: Values) => v[0] === 'Less than was sent';
const REQUESTS_OFF: Bi = 'This hospital has switched off stock requests from the laboratory. Ask the stores manager.|Cet hôpital a désactivé les demandes de stock du laboratoire. Adressez-vous au responsable du magasin.';
/** The departments this person may ask for; the ones the hospital switched off (m22.laboratory.mayRequestStock) are left out. */
const askingUnits = async () => { const all = await mx.get<Unit[]>('operations', `${S}/request-units`); return { all, open: all.filter((x) => x.requestsOff !== true) }; };
const stock: ScreenWire = {
  needs: ASK,
  list: {
    load: async (ctx) => (await mx.get<StockRequest[]>('operations', `${S}/requests`, { scope: 'mine', limit: 100 })).map((r): WireRow => ({
      id: r.requestNo, title: join(r.firstTitle, r.lineCount > 1 && `+${r.lineCount - 1}`) || r.requestNo, sub: join(r.requestNo, showDate(r.createdAt, ctx.lang)), status: STOCK[r.status] ?? { label: words(r.status), tone: 'plain' },
      facts: [['Request number|N° de demande', r.requestNo], ['Urgency|Urgence', r.priority === 'URGENT' ? say('Urgent|Urgent', ctx.lang) : say('Routine|Courant', ctx.lang)], ['Needed by|Pour le', showDate(r.neededBy, ctx.lang)], ['Asked by|Demandé par', r.requestedByName]], raw: r,
    })),
    empty: 'No stock request yet.|Aucune demande de stock pour l’instant.',
  },
  actions: {
    'New request': {
      blocked: async () => { const { all, open } = await askingUnits(); return all.length > 0 && !open.length ? REQUESTS_OFF : null; },
      fields: [
        { l: 'Item|Article', ty: 'select', req: true, options: async (ctx) => (await mx.get<{ stockItemId: string; title: string; unit: string | null; available: number | null }[]>('operations', `${S}/request-catalogue`, { limit: 200 })).map((i) => ({ value: i.stockItemId, label: join(i.title, i.unit, i.available === 0 && say('none in store|rien en magasin', ctx.lang)) })) },
        { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'Urgency|Urgence', ty: 'select', req: true, o: ['Routine|Courant', 'Urgent|Urgent'] },
        {
          l: 'For which service|Pour quel service', ty: 'select', req: true,
          options: async (ctx) => {
            const u = (await askingUnits()).open;
            return u.length ? u.map((x) => ({ value: x.unitCode, label: ctx.lang === 'fr' ? x.fr : x.en })) : refuse('You are not on the list of people who ask the store for a service. Ask the administrator to add you.|Vous n’êtes pas sur la liste des personnes qui demandent au magasin pour un service. Demandez à l’administrateur de vous ajouter.', ctx.lang);
          },
        },
        { l: 'Needed by|Pour le', ty: 'date', req: true }, { l: 'Why it is needed|Justification', ty: 'textarea', req: true },
      ],
      initial: () => ({ 2: 'Routine', 4: typedDate(addDays(hospitalToday(), 1)) }),
      check: (v) => [...whole(v[1], 1), ...(isoDate(v[4])! < hospitalToday() ? ['The day needed has passed.|Le jour souhaité est passé.'] : []), ...reason(v[5])],
      async submit({ values: v, key }) {
        await mx.command('operations', 'POST', `${S}/requests`, { unitCode: v[3], neededBy: isoDate(v[4]), priority: v[2] === 'Urgent' ? 'URGENT' : 'ROUTINE', reason: oneLine(v[5]), lines: [{ stockItemId: v[0], quantity: num(v[1]) }], submit: true, commandId: key }, key);
        return { kind: 'sent' };
      },
    },
  },
  rowActions: {
    Submit: {
      when: (r) => stockOf(r).status === 'DRAFT',
      initial: async (_ctx, row) => ({ 0: (await detail(rawOf<StockRequest>(row).requestNo)).reason ?? '' }),
      check: (v) => reason(v[0]),
      async submit({ values, row, key }) {
        const r = rawOf<StockRequest>(row), why = oneLine(values[0]), path = `${S}/requests/${seg(r.requestNo)}`;
        const d = await detail(r.requestNo);
        // The new reason is kept first, also when it was corrected after a refused sending. When it is already kept, the same sending is repeated, so it counts once.
        let version = d.status === 'DRAFT' ? d.version : d.version - 1;
        if (d.status === 'DRAFT' && why !== d.reason) {
          await mx.command('operations', 'POST', `${path}/draft`, { neededBy: d.neededBy, priority: d.priority, reason: why, lines: d.lines.map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantityRequested })), expectedVersion: version, commandId: stepKey(key, 1) }, stepKey(key, 1));
          version += 1;
        }
        await mx.command('operations', 'POST', `${path}/submit`, { expectedVersion: version, commandId: key }, key);
        return { kind: 'sent' };
      },
    },
    'Confirm receipt': {
      when: (r) => ['ISSUED', 'PART_ISSUED'].includes(stockOf(r).status),
      note: 'Count before you confirm. This closes the request.|Comptez avant de confirmer. Ceci clôt la demande.',
      fields: [
        { l: 'What arrived|Ce qui est arrivé', ty: 'select', req: true, o: ['Everything that was sent|Tout ce qui a été envoyé', 'Less than was sent|Moins que ce qui a été envoyé'] },
        {
          l: 'Item|Article', ty: 'select', req: true, when: less,
          options: async (ctx, row) => (await detail(rawOf<StockRequest>(row).requestNo)).lines.filter((l) => (l.quantityIssued ?? 0) > 0).map((l): Option => ({ value: String(l.lineNo), label: `${l.title} · ${say('sent|envoyé', ctx.lang)} ${l.quantityIssued}` })),
        },
        { l: 'Quantity received|Quantité reçue', ty: 'number', req: true, when: less }, { l: 'Difference, if any|Écart éventuel', ty: 'textarea', req: true, when: less, hint: 'If several items are short, confirm on the hospital computer.|Si plusieurs articles manquent, confirmez sur l’ordinateur de l’hôpital.' },
      ],
      check: (v) => (less(v) ? [...whole(v[2], 0), ...reason(v[3])] : []),
      async submit({ values: v, row, key, ctx }) {
        const r = rawOf<StockRequest>(row), d = await detail(r.requestNo), got = num(v[2] ?? '') ?? 0;
        const lines = d.lines.map((l) => ({ lineNo: l.lineNo, quantityReceived: less(v) && String(l.lineNo) === v[1] ? got : l.quantityIssued ?? 0 }));
        const short = d.lines.find((l) => less(v) && String(l.lineNo) === v[1]);
        if (short && got >= (short.quantityIssued ?? 0)) refuse('The quantity is not less than what was sent.|La quantité n’est pas inférieure à ce qui a été envoyé.', ctx.lang);
        await mx.command('operations', 'POST', `${S}/requests/${seg(r.requestNo)}/receipt`, { lines, shortReason: less(v) ? oneLine(v[3]) : null, expectedVersion: r.version, commandId: key }, key);
        return { kind: 'sent' };
      },
    },
    'Cancel request': {
      when: (r) => ['DRAFT', 'HEAD_APPROVAL', 'SUBMITTED', 'APPROVED'].includes(stockOf(r).status),
      check: (v) => reason(v[0]),
      async submit({ values, row, key }) {
        const r = rawOf<StockRequest>(row);
        await mx.command('operations', 'POST', `${S}/requests/${seg(r.requestNo)}/cancel`, { reason: oneLine(values[0]), expectedVersion: r.version, commandId: key }, key);
        return { kind: 'sent' };
      },
    },
  },
};
function whole(v: string, min: number): Bi[] { const n = num(v); return n !== null && Number.isInteger(n) && n >= min ? [] : [`Quantity: a whole number, ${min} or more.|Quantité : un nombre entier, ${min} ou plus.`]; }
function reason(v: string): Bi[] { return [...tooShort(v, 5, 'Reason|Motif'), ...tooLong(v, 500, 'Reason|Motif')]; }

// ---------------------------------------------------------------- help

/** reliability-core SupportRequestService. */
const SUPPORT: Needs = ['m40:support_request+service:reliability'];
type Support = { id: string; number: string; status: string; description: string; reportedAt: string; acknowledgedAt: string | null; resolvedAt: string | null };
const report: FormWire = {
  needs: SUPPORT,
  title: 'Report a problem|Signaler un problème',
  fields: [{ l: 'What happened|Ce qui s’est passé', ty: 'textarea', req: true }],
  note: 'This goes to the computer team. Do not write a patient’s name.|Ceci va à l’équipe informatique. N’écrivez pas le nom d’un patient.',
  check: (v) => [...tooShort(v[0], 5, 'What happened|Ce qui s’est passé'), ...tooLong(v[0], 500, 'What happened|Ce qui s’est passé')],
  async submit({ values, key }) {
    const r = await mx.command<{ number?: string }>('reliability', 'POST', 'reliability/support-requests', { description: values[0].trim() }, key);
    return { kind: 'sent', message: r?.number ? `Sent. Your number: ${r.number}.|Envoyé. Votre numéro : ${r.number}.` : undefined };
  },
};
const help: ScreenWire = {
  needs: SUPPORT,
  list: {
    load: async (ctx) => ((await mx.get<{ items?: Support[] }>('reliability', 'reliability/support-requests/mine')).items ?? []).map((s): WireRow => ({
      id: s.id, title: s.description, sub: join(s.number, showDateTime(s.reportedAt, ctx.lang)),
      status: s.resolvedAt ? { label: 'Solved|Résolu', tone: 'ok' } : s.acknowledgedAt ? { label: 'Being handled|En cours', tone: 'info' } : { label: 'Sent|Envoyé', tone: 'warn' },
      facts: [['Seen by the team|Vu par l’équipe', showDateTime(s.acknowledgedAt, ctx.lang)], ['Solved|Résolu', showDateTime(s.resolvedAt, ctx.lang)]], raw: s,
    })),
    empty: 'You have not reported a problem.|Vous n’avez signalé aucun problème.',
  },
  actions: { 'Report a problem|Signaler un problème': report },
  rowActions: { 'Report a problem': { ...missing('Use the button at the top of the page.|Utilisez le bouton en haut de la page.'), when: () => false } },
};
/** The manual and the colour guide are for everybody; the problems below them only for a job that may report one. */
const manual: ScreenWire = { ...help, needs: undefined, list: { uncounted: true, load: async (ctx) => (can(...SUPPORT) ? (await ifAllowed(help.list!.load(ctx))) ?? [] : []), empty: 'No problem reported from this account.|Aucun problème signalé depuis ce compte.' }, actions: { ...help.actions, 'Open the manual|Ouvrir le manuel': { kind: 'open', href: () => '/(staff)/manual' }, 'Colour guide|Guide des couleurs': { kind: 'open', href: () => '/(staff)/desk/w-colours' } } };
/** Only what this hospital really recorded about itself. */
const about: ScreenWire = {
  ...help,
  needs: undefined,
  list: {
    uncounted: true,
    async load(ctx) {
      const h = getHospitalIdentity();
      return h?.name ? [{ id: 'hospital', title: h.name, sub: say('This hospital|Cet hôpital', ctx.lang) }] : [];
    },
    empty: 'The hospital’s details are not on this phone yet.|Les informations de l’hôpital ne sont pas encore sur ce téléphone.',
  },
  actions: { ...help.actions, 'About this app|À propos de l’application': { kind: 'open', href: () => '/(staff)/about' } },
};

// ---------------------------------------------------------------- hospital-wide emergency

/** operations-core EmergencyStatus and CasualtyBoard. The status itself is read by every member of the hospital. */
const DECLARE: Needs = ['m29:emergency_declare', 'm29:emergency_start'], CASUALTIES: Needs = [...DECLARE, 'm29:casualty_read', 'm29:casualty_record'];
const emergency: ScreenWire = {
  list: {
    uncounted: true,
    async load(ctx) {
      const l = ctx.lang, [now, history] = await Promise.all([statusGet(), can(...CASUALTIES, 'm29:read') ? ifAllowed(statusHistory()) : null]);
      const row = (id: string, s: typeof now, why?: string, at?: string): WireRow => ({
        id, title: LEVEL_TEXT[l][s.level] ?? words(s.level), sub: join(s.kind && (KIND_TEXT[l][s.kind] ?? words(s.kind)), s.incident, showDateTime(utcTime(at) ?? s.changedAt, l)),
        status: id === 'now' ? { label: 'Now|En ce moment', tone: s.level === 'NORMAL' ? 'ok' : 'bad' } : { label: 'Earlier|Avant', tone: 'plain' },
        facts: [['Place|Lieu', s.location], ['Casualties expected|Victimes attendues', s.expectedCasualties], ['Reason|Motif', why]], raw: s,
      });
      return [row('now', now), ...(history?.changes ?? []).slice(0, 30).map((c, i) => row(`h${i}`, c, c.reason, c.recordedAt))];
    },
  },
  rowActions: {
    'Declare an incident': {
      needs: DECLARE,
      when: (r) => r.id === 'now' && (r.raw as { canDeclare?: boolean }).canDeclare !== false && (r.raw as { level: string }).level !== 'MASS_CASUALTY',
      note: 'Shown on phones where Medicuria is open. No message is sent: call the teams you need.|Affiché sur les téléphones où Medicuria est ouvert. Aucun message n’est envoyé : appelez les équipes nécessaires.',
      check: (v) => [...tooShort(v[1], 5, 'What happened|Ce qui s’est passé'), ...tooLong(v[1], 300, 'What happened|Ce qui s’est passé')],
      async submit({ values, row, key }) {
        const what = oneLine(values[1]), mass = values[0] === 'Mass casualty', kind = values[0] === 'Fire' ? 'FIRE' : values[0] === 'Outbreak' ? 'OUTBREAK' : 'OTHER';
        await statusChange({ level: mass ? 'MASS_CASUALTY' : 'ALERT', kind, incident: what.length > 120 ? `${what.slice(0, 119)}…` : what, expectedVersion: rawOf<{ version: number }>(row).version, reason: what }, key);
        return { kind: 'sent', message: 'Declared. No message was sent: call the teams you need.|Déclaré. Aucun message n’a été envoyé : appelez les équipes nécessaires.' };
      },
    },
  },
  actions: { 'Open the emergency page|Ouvrir la page d’urgence': { kind: 'open', href: () => '/(staff)/emergency' } },
};
const TAG_TONE: Record<TriageTag, Tone> = { IMMEDIATE: 'bad', DELAYED: 'warn', MINIMAL: 'ok', EXPECTANT: 'info', DEAD: 'plain' };
const TAG_OF: Record<string, TriageTag> = { Red: 'IMMEDIATE', Yellow: 'DELAYED', Green: 'MINIMAL', Black: 'DEAD' };
const casualties: ScreenWire = {
  needs: CASUALTIES,
  list: {
    load: async (ctx) => (await casualtyBoard()).casualties.map((c): WireRow => ({
      id: c.casualtyId, title: `${say('Casualty|Victime', ctx.lang)} ${c.tag}`, sub: join(DISPOSITION_TEXT[ctx.lang][c.disposition], sexText(c.sex, ctx.lang)), status: { label: `${TAG_TEXT.en[c.triageTag]}|${TAG_TEXT.fr[c.triageTag]}`, tone: TAG_TONE[c.triageTag] },
      facts: [['Description|Description', c.description], ['Estimated age|Âge estimé', c.estimatedAge], ['Registered|Inscrit', showDateTime(utcTime(c.registeredAt), ctx.lang)], ['Last change|Dernier changement', showDateTime(utcTime(c.updatedAt), ctx.lang)]], raw: c,
    })),
    empty: 'No casualty on the board.|Aucune victime au tableau.',
  },
  rowActions: {
    'Update casualty': {
      needs: ['m29:casualty_record'],
      note: 'The system keeps the new colour, the time and your name. It has no place for the reason yet.|Le système garde la nouvelle couleur, l’heure et votre nom. Il n’a pas encore de place pour le motif.',
      fields: [{ l: 'Category|Catégorie', ty: 'select', req: true, o: ['Red|Rouge', 'Yellow|Jaune', 'Green|Vert', 'Black|Noir'] }],
      async submit({ values, row, key }) { await casualtyCommand(rawOf<Casualty>(row), { action: 'TRIAGE', triageTag: TAG_OF[values[0]] }, key); return { kind: 'sent' }; },
    },
  },
  actions: { 'Open the casualty board|Ouvrir le tableau des victimes': { kind: 'open', href: () => '/(staff)/casualties' } },
};
const access: ScreenWire = {
  needs: ['clinical:emergency-patient-access'],
  noList: 'Emergency opening of a record has its own page.|L’ouverture d’un dossier en urgence a sa propre page.',
  actions: { 'Open a record in an emergency': { kind: 'open', href: () => '/(staff)/emergency-access' } },
};

// ---------------------------------------------------------------- colleagues

const staffList: NonNullable<ScreenWire['list']> = {
  load: async () => (await staffDirectory()).filter((r) => r.displayName).map((r): WireRow => ({ id: r.id, title: r.displayName!, sub: join(r.role && words(r.role), r.department), facts: [['Job|Poste', r.role && words(r.role)], ['Department|Service', r.department]], raw: r })),
  empty: 'No colleague is recorded yet.|Aucun collègue n’est encore enregistré.',
};
const PEOPLE: Needs = [...SELF, 'm24:staff_read'];
const directory: ScreenWire = {
  needs: PEOPLE,
  list: staffList,
  actions: { 'New staff member': missing(IN_HR) },
  rowActions: { 'Update contact details': missing(IN_HR), 'Record a certificate': missing(IN_HR), 'Print work certificate': missing(IN_HR), 'End employment': missing(IN_HR) },
};
const badges: ScreenWire = {
  noList: 'Check in and out by scanning the code at the gate.|Pointez en scannant le code à l’entrée.',
  actions: {
    'Check in or out|Pointer': { needs: ['m24:self_gate_scan'], kind: 'open', href: () => '/(staff)/gate-attendance' }, 'New code': { kind: 'open', href: () => '/(staff)/desk/w-gate-code' },
    'Check badge': { needs: ['m24:gate_record'], kind: 'open', href: () => '/(staff)/gate-attendance?mode=badge' },
    'Enter the staff ID by hand': missing(NOT_FROM_PHONE),
  },
};

// ---------------------------------------------------------------- the phone's waiting list

const WHAT: [RegExp, Bi][] = [
  [/vitals$/, 'Vital signs|Constantes'], [/intake-review$/, 'Intake review|Revue d’accueil'], [/red-flag-ack$/, 'Danger sign seen|Signe de danger vu'], [/recall$/, 'Patient called again|Patient rappelé'],
  [/start$/, 'Consultation started|Consultation commencée'], [/walk-in$/, 'Walk-in patient|Patient sans rendez-vous'], [/ticket$/, 'Ticket|Ticket'],
];
/** Read only when the page is used: that file starts its own resend timer as soon as it is loaded. */
const waitingList = () => import('../../../api/offline');
const OTHERS = 'others';
const sync: ScreenWire = {
  list: {
    load: async (ctx) => [...(await (await waitingList()).listQueued()).map((q): WireRow => ({
      id: q.cid, title: say(WHAT.find(([re]) => re.test(q.path))?.[1] ?? 'Entry|Saisie', ctx.lang), sub: showDateTime(new Date(q.born_at).toISOString(), ctx.lang),
      status: q.blocked_reason ? { label: 'Refused, needs you|Refusée, à revoir', tone: 'bad' } : { label: 'Waiting to be sent|En attente d’envoi', tone: 'warn' }, facts: [['Why it was refused|Motif du refus', q.blocked_reason && (/^expired/.test(q.blocked_reason) ? say('Older than three days: look at it, then send it.|Plus de trois jours : vérifiez-la, puis envoyez-la.', ctx.lang) : q.blocked_reason)]], raw: { cid: q.cid, refused: !!q.blocked_reason && !/^expired/.test(q.blocked_reason) },
    })), ...await (await waitingList()).countOthers().then((n): WireRow[] => (n ? [{
      id: OTHERS, title: say(`${n} from another person|${n} d’une autre personne`, ctx.lang), sub: say('Sent when that person signs in on this phone.|Envoi quand cette personne se connecte sur ce téléphone.', ctx.lang),
      status: { label: 'Kept for them|Gardé pour elle', tone: 'plain' }, raw: {},
    }] : []))],
    empty: 'Everything on this phone has reached the hospital.|Tout ce qui est sur ce téléphone est arrivé à l’hôpital.',
  },
  rowActions: {
    'Send now': {
      when: (r) => r.id !== OTHERS && !(r.raw as { refused?: boolean }).refused, // the hospital said no: sending it again changes nothing
      fields: [],
      note: 'Everything waiting on this phone is sent, not only this entry.|Tout ce qui attend sur ce téléphone est envoyé, pas seulement cette saisie.',
      async submit() {
        const { triggerFlush, countWaiting } = await waitingList();
        await triggerFlush(true);
        const { pending, blocked } = await countWaiting(), left = pending + blocked;
        return left ? { kind: 'queued', message: `${left} still waiting on this phone.|${left} encore en attente sur ce téléphone.` } : { kind: 'sent', message: 'Everything has been sent.|Tout a été envoyé.' };
      },
    },
  },
};

// ---------------------------------------------------------------- reports, certificates, documents

/** analytics-core ReportService. A run waits in its queue until somebody has it prepared (POST runs/process). */
const REPORTS: Needs = ['m28:report_read+service:analytics'];
type ReportRow = { run: ReportRun } | { def: ReportDef };
const RUN: Record<string, { label: Bi; tone: Tone }> = {
  QUEUED: { label: 'Being prepared|En préparation', tone: 'info' }, RUNNING: { label: 'Being prepared|En préparation', tone: 'info' }, SUCCEEDED: { label: 'Ready|Prêt', tone: 'ok' }, FAILED: { label: 'Failed|Échec', tone: 'bad' },
};
const runOf = (r: WireRow) => (r.raw as { run?: ReportRun }).run;
const defOf = (r: WireRow) => (r.raw as { def?: ReportDef }).def;
const cell = (v: unknown, fr: boolean): string => (v === null || v === undefined || v === '' ? '—' : typeof v === 'boolean' ? (v ? (fr ? 'Oui' : 'Yes') : fr ? 'Non' : 'No')
  : Array.isArray(v) ? v.map((x) => cell(x, fr)).join(', ') : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${words(k)}: ${cell(x, fr)}`).join(' · ') : String(v));
/** One line per figure. The service names the figure, not the line: a figure without numbers says so instead of leaving an empty paper. */
function reportLines(sections: RunSection[], fr: boolean): string[][] {
  const t = (b: Bi) => say(b, fr ? 'fr' : 'en');
  return sections.flatMap((s) => {
    const name = (fr ? s.titleFr : s.titleEn) ?? s.title ?? words((s.metricKey ?? '').replace(/[._-]+/g, '_'));
    if (!s.rows?.length) return [[name, t(s.state === 'NOT_AVAILABLE' ? 'This figure is not in use|Ce chiffre n’est pas en service' : 'Not counted for these dates|Pas calculé pour ces dates')]];
    return s.rows.map((x) => {
      if ('dimensionKey' in x) {
        const part = x.dimensionKey === 'ALL' ? '' : words(String(x.dimensionKey ?? ''));
        return [join(name, part), x.state === 'SUPPRESSED' ? t('Hidden: too few people|Masqué : trop peu de personnes') : x.state === 'NO_DATA' ? t('No data|Aucune donnée') : [cell(x.value ?? x.numerator, fr), x.currency, x.state === 'INCOMPLETE' && t('(incomplete)|(incomplet)')].filter(Boolean).join(' ')];
      }
      const [first, ...rest] = Object.entries(x);
      return [join(name, first && cell(first[1], fr)), rest.map(([k, v]) => (rest.length > 1 ? `${words(k)}: ${cell(v, fr)}` : cell(v, fr))).join(' · ')];
    });
  });
}
const mayRun = (d: ReportDef) => !d.requiredPermission || can(d.requiredPermission);
const REPORT_WHY: Bi = 'This document is printed on the hospital computer for now.|Ce document s’imprime sur l’ordinateur de l’hôpital pour l’instant.';
const reports: ScreenWire = {
  needs: REPORTS,
  list: {
    async load(ctx) {
      const [defs, runs] = await Promise.all([reportList(), ifAllowed(runList())]), fr = ctx.lang === 'fr';
      return [
        ...(runs?.items ?? []).map((r): WireRow => ({ id: `run:${r.id}`, title: (fr && r.nameFr) || r.nameEn || say('Report|Rapport', ctx.lang), sub: join(showDate(r.periodStart, ctx.lang), showDate(r.periodEnd, ctx.lang)), status: RUN[r.status] ?? { label: words(r.status), tone: 'plain' }, raw: { run: r } satisfies ReportRow })),
        ...defs.items.filter((d) => d.status === 'APPROVED' && mayRun(d)).map((d): WireRow => ({ id: d.id, title: (fr && d.nameFr) || d.nameEn, status: { label: 'Can be asked for|Peut être demandé', tone: 'plain' }, raw: { def: d } satisfies ReportRow })),
      ];
    },
    empty: 'No report is set up for your job.|Aucun rapport n’est prévu pour votre poste.',
  },
  actions: Object.fromEntries(['Print emergency register', 'Print operation register', 'Print sterilisation register', 'Print implant register'].map((k) => [k, missing(REPORT_WHY)])),
  rowActions: {
    'See the report|Voir le rapport': {
      needs: REPORTS, kind: 'doc', when: (r) => runOf(r)?.status === 'SUCCEEDED',
      async load(ctx, row) {
        const fr = ctx.lang === 'fr', r = await runGet(rawOf<{ run: ReportRun }>(row).run.id);
        return {
          facts: [['Report|Rapport', row!.title], ['Period|Période', join(showDate(r.periodStart, ctx.lang), showDate(r.periodEnd, ctx.lang))]], head: ['Figure|Chiffre', 'Value|Valeur'],
          lines: reportLines(r.result?.sections ?? [], fr),
        };
      },
    },
    'Make the report|Établir le rapport': {
      needs: ['m28:report_run+service:analytics'], when: (r) => !!defOf(r),
      fields: [{ l: 'From|Du', ty: 'date', req: true }, { l: 'To|Au', ty: 'date', req: true }],
      initial: () => ({ 0: typedDate(`${hospitalToday().slice(0, 7)}-01`), 1: typedDate(hospitalToday()) }),
      check: (v, _ctx, row) => {
        const from = isoDate(v[0])!, to = isoDate(v[1])!, max = row && defOf(row)?.maxPeriodDays;
        return from > to ? ['The last day is before the first day.|Le dernier jour est avant le premier.'] : max && daysAfter(from, max - 1) < to ? [`This report covers at most ${max} days.|Ce rapport couvre ${max} jours au plus.`] : [];
      },
      async submit({ values, row, key }) {
        await mx.command('analytics', 'POST', `analytics/reports/${seg(rawOf<{ def: ReportDef }>(row).def.id)}/runs`, { periodStart: isoDate(values[0]), periodEnd: isoDate(values[1]) }, key);
        // The request is recorded. When the second step gets no answer, the line stays "Being prepared" and can be prepared from there.
        const ready = await runsProcess(stepKey(key, 1)).then(() => true, () => false);
        return { kind: 'sent', message: ready ? 'The report is ready. Open it from this list.|Le rapport est prêt. Ouvrez-le depuis cette liste.' : 'Asked for, not ready yet. Choose "Prepare it now" on its line.|Demandé, pas encore prêt. Choisissez « Préparer maintenant » sur sa ligne.' };
      },
    },
    'Prepare it now|Préparer maintenant': {
      needs: ['m28:report_run+service:analytics'], when: (r) => runOf(r)?.status === 'QUEUED', fields: [],
      async submit({ key }) { await runsProcess(key); return { kind: 'sent', message: 'The report is ready. Open it from this list.|Le rapport est prêt. Ouvrez-le depuis cette liste.' }; },
    },
    'Send as PDF': missing('The hospital’s system does not send reports as files yet.|Le système de l’hôpital n’envoie pas encore les rapports en fichier.'),
  },
};
type Totals = Partial<Record<'patientsSeen' | 'consultationsSigned' | 'prescriptions' | 'labRequests' | 'imagingRequests' | 'admissions' | 'resultsReviewed', number>>;
const TOTALS: [keyof Totals, Bi][] = [
  ['patientsSeen', 'Patients seen|Patients vus'], ['consultationsSigned', 'Consultations signed|Consultations signées'], ['prescriptions', 'Prescriptions|Ordonnances'], ['labRequests', 'Laboratory requests|Demandes de laboratoire'],
  ['imagingRequests', 'Imaging requests|Demandes d’imagerie'], ['admissions', 'Admissions|Hospitalisations'], ['resultsReviewed', 'Results reviewed|Résultats relus'],
];
/** Doctors read their own work of the month; nobody else's figures are asked for. */
const myWorkReport: ScreenWire = {
  ...reports,
  needs: ['service:clinical'],
  // The lines are the person's own totals, not reports that can be asked for or opened.
  rowActions: undefined,
  list: {
    async load(ctx) {
      const to = hospitalToday(), from = `${to.slice(0, 7)}-01`;
      const { totals } = await mx.get<{ totals: Totals }>('clinical', 'clinical/nursing/my-work-totals', { from: hospitalInstant(typedDate(from), '00:00')!, to: new Date().toISOString(), zone: wireZone() });
      return TOTALS.filter(([k]) => typeof totals[k] === 'number').map(([k, label]): WireRow => ({ id: k, title: `${say(label, ctx.lang)}: ${totals[k]}`, sub: `${showDate(from, ctx.lang)} – ${showDate(to, ctx.lang)}` }));
    },
    empty: 'No work recorded this month.|Aucune activité enregistrée ce mois.',
  },
};

type Credential = NonNullable<HrProfile['credentials']>[number];
const CRED: Record<string, Bi> = { LICENCE: 'Licence to practise|Autorisation d’exercer', REGISTRATION: 'Registration with the order|Inscription à l’ordre', CERTIFICATE: 'Certificate|Certificat', QUALIFICATION: 'Diploma|Diplôme', SPECIALITY: 'Speciality|Spécialité' };
const CRED_STATUS: Record<string, { label: Bi; tone: Tone }> = { PENDING: { label: 'Waiting for a check|En attente de contrôle', tone: 'warn' }, VERIFIED: { label: 'Checked|Contrôlé', tone: 'ok' }, APPROVED: { label: 'Checked|Contrôlé', tone: 'ok' }, REJECTED: { label: 'Refused|Refusé', tone: 'bad' }, WITHDRAWN: { label: 'Withdrawn|Retiré', tone: 'plain' } };
const credOf = (r: WireRow) => r.raw as Credential;
const cert: ScreenWire = {
  needs: SELF,
  list: {
    async load(ctx) {
      const p = await myProfile(), l = ctx.lang;
      if (!p.linked) refuse(NOT_LINKED, l);
      return (p.credentials ?? []).map((c): WireRow => ({
        id: c.id, title: c.title || say(CRED[c.kind] ?? words(c.kind), l), sub: join(say(CRED[c.kind] ?? words(c.kind), l), c.expiresOn && `${say('expires|expire le', l)} ${showDate(c.expiresOn, l)}`),
        status: c.expiresOn && c.expiresOn.slice(0, 10) < hospitalToday() && c.status !== 'WITHDRAWN' ? { label: 'Expired|Expiré', tone: 'bad' } : CRED_STATUS[c.status] ?? { label: words(c.status), tone: 'plain' },
        facts: [['Number|Numéro', c.number], ['Issued by|Délivré par', c.issuer], ['Expires|Expiration', showDate(c.expiresOn, l)], ['Answer|Réponse', c.decisionNote]], raw: c,
      }));
    },
    empty: 'No certificate recorded for you yet.|Aucun certificat enregistré pour vous.',
  },
  actions: {
    'Add a certificate': {
      note: 'Human resources checks it. The file cannot be sent from the phone yet: show them the paper.|Les ressources humaines le contrôlent. Le fichier ne peut pas encore être envoyé du téléphone : présentez le papier.',
      fields: [
        { l: 'Name|Intitulé', ty: 'text', req: true }, { l: 'Expires|Expiration', ty: 'date', hint: 'Leave empty if it never expires.|Laissez vide s’il n’expire jamais.' }, { l: 'Kind|Nature', ty: 'select', req: true, o: Object.values(CRED) },
        { l: 'Issued by|Délivré par', ty: 'text', req: true, when: (v) => v[2] !== 'Speciality' }, { l: 'Number|Numéro', ty: 'text', req: true, when: (v) => /^(Licence|Registration)/.test(v[2] ?? '') },
      ],
      check: (v) => tooLong(v[0], 160, 'Name|Intitulé'),
      async submit({ values: v, key }) {
        const kind = Object.keys(CRED).find((k) => CRED[k].split('|')[0] === v[2])!, expiresOn = isoDate(v[1] ?? '');
        await mx.command('hr', 'POST', 'hr/me/credentials', { kind, title: oneLine(v[0]), ...(v[4] ? { number: oneLine(v[4]) } : {}), ...(v[3] ? { issuer: oneLine(v[3]) } : {}), ...(expiresOn ? { expiresOn } : {}) }, key);
        return { kind: 'sent', message: 'Sent to human resources.|Envoyé aux ressources humaines.' };
      },
    },
  },
  rowActions: {
    'Withdraw it|Le retirer': {
      when: (r) => credOf(r).status !== 'WITHDRAWN',
      fields: [],
      async submit({ row, key }) { const c = rawOf<Credential>(row); await mx.command('hr', 'POST', `hr/me/credentials/${seg(c.id)}/withdraw`, { expectedVersion: c.version }, key); return { kind: 'sent' }; },
    },
  },
};
const perf: ScreenWire = {
  noList: 'No figures are shown here. Ask your manager for a talk about your work.|Aucun chiffre n’est affiché ici. Demandez un entretien à votre responsable.',
  actions: { 'Ask for a review meeting': missing('The hospital’s system cannot take this from a phone yet. Ask your manager directly.|Le système de l’hôpital ne peut pas encore recevoir ceci d’un téléphone. Demandez directement à votre responsable.') },
};
const PRINT_WHY: Bi = 'No page of the app prints this paper yet. Print it on the hospital computer.|Aucune page de l’application n’imprime encore ce papier. Imprimez-le sur l’ordinateur de l’hôpital.';
/** Documents made on another shared page: the button opens that page. */
const PRINTED_ON: Record<string, string> = { 'Patient card': 'w-patients', 'Registration form': 'w-patients', 'Consent form': 'px-consent', 'Incident report': 'w-incidents', 'Handover sheet': 'w-handover' };
const printButtons = [...new Set(Object.entries(SPEC.screens).filter(([k]) => k.endsWith(':w-print-documents')).flatMap(([, s]) => s.buttons).filter((b) => !/^Preview and print this/.test(b.label)).map((b) => b.label.split('|')[0]))];
const prints: ScreenWire = {
  noList: 'Choose a paper: the page that prints it opens. A paper that is not here is printed on the hospital computer.|Choisissez un papier : la page qui l’imprime s’ouvre. Un papier absent d’ici s’imprime sur l’ordinateur de l’hôpital.',
  actions: Object.fromEntries(printButtons.map((k) => { const at = PRINTED_ON[k.split(' · ')[0]]; return [k, at ? page(at) : missing(k.startsWith('Probe cleaning log') ? 'The hospital’s system keeps no cleaning log for probes. Use the paper register.|Le système de l’hôpital ne tient pas de registre de désinfection des sondes. Utilisez le registre papier.' : PRINT_WHY)]; })),
};
const supplier: ScreenWire = {
  noList: 'Open a supplier from the supplier list to see it here.|Ouvrez un fournisseur depuis la liste des fournisseurs pour le voir ici.',
  actions: { 'Start a purchase order': missing('Purchase orders are made from the purchasing pages.|Les commandes se font depuis les pages d’achat.'), 'Suspend supplier': missing('A supplier is suspended on the hospital computer.|Un fournisseur se suspend sur l’ordinateur de l’hôpital.') },
};
const language: ScreenWire = {
  noList: 'Language and text size are chosen in your profile.|La langue et la taille du texte se choisissent dans votre profil.',
  actions: { 'Open my profile|Ouvrir mon profil': { kind: 'open', href: () => '/(staff)/profile' } },
  rowActions: { 'Change preferences': { kind: 'open', href: () => '/(staff)/profile' } },
};

const DOCTORS = ['doctor', 'pediatrician', 'obstetrician'];
export const OFFICE_SCREENS: ScreenMap = {
  'w-messages': messages, 'w-stock-requests': stock, 'w-help': help, 'w-user-manual': manual, 'w-about': about,
  'w-emergency-status': emergency, 'w-casualty-board': casualties, 'w-emergency-access': access,
  'w-staff-directory': directory, 'w-staff360': { needs: PEOPLE, list: staffList }, 'w-gate-attendance': badges, 'w-offline-sync': sync,
  'w-reports': reports, ...Object.fromEntries(DOCTORS.map((d) => [`${d}:w-reports`, myWorkReport])),
  cert, perf, 'w-print-documents': prints, 'w-supplier360': supplier, 'w-language-and-accessibility': language,
};
