import React, { useState } from 'react';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import type { Locale } from '../../../packages/mobile-runtime/src/i18n';
import { codeLabel } from '../../../packages/mobile-runtime/src/labels';
import { COPY } from './copy';
import type { Copy, NotAvailableTopic } from './copy';
import { NOT_CONNECTED, classify, outcomeUnknown, useLoad, useSend } from './data';
import type { Failure, Load, Portal } from './data';
import { cancelReasonCode, refusedPayment } from './requests';
import { AppText, Badge, Button, Card, Icon, LinkRow, NavyHeader, Notice, Tile, palette, useDisplay } from './ui';
import type { TextSize } from './ui';
import { minTarget, monoFont, radius, space } from './theme';

/* Patient screens moved from apps/workforce-mobile/parked/patient-screens (2026-12-10). Same layouts and colours; data from
 * portal-core (/api/v1/portal/me/...) through the patient app's portal client. Where portal-core has no source, the screen
 * says "not available yet" in plain words; nothing is invented. */

export type PortedScreen = { id: 'ticket' } | { id: 'appointments' } | { id: 'appointment'; appointmentId: string } | { id: 'pay' } | { id: 'profile' }
 | { id: 'display' } | { id: 'unavailable'; topic: NotAvailableTopic; title: keyof Copy };
export type Go = (s: PortedScreen | null) => void;
type Nav = { portal: Portal | null; locale: Locale; go: Go };

type Call = { stage: string | null; queueNumber: number | null; door: string | null; outcome: 'CALLED' | 'RECALLED'; calledAt: string };
type Queue = { queueNumber: number | null; call: Call | null };
type Appointment = { id: string; status: string; serviceCode: string; windowStart?: string; windowEnd?: string; startsAt?: string | null; checkinOpensAt?: string | null;
 checkinClosesAt?: string | null; declineReason?: string | null; version: number; checkinEligible?: boolean };
type Invoice = { ref: string; description?: string; amount?: string; patientShare?: string; currency?: string; status?: string; issuedAt?: string; receiptRef?: string };
type Prefs = { subject: string; preferences: { languageCode: string; channels: string[]; privacyFlags: string[]; version: number } | null };

const STATUS: Record<string, [string, string, 'primary' | 'success' | 'warning' | 'danger' | 'neutral']> = {
 REQUESTED: ['Requested', 'Demandé', 'primary'], CONFIRMED: ['Confirmed', 'Confirmé', 'success'], DECLINED: ['Declined', 'Refusé', 'danger'],
 CANCELLED: ['Cancelled', 'Annulé', 'neutral'], CHECKED_IN: ['Checked in', 'Enregistré', 'success'], PAID: ['Paid', 'Payée', 'success']
};
const statusOf = (v: string, l: Locale) => STATUS[v] ?? [v, v, 'neutral'];
function when(v: unknown, l: Locale): string {
 if (typeof v !== 'string' || !v) return '—';
 const d = new Date(v);
 if (Number.isNaN(d.getTime())) return '—';
 try { return new Intl.DateTimeFormat(l === 'fr' ? 'fr-FR' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(d); } catch { return d.toISOString(); }
}
function failureText(f: Failure, t: Copy) { if (outcomeUnknown(f)) return t.maybeSent; const p = classify(f); return p === 'error' ? t.failure : t.phase[p]; }

/** Loading, refusal and "not connected yet" states, shared by every ported screen. */
function LoadState<D>({ l, t, topic }: { l: Load<D>; t: Copy; topic?: NotAvailableTopic }) {
 if (l.phase === 'ready') return null;
 if (l.phase === 'loading') return <AppText variant="secondary">{t.loading}</AppText>;
 if (l.code && NOT_CONNECTED.has(l.code) && topic) return <NotAvailableCard t={t} body={t.notAvailableBody[topic]} />;
 return <Card><Notice tone="warning" alert text={t.phase[l.phase]} /><Button variant="secondary" icon="refresh" label={t.retry} onPress={() => { void l.reload(); }} /></Card>;
}
function NotAvailableCard({ t, body }: { t: Copy; body: string }) {
 return <Card accessibilityRole="summary"><Badge tone="neutral" label={t.notAvailable} /><AppText>{body}</AppText></Card>;
}
function Page({ title, subtitle, t, go, children }: { title: string; subtitle?: string; t: Copy; go: Go; children: React.ReactNode }) {
 return <View style={{ gap: space(4) }}><NavyHeader title={title} subtitle={subtitle} onBack={() => go(null)} backLabel={t.back} />{children}</View>;
}

/** Parked home.tsx: greeting header, visit number card (portal queue status) and shortcut tiles. Shown above the portal home. */
export function PatientDashboard({ portal, locale, go, name, openTab }: Nav & { name?: string | null; openTab: (tab: 'appointments' | 'records' | 'messages') => void }) {
 const t = COPY[locale];
 const { highContrast, textScale } = useDisplay();
 const wide = useWindowDimensions().width >= 768;
 const q = useLoad<Queue>(portal, 'queue-status');
 const taken = useBookingTaken(portal);
 const hour = new Date().getHours();
 const greeting = hour < 12 ? t.goodMorning : hour < 18 ? t.goodAfternoon : t.goodEvening;
 const number = q.data?.queueNumber ?? null;
 const ink = highContrast ? '#000' : palette.clinicalNavy;
 return <View style={{ gap: space(4), marginBottom: space(4) }}>
  <View style={{ backgroundColor: highContrast ? '#FFF' : palette.clinicalNavy, borderRadius: radius.card, padding: space(5), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: highContrast ? 2 : 0 }}>
   <View style={{ gap: space(1), flex: 1 }}>
    <AppText variant="secondary" color={highContrast ? '#000' : palette.softSteel}>{greeting}</AppText>
    <AppText variant="title" inverse={!highContrast} accessibilityRole="header" style={{ fontSize: 26 * textScale }}>{name || t.welcome}</AppText>
   </View>
   <Pressable accessibilityRole="button" accessibilityLabel={t.notifications} onPress={() => go({ id: 'unavailable', topic: 'notifications', title: 'notifications' })}
    style={{ width: minTarget, height: minTarget, borderRadius: 14, backgroundColor: highContrast ? '#FFF' : palette.imperial, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.imperial, alignItems: 'center', justifyContent: 'center' }}>
    <Icon name="bell" color={highContrast ? '#000' : palette.glacier} />
   </Pressable>
  </View>

  {q.phase === 'ready' && number !== null ? <Pressable accessibilityRole="button" accessibilityLabel={`${t.yourTicket} ${String(number).split('').join(' ')}`} accessibilityHint={t.openTicket}
   onPress={() => go({ id: 'ticket' })} style={{ backgroundColor: palette.white, borderRadius: radius.hero, padding: 18, gap: 14, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist }}>
   <AppText variant="secondary" weight="semibold" color={highContrast ? '#000' : palette.techBlue}>{t.visitInProgress}</AppText>
   <AppText variant="caption" weight="regular" color={palette.slate}>{t.yourTicket}</AppText>
   <AppText weight="bold" color={ink} style={{ fontSize: 44 * textScale, lineHeight: 52 * textScale, letterSpacing: -1, fontFamily: monoFont }}>{String(number)}</AppText>
   {q.data?.call ? <Badge tone="primary" label={q.data.call.outcome === 'RECALLED' ? t.recalled : t.called} /> : null}
  </Pressable> : q.phase === 'ready' ? <Card><AppText variant="headline" accessibilityRole="header">{t.noTicket}</AppText><AppText variant="secondary">{t.noTicketHint}</AppText></Card>
   : <LoadState l={q} t={t} topic="queue" />}

  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
   <Tile wide={wide} label={t.checkIn} icon="checkIn" onPress={() => go({ id: 'appointments' })} />
   {taken ? <Tile wide={wide} label={t.bookVisit} icon="calendar" onPress={() => openTab('appointments')} /> : null}
   <Tile wide={wide} label={t.results} icon="flask" onPress={() => openTab('records')} />
   <Tile wide={wide} label={t.medicines} icon="pill" onPress={() => openTab('records')} />
   <Tile wide={wide} label={t.payBill} icon="card" onPress={() => go({ id: 'pay' })} />
   <Tile wide={wide} label={t.feedback} icon="message" onPress={() => go({ id: 'unavailable', topic: 'feedback', title: 'feedback' })} />
  </View>
 </View>;
}

/** Does the hospital take requests for a visit (portal setting patientAppointmentRequests)? Off, the service lists nothing to ask for. Not read yet: yes, the Visits tab decides. */
function useBookingTaken(portal: Portal | null): boolean {
 const services = useLoad<string[]>(portal, 'appointments/services');
 return !(services.phase === 'ready' && Array.isArray(services.data) && services.data.length === 0);
}

/** Parked ticket.tsx: the visit number and the call to act on now (GET /me/queue-status). */
export function TicketScreen({ portal, locale, go }: Nav) {
 const t = COPY[locale];
 const { highContrast, textScale } = useDisplay();
 const q = useLoad<Queue>(portal, 'queue-status');
 const c = q.data?.call ?? null;
 return <Page title={t.ticketTitle} t={t} go={go}>
  <LoadState l={q} t={t} topic="queue" />
  {q.phase === 'ready' ? <Card dark={!highContrast} elevated>
   <AppText variant="caption" color={highContrast ? '#000' : palette.softSteel}>{t.yourTicket}</AppText>
   <AppText weight="bold" inverse={!highContrast} accessibilityLiveRegion="polite" style={{ fontSize: 56 * textScale, lineHeight: 64 * textScale, fontFamily: monoFont }}>{q.data?.queueNumber ?? '—'}</AppText>
   {c ? <View style={{ gap: space(2) }} accessibilityLiveRegion="assertive">
    <Badge tone="primary" label={c.outcome === 'RECALLED' ? t.recalled : t.called} />
    <AppText inverse={!highContrast} variant="headline">{[c.stage === 'TRIAGE' ? t.stageTriage : c.stage === 'CONSULTATION' ? t.stageConsult : null, c.door ? `${t.goTo} ${t.door} ${c.door}` : null].filter(Boolean).join(' · ')}</AppText>
    <AppText inverse={!highContrast} variant="secondary">{`${t.calledAt} ${when(c.calledAt, locale)}`}</AppText>
   </View> : <AppText inverse={!highContrast}>{t.notCalled}</AppText>}
  </Card> : null}
  <Notice text={t.aheadNotShown} />
  <Button variant="secondary" icon="refresh" label={t.refresh} onPress={() => { void q.reload(); }} />
 </Page>;
}

/** Parked check-in.tsx and appointment/[id].tsx: confirmed appointments, check-in when the hospital's window is open, cancel. */
export function AppointmentsScreen({ portal, locale, go }: Nav) {
 const t = COPY[locale];
 const list = useLoad<Appointment[]>(portal, 'appointments');
 const taken = useBookingTaken(portal);
 const items = list.data ?? [];
 return <Page title={t.appointmentsTitle} t={t} go={go}>
  <LoadState l={list} t={t} />
  {list.phase === 'ready' && items.length === 0 ? <Card><AppText>{t.noAppointments}</AppText><AppText variant="secondary">{taken ? t.bookHint : t.noBooking}</AppText></Card> : null}
  {items.length > 0 ? <Card>{items.map(a => {
   const st = statusOf(a.status, locale);
   return <LinkRow key={a.id} icon="calendar" label={codeLabel('service', a.serviceCode, locale)}
    detail={[st[locale === 'fr' ? 1 : 0], when(a.startsAt ?? a.windowStart, locale)].join(' · ')} onPress={() => go({ id: 'appointment', appointmentId: a.id })} />;
  })}</Card> : null}
  <Notice text={taken ? t.bookHint : t.noBooking} />
 </Page>;
}

export function AppointmentScreen({ portal, locale, go, appointmentId }: Nav & { appointmentId: string }) {
 const t = COPY[locale];
 const a = useLoad<Appointment>(portal, 'appointments/' + encodeURIComponent(appointmentId));
 const send = useSend(portal);
 const [busy, setBusy] = useState<'checkin' | 'cancel' | null>(null);
 const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'warning' } | null>(null);
 const [confirm, setConfirm] = useState(false);
 const [reason, setReason] = useState('');
 const d = a.data;
 async function act(kind: 'checkin' | 'cancel') {
  if (!d || busy) return;
  setBusy(kind); setMsg(null);
  const route = 'appointments/' + encodeURIComponent(d.id) + (kind === 'checkin' ? '/check-in' : '/cancel');
  const r = await send(route, kind === 'checkin' ? { expectedVersion: d.version } : { expectedVersion: d.version, reason: cancelReasonCode(reason) });
  setBusy(null);
  if (r.ok) { setMsg({ text: kind === 'checkin' ? t.checkedIn : t.cancelled, tone: 'success' }); setConfirm(false); }
  else setMsg({ text: failureText(r as Failure, t), tone: 'warning' });
  void a.reload();
 }
 const st = d ? statusOf(d.status, locale) : null;
 return <Page title={d ? codeLabel('service', d.serviceCode, locale) : t.appointment} t={t} go={() => go({ id: 'appointments' })}>
  <LoadState l={a} t={t} />
  {d && st ? <Card>
   <Badge tone={st[2]} label={st[locale === 'fr' ? 1 : 0]} />
   <Line label={t.starts} value={d.startsAt ? when(d.startsAt, locale) : '—'} />
   <Line label={t.window} value={`${when(d.windowStart, locale)} – ${when(d.windowEnd, locale)}`} />
   {d.checkinOpensAt ? <Line label={t.checkinWindow} value={`${when(d.checkinOpensAt, locale)} – ${when(d.checkinClosesAt, locale)}`} /> : null}
   {d.declineReason ? <Line label={t.declined} value={codeLabel('decline', d.declineReason, locale)} /> : null}
  </Card> : null}
  {msg ? <Notice alert tone={msg.tone} text={msg.text} /> : null}
  {d?.status === 'CONFIRMED' ? (d.checkinEligible
   ? <Button size="large" icon="checkIn" label={t.checkinNow} loading={busy === 'checkin'} onPress={() => { void act('checkin'); }} />
   : <Notice text={t.checkinNotYet} />) : null}
  {d && (d.status === 'REQUESTED' || d.status === 'CONFIRMED') ? (confirm ? <Card>
   <AppText weight="semibold">{t.cancelReason}</AppText>
   <TextInput accessibilityLabel={t.cancelReason} value={reason} onChangeText={setReason} maxLength={500}
    style={{ minHeight: minTarget, borderWidth: 1, borderColor: palette.silverMist, borderRadius: radius.md, paddingHorizontal: space(3), fontSize: 16, color: palette.nightNavy }} />
   <Button variant="danger" label={t.confirmCancel} loading={busy === 'cancel'} onPress={() => { void act('cancel'); }} />
   <Button variant="secondary" label={t.keep} onPress={() => setConfirm(false)} />
  </Card> : <Button variant="secondary" label={t.cancel} onPress={() => setConfirm(true)} />) : null}
 </Page>;
}
function Line({ label, value }: { label: string; value: string }) {
 return <View accessible style={{ gap: 2 }}><AppText variant="caption" weight="regular">{label}</AppText><AppText>{value}</AppText></View>;
}

/** Parked pay.tsx: invoices (GET /me/bills) and starting a payment (POST /me/bills/pay). The billing service decides the method. */
export function PayScreen({ portal, locale, go }: Nav) {
 const t = COPY[locale];
 const b = useLoad<{ invoices?: Invoice[] }>(portal, 'bills');
 const send = useSend(portal);
 const [busy, setBusy] = useState<string | null>(null);
 const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'warning' } | null>(null);
 const invoices = b.data?.invoices ?? [];
 const money = (v?: string, c?: string) => (v ? [v, c].filter(Boolean).join(' ') : '');
 async function pay(ref: string) {
  if (busy) return;
  setBusy(ref); setMsg(null);
  const r = await send('bills/pay', {}, { invoice: ref });
  setBusy(null);
  setMsg(r.ok ? { text: t.paymentStarted, tone: 'success' } : { text: refusedPayment((r as Failure).code, locale) ?? failureText(r as Failure, t), tone: 'warning' });
  void b.reload();
 }
 return <Page title={t.billsTitle} t={t} go={go}>
  <LoadState l={b} t={t} topic="billing" />
  {msg ? <Notice alert tone={msg.tone} text={msg.text} /> : null}
  {b.phase === 'ready' && invoices.length === 0 ? <Card><AppText>{t.billsEmpty}</AppText></Card> : null}
  {invoices.map(i => {
   const paid = i.status === 'PAID';
   return <Card key={i.ref}>
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2), flexWrap: 'wrap' }}>
     <AppText variant="headline" style={{ flexShrink: 1 }}>{i.description || `${t.invoice} ${i.ref}`}</AppText>
     <Badge tone={paid ? 'success' : 'warning'} label={paid ? t.paid : t.unpaid} />
    </View>
    <Line label={t.amount} value={money(i.amount, i.currency) || t.noAmount} />
    {i.patientShare ? <Line label={t.yourShare} value={money(i.patientShare, i.currency)} /> : null}
    {i.issuedAt ? <AppText variant="secondary">{when(i.issuedAt, locale)}</AppText> : null}
    {paid && i.receiptRef ? <AppText variant="secondary">{`${t.receipt} ${i.receiptRef} · ${t.receiptDesk}`}</AppText> : null}
    {!paid ? <Button icon="card" label={t.startPayment} loading={busy === i.ref} onPress={() => { void pay(i.ref); }} /> : null}
   </Card>;
  })}
 </Page>;
}

/** Parked profile.tsx: the portal's contact preferences (GET/POST /me/preferences). Family is the person switch on the portal home. */
export function ProfileScreen({ portal, locale, go }: Nav) {
 const t = COPY[locale];
 const p = useLoad<Prefs>(portal, 'preferences');
 const send = useSend(portal);
 const cur = p.data?.preferences ?? null;
 const [lang, setLang] = useState<string | null>(null);
 const [channels, setChannels] = useState<string[] | null>(null);
 const [busy, setBusy] = useState(false);
 const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'warning' } | null>(null);
 const language = lang ?? cur?.languageCode ?? locale;
 const chosen = channels ?? cur?.channels ?? [];
 async function save() {
  if (!p.data || busy) return;
  setBusy(true); setMsg(null);
  const r = await send('preferences', { subject: p.data.subject, expectedVersion: cur?.version ?? 0, languageCode: language, channels: chosen, privacyFlags: cur?.privacyFlags ?? [] });
  setBusy(false);
  setMsg(r.ok ? { text: t.saved, tone: 'success' } : { text: failureText(r as Failure, t), tone: 'warning' });
  if (r.ok) { setLang(null); setChannels(null); }
  void p.reload();
 }
 return <Page title={t.profileTitle} t={t} go={go}>
  <LoadState l={p} t={t} />
  {p.phase === 'ready' ? <Card>
   {!cur ? <AppText variant="secondary">{t.noPrefs}</AppText> : null}
   <AppText variant="headline" accessibilityRole="header">{t.language}</AppText>
   <ChipRow items={[{ id: 'en', label: t.en }, { id: 'fr', label: t.fr }]} selected={[language]} onToggle={id => setLang(id)} />
   <AppText variant="headline" accessibilityRole="header">{t.channels}</AppText>
   <ChipRow items={[{ id: 'SMS', label: t.sms }, { id: 'EMAIL', label: t.email }, { id: 'PUSH', label: t.push }]} selected={chosen}
    onToggle={id => setChannels(chosen.includes(id) ? chosen.filter(c => c !== id) : [...chosen, id])} />
   {msg ? <Notice alert tone={msg.tone} text={msg.text} /> : null}
   <Button label={t.save} loading={busy} onPress={() => { void save(); }} />
  </Card> : null}
  <Card>
   <LinkRow icon="settings" label={t.settings} onPress={() => go({ id: 'display' })} />
   <LinkRow icon="edit" label={t.editProfile} onPress={() => go({ id: 'unavailable', topic: 'editProfile', title: 'editProfile' })} />
   <LinkRow icon="shieldCheck" label={t.healthId} onPress={() => go({ id: 'unavailable', topic: 'healthId', title: 'healthId' })} />
   <LinkRow icon="records" label={t.consents} onPress={() => go({ id: 'unavailable', topic: 'consents', title: 'consents' })} />
  </Card>
 </Page>;
}
function ChipRow({ items, selected, onToggle }: { items: { id: string; label: string }[]; selected: string[]; onToggle: (id: string) => void }) {
 const { highContrast } = useDisplay();
 return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>{items.map(i => {
  const on = selected.includes(i.id);
  return <Pressable key={i.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={i.label} onPress={() => onToggle(i.id)}
   style={{ minHeight: minTarget, paddingHorizontal: space(4), justifyContent: 'center', borderRadius: radius.pill, borderWidth: highContrast ? 2 : 1,
    borderColor: on ? palette.techBlue : highContrast ? '#000' : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white }}>
   <AppText weight="semibold" color={on ? palette.techBlue : palette.nightNavy}>{i.label}</AppText>
  </Pressable>;
 })}</View>;
}

/** Parked accessibility.tsx: text size and high contrast, on this phone (portal-core has no display setting). */
export function DisplayScreen({ locale, go }: Nav) {
 const t = COPY[locale];
 const d = useDisplay();
 const sizes: { id: TextSize; label: string }[] = [{ id: 'normal', label: t.normal }, { id: 'large', label: t.large }, { id: 'larger', label: t.larger }];
 return <Page title={t.displayTitle} t={t} go={go}>
  <Card>
   <AppText variant="headline" accessibilityRole="header">{t.textSize}</AppText>
   <ChipRow items={sizes} selected={[d.textSize]} onToggle={id => d.set({ textSize: id as TextSize })} />
   <AppText variant="headline" accessibilityRole="header">{t.highContrast}</AppText>
   <ChipRow items={[{ id: 'on', label: t.on }, { id: 'off', label: t.off }]} selected={[d.highContrast ? 'on' : 'off']} onToggle={id => d.set({ highContrast: id === 'on' })} />
   <AppText variant="secondary">{t.displayNote}</AppText>
  </Card>
 </Page>;
}

/** The "not available yet" page for parked screens portal-core has no function for. */
export function UnavailableScreen({ locale, go, topic, title }: Nav & { topic: NotAvailableTopic; title: keyof Copy }) {
 const t = COPY[locale];
 const heading = t[title];
 return <Page title={typeof heading === 'string' ? heading : t.notAvailable} t={t} go={go}><NotAvailableCard t={t} body={t.notAvailableBody[topic]} /></Page>;
}

/** The ported screens listed on the More tab. */
export function PortedMoreMenu({ locale, go }: { locale: Locale; go: Go }) {
 const t = COPY[locale];
 return <Card style={{ marginBottom: space(4) }}>
  <AppText variant="headline" accessibilityRole="header">{t.account}</AppText>
  <LinkRow icon="profile" label={t.profile} onPress={() => go({ id: 'profile' })} />
  <LinkRow icon="checkIn" label={t.appointmentsTitle} onPress={() => go({ id: 'appointments' })} />
  <LinkRow icon="card" label={t.payBill} onPress={() => go({ id: 'pay' })} />
  <LinkRow icon="door" label={t.ticketTitle} onPress={() => go({ id: 'ticket' })} />
  <LinkRow icon="settings" label={t.settings} onPress={() => go({ id: 'display' })} />
  <LinkRow icon="bell" label={t.notifications} onPress={() => go({ id: 'unavailable', topic: 'notifications', title: 'notifications' })} />
  <LinkRow icon="message" label={t.feedback} onPress={() => go({ id: 'unavailable', topic: 'feedback', title: 'feedback' })} />
  <LinkRow icon="info" label={t.roomChanged} onPress={() => go({ id: 'unavailable', topic: 'roomChanged', title: 'roomChanged' })} />
 </Card>;
}

export function PortedScreenView({ screen, ...nav }: Nav & { screen: PortedScreen }) {
 switch (screen.id) {
  case 'ticket': return <TicketScreen {...nav} />;
  case 'appointments': return <AppointmentsScreen {...nav} />;
  case 'appointment': return <AppointmentScreen {...nav} appointmentId={screen.appointmentId} />;
  case 'pay': return <PayScreen {...nav} />;
  case 'profile': return <ProfileScreen {...nav} />;
  case 'display': return <DisplayScreen {...nav} />;
  case 'unavailable': return <UnavailableScreen {...nav} topic={screen.topic} title={screen.title} />;
 }
}

/** Parked sign-in.tsx look (navy welcome card) above the app's Medicuria sign-in card. The OPES phone-code (OTP) step is not
 * ported: sign-in is the Medicuria OIDC sign-in of this app. */
export function SignInHero({ locale }: { locale: Locale }) {
 const fr = locale === 'fr';
 return <View style={{ marginBottom: space(4) }}>
  <NavyHeader title={fr ? 'Connexion à votre dossier' : 'Sign in to your record'}
   subtitle={fr ? 'Medicuria · Portail patient' : 'Medicuria · Patient portal'}>
   <AppText inverse>{fr ? 'Connectez-vous avec votre compte Medicuria pour voir vos rendez-vous, documents, factures et messages.' : 'Sign in with your Medicuria account to see your appointments, documents, bills and messages.'}</AppText>
  </NavyHeader>
 </View>;
}
