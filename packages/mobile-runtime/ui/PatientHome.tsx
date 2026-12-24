import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { MobileController } from '../src/controller.ts';
import type { Locale } from '../src/i18n.ts';
import { classify, outcomeUnknown, pcall } from '../src/portal.ts';
import { codeLabel, codeWords } from '../src/labels.ts';
import type { Failure, Phase, Portal } from '../src/portal.ts';
import { Btn, Card, Chips, Note, P, Row, colors } from './kit';

/* M18 patient app (audit W9-07). Same patient routes as the web portal (/api/v1/portal/me/...), the subject (self or a
 * granted dependant) on every request, and the server re-checks account, grant, scope, consent and release each time.
 * This app shows released records, appointments with a booking request, and messages with replies. Bills, preferences
 * and correction requests are on the web portal; the More tab says so. */
export type PatientTab = 'home' | 'appointments' | 'messages' | 'records' | 'more';

type ProxySubject = { patientId: string; displayName?: string; relationship?: string };
type Home = { sections: Record<string, { allowed: boolean; count?: number; reason?: string }>; proxySubjects?: ProxySubject[] };
type Appointment = { id: string; status: string; serviceCode: string; windowStart: string; windowEnd: string; startsAt?: string | null; declineReason?: string | null };
type Thread = { id: string; teamCode: string; subjectLine: string; status: string; lastMessageAt: string; unread: number };
type ThreadDetail = { id: string; teamCode: string; subjectLine: string; status: string; messages: { id: string; senderKind: string; body: string; createdAt: string }[] };
type RecordItem = { releaseId: string; resourceRef: string; releasedAt: string; title?: string; category?: string; summary?: string };

const COPY = {
 en: {
  homeTitle: 'Your portal', actingFor: 'Viewing records for', myself: 'Myself', other: 'Another person',
  proxyTitle: 'People you may act for', noProxy: 'You have not been given access to anyone else’s record.',
  scopeTitle: 'What this app does',
  scope: 'In this app you can see the documents the hospital shared with you, see your appointments and ask for one, and read and answer messages from your care team. Bills, preferences and correction requests are in the patient portal on the web.',
  sections: { MANAGE_APPOINTMENTS: 'Appointments', SEND_MESSAGES: 'Unread messages', VIEW_RECORD: 'Shared documents', MANAGE_PREFERENCES: 'Open correction requests' } as Record<string, string>,
  notAvailable: 'Not available',
  appointmentsTitle: 'Appointments', noAppointments: 'You have no appointments.', requested: 'Asked for', starts: 'Starts',
  bookTitle: 'Ask for an appointment', bookNote: 'The hospital confirms the date and time. You see it here once confirmed.',
  service: 'Service', noServices: 'The hospital has not set up services for booking yet.', window: 'When',
  within7: 'Within 7 days', within14: 'Within 14 days', within30: 'Within 30 days', book: 'Send the request', needService: 'Choose a service first.',
  messagesTitle: 'Messages', noThreads: 'You have no conversations yet.', unread: 'unread', open: 'Open', back: 'Close the conversation',
  you: 'You', team: 'Care team', reply: 'Your reply', send: 'Send', needBody: 'Write your message first.', closed: 'This conversation is closed.',
  markRead: 'Mark as read', replyTeam: 'Your reply goes to: ', teamMismatch: 'This conversation and its care team do not match, so nothing was sent. Open the conversation again.',
  emergency: 'Messages are not watched for emergencies. In an emergency, call the emergency services.',
  recordsTitle: 'Shared documents', noRecords: 'The hospital has not shared any document with you yet.', document: 'Document', sharedOn: 'Shared on',
  moreTitle: 'Account', account: 'Portal account', webOnly: 'Bills and payments, your preferences and correction requests are in the patient portal on the web.',
  privacyNote: 'Your record is hidden as soon as you switch apps or lock your screen.',
  refresh: 'Refresh', loading: 'Loading', ok: 'Sent.', failure: 'The request was not accepted. Contact the hospital if this happens again.',
  maybeSent: 'This may have been sent. Check the list before sending again.',
  phase: { signin: 'Sign in again to continue.', identity: 'Your identity could not be confirmed. Contact the hospital.', not_authorized: 'The portal is not open at this hospital yet.',
   forbidden: 'You are not allowed to see this.', external: 'This hospital service is not connected yet.', unavailable: 'The portal could not be reached. Try again later.',
   offline: 'You are offline.', error: 'Something went wrong. Try again.' } as Record<Phase, string>,
  unconfigured: 'The portal address is not set up in this app.'
 },
 fr: {
  homeTitle: 'Votre portail', actingFor: 'Dossier consulté', myself: 'Moi-même', other: 'Une autre personne',
  proxyTitle: 'Personnes pour lesquelles vous pouvez agir', noProxy: 'Vous n’avez reçu l’accès au dossier de personne d’autre.',
  scopeTitle: 'Ce que fait cette application',
  scope: 'Dans cette application, vous pouvez consulter les documents que l’hôpital vous a communiqués, voir vos rendez-vous et en demander un, et lire les messages de votre équipe soignante et y répondre. Les factures, les préférences et les demandes de correction se trouvent sur le portail patient web.',
  sections: { MANAGE_APPOINTMENTS: 'Rendez-vous', SEND_MESSAGES: 'Messages non lus', VIEW_RECORD: 'Documents communiqués', MANAGE_PREFERENCES: 'Demandes de correction ouvertes' } as Record<string, string>,
  notAvailable: 'Non disponible',
  appointmentsTitle: 'Rendez-vous', noAppointments: 'Vous n’avez aucun rendez-vous.', requested: 'Demandé pour', starts: 'Début',
  bookTitle: 'Demander un rendez-vous', bookNote: 'L’hôpital confirme la date et l’heure. Vous la voyez ici une fois confirmée.',
  service: 'Service', noServices: 'L’hôpital n’a pas encore configuré de services à réserver.', window: 'Quand',
  within7: 'Dans les 7 jours', within14: 'Dans les 14 jours', within30: 'Dans les 30 jours', book: 'Envoyer la demande', needService: 'Choisissez d’abord un service.',
  messagesTitle: 'Messages', noThreads: 'Vous n’avez encore aucune conversation.', unread: 'non lu(s)', open: 'Ouvrir', back: 'Fermer la conversation',
  you: 'Vous', team: 'Équipe soignante', reply: 'Votre réponse', send: 'Envoyer', needBody: 'Rédigez d’abord votre message.', closed: 'Cette conversation est fermée.',
  markRead: 'Marquer comme lu', replyTeam: 'Votre réponse est adressée à : ', teamMismatch: 'Cette conversation et son équipe soignante ne correspondent pas : rien n’a été envoyé. Ouvrez de nouveau la conversation.',
  emergency: 'Les messages ne sont pas surveillés pour les urgences. En cas d’urgence, appelez les services d’urgence.',
  recordsTitle: 'Documents communiqués', noRecords: 'L’hôpital ne vous a encore communiqué aucun document.', document: 'Document', sharedOn: 'Communiqué le',
  moreTitle: 'Compte', account: 'Compte portail', webOnly: 'Les factures et paiements, vos préférences et les demandes de correction se trouvent sur le portail patient web.',
  privacyNote: 'Votre dossier est masqué dès que vous changez d’application ou verrouillez l’écran.',
  refresh: 'Actualiser', loading: 'Chargement', ok: 'Envoyé.', failure: 'La demande n’a pas été acceptée. Contactez l’hôpital si cela se reproduit.',
  maybeSent: 'Cet envoi a peut-être abouti. Vérifiez la liste avant de renvoyer.',
  phase: { signin: 'Reconnectez-vous pour continuer.', identity: 'Votre identité n’a pas pu être confirmée. Contactez l’hôpital.', not_authorized: 'Le portail n’est pas encore ouvert dans cet hôpital.',
   forbidden: 'Vous n’êtes pas autorisé à voir ceci.', external: 'Ce service de l’hôpital n’est pas encore connecté.', unavailable: 'Le portail est injoignable. Réessayez plus tard.',
   offline: 'Vous êtes hors connexion.', error: 'Un problème est survenu. Réessayez.' } as Record<Phase, string>,
  unconfigured: 'L’adresse du portail n’est pas configurée dans cette application.'
 }
} as const;
type Words = (typeof COPY)[Locale];
/** The app's own wording, exported for the behaviour tests. */
export const PATIENT_COPY = COPY;

/* Codes (services, teams, decline reasons, categories, relationships) are shown through the EN/FR label tables in
 * src/labels.ts (audit PM-09): an unknown name reads as words, an unknown reason as a plain sentence, never the code. */
const STATUS: Record<string, [string, string]> = {
 REQUESTED: ['Requested', 'Demandé'], CONFIRMED: ['Confirmed', 'Confirmé'], DECLINED: ['Declined', 'Refusé'], CANCELLED: ['Cancelled', 'Annulé'],
 CHECKED_IN: ['Checked in', 'Enregistré'], OPEN: ['Open', 'Ouvert'], CLOSED: ['Closed', 'Fermé']
};
const status = (v: string, l: Locale) => STATUS[v]?.[l === 'fr' ? 1 : 0] ?? codeWords(v);
/** Facility time zone from the portal; UTC (and said so) until the hospital sets one. Never the phone's zone. */
function when(v: unknown, l: Locale, zone: string | null): string {
 if (typeof v !== 'string' || !v) return '—';
 const d = new Date(v);
 if (Number.isNaN(d.getTime())) return '—';
 try { return new Intl.DateTimeFormat(l === 'fr' ? 'fr-FR' : 'en-GB', { timeZone: zone ?? 'UTC', dateStyle: 'medium', timeStyle: 'short' }).format(d) + ' ' + (zone ?? 'UTC'); }
 catch { return d.toISOString(); }
}

type Load<D> = { phase: 'loading' | 'ready' | Phase; data: D | null; reload: () => Promise<void> };
/** One read; the answer belongs to the route and subject that asked for it, so a late reply after a switch is dropped. */
function useLoad<D>(p: Portal | null, route: string | null, subject: string): Load<D> {
 const [state, setState] = useState<{ key: string; phase: Load<D>['phase']; data: D | null }>({ key: '', phase: 'loading', data: null });
 const key = (route ?? '') + '|' + subject, current = useRef(key), ticket = useRef(0);
 current.current = key;
 const reload = useCallback(async () => {
  // A reload from an older screen (route or subject) never touches the one now on screen.
  if (!p || !route || current.current !== key) return;
  const mine = ++ticket.current;
  setState(s => ({ key, phase: 'loading', data: s.key === key ? s.data : null }));
  const r = await pcall<D>(p, 'GET', route, { query: { subject: subject || undefined } });
  if (current.current !== key || mine !== ticket.current) return;
  setState(r.ok ? { key, phase: 'ready', data: r.data } : { key, phase: classify(r as Failure), data: null });
 }, [p, route, subject, key]);
 useEffect(() => { void reload(); }, [reload]);
 return state.key === key ? { phase: state.phase, data: state.data, reload } : { phase: 'loading', data: null, reload };
}
function Gate<D>({ l, t }: { l: Load<D>; t: Words }) {
 if (l.phase === 'ready') return null;
 if (l.phase === 'loading') return <P muted>{t.loading}</P>;
 return <><Note alert>{t.phase[l.phase]}</Note><Btn secondary label={t.refresh} onPress={() => { void l.reload(); }} /></>;
}
/** One Idempotency-Key per intent: kept for a retry of the same inputs, replaced after success or a change. */
function useIntent() {
 const last = useRef<{ sig: string; key: string } | null>(null);
 return { key: (sig: string, uuid: () => string) => { if (!last.current || last.current.sig !== sig) last.current = { sig, key: uuid() }; return last.current.key; }, done: () => { last.current = null; } };
}
/** What a refused or unanswered POST tells the person. An unknown outcome is never "offline" or "not sent": it may have
 * reached the hospital, so the list is refreshed and the person checks it first (audit PM-05). */
function sendResult(f: Failure, t: Words): { text: string; unknown: boolean } {
 if (outcomeUnknown(f)) return { text: t.maybeSent, unknown: true };
 const ph = classify(f);
 return { text: ph === 'error' ? t.failure : t.phase[ph], unknown: false };
}

export function PatientHome({ controller, locale, activeTab = 'home', moreSlot }: {
 controller: Pick<MobileController, 'portal'>; locale: Locale; activeTab?: PatientTab; moreSlot?: React.ReactNode;
}) {
 const t = COPY[locale];
 // The portal client of the signed-in session: its own token, exchanged for the portal audience at sign-in (controller.ts).
 // It reads the token live on every call, so one client per controller is enough.
 const portal = useMemo<Portal | null>(() => controller.portal(), [controller]);
 const [subject, setSubject] = useState('');
 const home = useLoad<Home>(portal, 'home', '');
 const zoneRead = useLoad<{ configured?: boolean; timeZone?: string }>(portal, 'time-zone', '');
 const zone = zoneRead.data?.configured === true && typeof zoneRead.data.timeZone === 'string' ? zoneRead.data.timeZone : null;
 const dependants = Array.isArray(home.data?.proxySubjects) ? home.data!.proxySubjects! : [];
 const nameOf = (d: ProxySubject) => d.displayName || (d.relationship ? codeLabel('relationship', d.relationship, locale) : t.other);
 const acting = dependants.find(d => d.patientId === subject);
 const scopeLabel = subject ? (acting ? nameOf(acting) : t.other) : t.myself;
 if (!portal) return <Card title={t.homeTitle}><Note alert>{t.unconfigured}</Note></Card>;
 const shared = { p: portal, t, locale, subject, zone, scopeLabel };

 if (activeTab === 'appointments') return <Appointments {...shared} />;
 if (activeTab === 'messages') return <Messages {...shared} />;
 if (activeTab === 'records') return <Records {...shared} />;
 if (activeTab === 'more') {
  return <>
   <Card title={t.moreTitle}>
    <Row label={t.actingFor} value={scopeLabel} />
    <Note>{t.webOnly}</Note>
    <Note>{t.privacyNote}</Note>
   </Card>
   {moreSlot}
  </>;
 }
 const sections = home.data ? Object.entries(home.data.sections) : [];
 return <>
  <Card title={t.homeTitle}>
   <Row label={t.actingFor} value={scopeLabel} />
   <Gate l={home} t={t} />
   {sections.map(([k, v]) => <Row key={k} label={t.sections[k] ?? codeWords(k)} value={v.allowed ? String(v.count ?? 0) : t.notAvailable} />)}
  </Card>
  <Card title={t.scopeTitle}><P>{t.scope}</P></Card>
  <Card title={t.proxyTitle}>
   {!dependants.length ? <P muted>{t.noProxy}</P> : <View style={s.list}>
    {[{ patientId: '', label: t.myself }, ...dependants.map(d => ({ patientId: d.patientId, label: nameOf(d) }))].map(o => {
     const selected = subject === o.patientId;
     return <Pressable key={o.patientId || 'self'} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => setSubject(o.patientId)} style={[s.choice, selected && s.choiceActive]}>
      <Text style={[s.choiceText, selected && s.choiceTextActive]}>{o.label}</Text>
     </Pressable>;
    })}
   </View>}
  </Card>
 </>;
}

type Shared = { p: Portal; t: Words; locale: Locale; subject: string; zone: string | null; scopeLabel: string };

/** The patient's appointments and the booking form. After an unknown answer the key stays, so a second press is not a second booking. */
function Appointments({ p, t, locale, subject, zone, scopeLabel }: Shared) {
 const list = useLoad<Appointment[]>(p, 'appointments', subject);
 const services = useLoad<string[]>(p, 'appointments/services', subject);
 const [service, setService] = useState('');
 const [days, setDays] = useState<'7' | '14' | '30'>('7');
 const [note, setNote] = useState<{ text: string; alert: boolean } | null>(null);
 const [busy, setBusy] = useState(false);
 const intent = useIntent();
 const book = async () => {
  if (!service) { setNote({ text: t.needService, alert: true }); return; }
  // The window is counted from now, so it does not depend on the phone's time zone.
  const start = new Date(Date.now() + 60 * 60 * 1000), end = new Date(start.getTime() + Number(days) * 24 * 3600 * 1000);
  const sig = [subject, service, days].join('|');
  setBusy(true); setNote(null);
  const r = await pcall<unknown>(p, 'POST', 'appointments', { key: intent.key(sig, p.uuid), body: {
   subject: subject || null, serviceCode: service, locationRef: null, windowStart: start.toISOString(), windowEnd: end.toISOString(), contactChannel: null } });
  setBusy(false);
  if (r.ok) { intent.done(); setService(''); setNote({ text: t.ok, alert: false }); void list.reload(); return; }
  // Unknown outcome: the key stays for these inputs (a retry is a replay, not a second booking) and the list is re-read.
  const out = sendResult(r as Failure, t);
  setNote({ text: out.text, alert: true });
  if (out.unknown) void list.reload();
 };
 const svc = Array.isArray(services.data) ? services.data : [];
 return <>
  <Card title={t.appointmentsTitle}>
   <Row label={t.actingFor} value={scopeLabel} />
   <Gate l={list} t={t} />
   {list.phase === 'ready' && (!list.data?.length ? <Note>{t.noAppointments}</Note> : list.data.map(a => <View key={a.id} style={s.item}>
    <Text style={s.itemTitle}>{codeLabel('service', a.serviceCode, locale)} · {status(a.status, locale)}</Text>
    <Text style={s.itemMeta}>{a.startsAt ? t.starts + ': ' + when(a.startsAt, locale, zone) : t.requested + ': ' + when(a.windowStart, locale, zone) + ' – ' + when(a.windowEnd, locale, zone)}</Text>
    {a.declineReason ? <Text style={s.itemMeta}>{codeLabel('decline', a.declineReason, locale)}</Text> : null}
   </View>))}
   <Btn secondary label={t.refresh} onPress={() => { void list.reload(); }} />
  </Card>
  <Card title={t.bookTitle} subtitle={t.bookNote}>
   <Gate l={services} t={t} />
   {services.phase === 'ready' && (svc.length === 0 ? <Note>{t.noServices}</Note> : <>
    <Text style={s.label}>{t.service}</Text>
    <Chips items={svc.map(c => ({ id: c, label: codeLabel('service', c, locale) }))} active={service} onSelect={v => { setService(v); setNote(null); }} />
    <Text style={s.label}>{t.window}</Text>
    <Chips items={[{ id: '7' as const, label: t.within7 }, { id: '14' as const, label: t.within14 }, { id: '30' as const, label: t.within30 }]} active={days} onSelect={setDays} />
    <Btn label={t.book} disabled={busy || !service} onPress={() => { void book(); }} />
   </>)}
   {note ? <Note alert={note.alert}>{note.text}</Note> : null}
  </Card>
 </>;
}

/** Conversations (M18-S05). Everything sent is addressed from the conversation on screen, never from the selection alone:
 * a reply names that conversation's care team, a late answer for another conversation is dropped, each conversation keeps
 * its own draft, and only one send runs at a time. */
function Messages({ p, t, locale, subject, zone, scopeLabel }: Shared) {
 const list = useLoad<Thread[]>(p, 'threads', subject);
 const [openId, setOpenId] = useState<string | null>(null);
 const detail = useLoad<ThreadDetail>(p, openId ? 'threads/' + openId : null, subject);
 const [drafts, setDrafts] = useState<Record<string, string>>({});
 const [note, setNote] = useState<{ id: string; text: string; alert: boolean } | null>(null);
 const [busy, setBusy] = useState(false);
 const intent = useIntent();
 // A conversation whose answer names another one is never shown or answerable.
 const d = detail.phase === 'ready' && detail.data && detail.data.id === openId ? detail.data : null;
 const text = d ? drafts[d.id] ?? '' : '';
 const run = async (id: string, action: 'read' | 'messages', body: object, sent?: string) => {
  if (busy) return;
  setBusy(true); setNote(null);
  const r = await pcall<unknown>(p, 'POST', 'threads/' + id + '/' + action, { query: { subject: subject || undefined }, body,
   key: action === 'messages' ? intent.key(id + '|' + sent, p.uuid) : undefined });
  setBusy(false);
  if (r.ok) {
   if (action === 'messages') intent.done();
   // Only the text that was sent is cleared: a draft changed while sending stays.
   if (sent !== undefined) setDrafts(x => x[id] === sent ? { ...x, [id]: '' } : x);
   setNote({ id, text: t.ok, alert: false });
   void list.reload(); if (openId === id) void detail.reload();
   return;
  }
  const f = r as Failure, out = sendResult(f, t);
  setNote({ id, text: f.code === 'thread_team_mismatch' ? t.teamMismatch : out.text, alert: true });
  if (out.unknown) { void list.reload(); if (openId === id) void detail.reload(); }
 };
 const send = () => {
  if (!d) return;
  if (!text.trim()) { setNote({ id: d.id, text: t.needBody, alert: true }); return; }
  void run(d.id, 'messages', { teamCode: d.teamCode, body: text, attachmentRefs: [] }, text);
 };
 return <>
  <Card title={t.messagesTitle}>
   <Row label={t.actingFor} value={scopeLabel} />
   <Note>{t.emergency}</Note>
   <Gate l={list} t={t} />
   {list.phase === 'ready' && (!list.data?.length ? <Note>{t.noThreads}</Note> : list.data.map(th => <View key={th.id} style={s.item}>
    <Text style={s.itemTitle}>{th.subjectLine}</Text>
    <Text style={s.itemMeta}>{codeLabel('team', th.teamCode, locale)} · {when(th.lastMessageAt, locale, zone)} · {status(th.status, locale)}{th.unread > 0 ? ' · ' + th.unread + ' ' + t.unread : ''}</Text>
    <Btn secondary label={t.open} onPress={() => setOpenId(th.id)} />
   </View>))}
   <Btn secondary label={t.refresh} onPress={() => { void list.reload(); }} />
  </Card>
  {openId ? <Card title={d ? d.subjectLine : t.messagesTitle}>
   {detail.phase === 'ready' && !d ? <Note alert>{t.phase.unavailable}</Note> : <Gate l={detail} t={t} />}
   {d && <>
    <P muted>{t.replyTeam + codeLabel('team', d.teamCode, locale)}</P>
    {d.messages.map(m => <View key={m.id} style={[s.item, m.senderKind === 'STAFF' && s.fromTeam]}>
     <Text style={s.itemMeta}>{m.senderKind === 'STAFF' ? t.team : t.you} · {when(m.createdAt, locale, zone)}</Text>
     <Text style={s.body}>{m.body}</Text>
    </View>)}
    <Btn secondary label={t.markRead} disabled={busy} onPress={() => { void run(d.id, 'read', {}); }} />
    {d.status !== 'OPEN' ? <Note>{t.closed}</Note> : <>
     <Text style={s.label}>{t.reply}</Text>
     <TextInput accessibilityLabel={t.reply} style={s.input} multiline maxLength={4000} value={text} onChangeText={v => setDrafts(x => ({ ...x, [d.id]: v }))} />
     <Btn label={t.send} disabled={busy || !text.trim()} onPress={send} />
    </>}
   </>}
   {note && d && note.id === d.id ? <Note alert={note.alert}>{note.text}</Note> : null}
   <Btn secondary label={t.back} onPress={() => setOpenId(null)} />
  </Card> : null}
 </>;
}

function Records({ p, t, locale, subject, zone, scopeLabel }: Shared) {
 const r = useLoad<{ items: RecordItem[] }>(p, 'record', subject);
 const items = r.data?.items ?? [];
 return <Card title={t.recordsTitle}>
  <Row label={t.actingFor} value={scopeLabel} />
  <Gate l={r} t={t} />
  {r.phase === 'ready' && (!items.length ? <Note>{t.noRecords}</Note> : items.map(i => <View key={i.releaseId} style={s.item}>
   <Text style={s.itemTitle}>{i.title || (i.category ? codeLabel('category', i.category, locale) : t.document)}</Text>
   <Text style={s.itemMeta}>{t.sharedOn} {when(i.releasedAt, locale, zone)}</Text>
   {i.summary ? <P>{i.summary}</P> : null}
  </View>))}
  <Btn secondary label={t.refresh} onPress={() => { void r.reload(); }} />
 </Card>;
}

const s = StyleSheet.create({
 label: { fontSize: 14, fontWeight: '600', color: colors.muted, marginTop: 12, marginBottom: 4 },
 item: { borderWidth: 1, borderColor: colors.border, borderRadius: 8, padding: 12, marginTop: 10, backgroundColor: colors.canvas },
 fromTeam: { borderColor: colors.navy },
 itemTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
 itemMeta: { fontSize: 14, color: colors.muted, marginTop: 2 },
 body: { fontSize: 16, lineHeight: 24, color: colors.text, marginTop: 4 },
 input: { minHeight: 96, borderWidth: 1, borderColor: colors.control, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.surface, color: colors.text, fontSize: 16, textAlignVertical: 'top' },
 list: { gap: 8, marginTop: 8 },
 choice: { minHeight: 48, borderRadius: 8, borderWidth: 1, borderColor: colors.control, backgroundColor: colors.surface, paddingHorizontal: 14, justifyContent: 'center' },
 choiceActive: { backgroundColor: colors.navy, borderColor: colors.navy },
 choiceText: { fontSize: 16, fontWeight: '600', color: colors.text },
 choiceTextActive: { color: colors.surface }
});
