import { colors as theme } from '@medicuria/ux-core';
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Linking } from 'react-native';
import { MobileOfflineDevice } from '../../packages/offline-device-sdk/src/index';
import type { OfflineView } from '../../packages/offline-device-sdk/src/index';
import { codeLabel, codeWords } from '../../packages/mobile-runtime/src/labels';
/** M38 offline status + queue view. Root.tsx attaches the runtime through configureOfflineRuntime() after sign-in; absent => fail closed (NO_IDENTITY). */
let runtime: MobileOfflineDevice | null = null;
const changed = new Set<() => void>();
export function configureOfflineRuntime(r: MobileOfflineDevice | null) { runtime = r; for (const f of [...changed]) f(); }
const T = {
 en: { title: 'Offline synchronization', NO_IDENTITY: 'Not signed in. Offline queue is sealed; nothing is synchronized.', UNAVAILABLE: 'Secure offline storage is unavailable. Offline use is disabled.', LOCKED: 'Locked. Queued changes stay encrypted until you sign in again.', READY: 'Ready', SYNCING: 'Synchronizing', OFFLINE: 'Offline. Changes are kept on this device and are not saved centrally yet.', RETRY_LATER: 'Will retry automatically', SUSPENDED: 'Synchronization stopped. Sign in again to continue.', WIPED: 'This device was revoked or erased. Local offline data was destroyed. Enrol the device again.', sync: 'Sync now', queued: 'Pending', pendingDomain: 'Received by the server, not yet confirmed by the clinical system. Do not treat as saved', conflicted: 'Conflicts', resolveWeb: 'Resolve conflicts on the web: Synchronization conflict review', resolveWebHint: 'Opens the conflict review page in the browser', resolveWebNone: 'Resolve conflicts on a hospital computer: Offline, then Synchronization conflict review.', denied: 'Rejected', none: 'No pending changes.', lock: 'Lock', change: 'Change', reasonLabel: 'Reason',
  short: { NO_IDENTITY: 'Offline sync: not signed in', UNAVAILABLE: 'Offline sync unavailable', LOCKED: 'Offline sync locked', READY: 'Offline sync ready', SYNCING: 'Synchronizing', OFFLINE: 'Offline', RETRY_LATER: 'Will retry', SUSPENDED: 'Sync stopped', WIPED: 'Local data erased' } as Record<string, string>,
  states: { QUEUED: 'Waiting to send', SUBMITTED: 'Sent, waiting for an answer', PENDING_DOMAIN: 'Received, not yet confirmed', APPLIED: 'Saved', DUPLICATE: 'Already saved', CONFLICTED: 'Conflict to resolve', DENIED: 'Rejected', EXPIRED: 'Expired, not sent' } as Record<string, string> },
 fr: { title: 'Synchronisation hors ligne', NO_IDENTITY: 'Non connecté. La file hors ligne est chiffrée; rien n’est synchronisé.', UNAVAILABLE: 'Le stockage sécurisé hors ligne est indisponible. Mode hors ligne désactivé.', LOCKED: 'Verrouillé. Les modifications en attente restent chiffrées jusqu’à la reconnexion.', READY: 'Prêt', SYNCING: 'Synchronisation en cours', OFFLINE: 'Hors ligne. Les modifications restent sur cet appareil et ne sont pas encore enregistrées centralement.', RETRY_LATER: 'Nouvelle tentative automatique', SUSPENDED: 'Synchronisation arrêtée. Reconnectez-vous pour continuer.', WIPED: 'Cet appareil a été révoqué ou effacé. Les données locales ont été détruites. Réinscrivez l’appareil.', sync: 'Synchroniser', queued: 'En attente', pendingDomain: 'Reçues par le serveur, pas encore confirmées par le système clinique. Ne pas considérer comme enregistrées', conflicted: 'Conflits', resolveWeb: 'Résoudre les conflits sur le web : Revue des conflits de synchronisation', resolveWebHint: 'Ouvre la page de revue des conflits dans le navigateur', resolveWebNone: 'Résolvez les conflits sur un ordinateur de l’hôpital : Hors ligne, puis Revue des conflits de synchronisation.', denied: 'Rejetés', none: 'Aucune modification en attente.', lock: 'Verrouiller', change: 'Modification', reasonLabel: 'Motif',
  short: { NO_IDENTITY: 'Synchro hors ligne : non connecté', UNAVAILABLE: 'Synchro hors ligne indisponible', LOCKED: 'Synchro hors ligne verrouillée', READY: 'Synchro hors ligne prête', SYNCING: 'Synchronisation', OFFLINE: 'Hors ligne', RETRY_LATER: 'Nouvelle tentative', SUSPENDED: 'Synchro arrêtée', WIPED: 'Données locales effacées' } as Record<string, string>,
  states: { QUEUED: 'En attente d’envoi', SUBMITTED: 'Envoyée, en attente de réponse', PENDING_DOMAIN: 'Reçue, pas encore confirmée', APPLIED: 'Enregistrée', DUPLICATE: 'Déjà enregistrée', CONFLICTED: 'Conflit à résoudre', DENIED: 'Rejetée', EXPIRED: 'Expirée, non envoyée' } as Record<string, string> }
} as const;
/* Operation types, record types and reasons are shown through the EN/FR tables in packages/mobile-runtime/src/labels.ts
 * (audit OS-04 / PM-09); the server still holds the code and it never reaches the screen as-is. */
/** Web page where conflicts are resolved. Only an https origin set at build time is used; without it the panel says where to go in words. */
const CONFLICT_PATH = '/workforce/offline/synchronization-conflict-review';
function conflictUrl(): string | null {
 const raw = process.env.EXPO_PUBLIC_MEDICURIA_WEB_ORIGIN;
 if (!raw) return null;
 try { const u = new URL(raw); return u.protocol === 'https:' && !u.username && !u.password && (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash ? u.origin + CONFLICT_PATH : null; } catch { return null; }
}
/** The device's offline view, kept current while the runtime changes or emits. */
function useView(): OfflineView | null {
 const [v, setV] = useState<OfflineView | null>(null);
 useEffect(() => {
  let live = true;
  const load = () => { (runtime ? runtime.view() : Promise.resolve(null)).then(x => { if (live) setV(x); }).catch(() => { if (live) setV(null); }); };
  let off: () => void = () => undefined;
  const attach = () => { off(); off = runtime ? runtime.subscribe(load) : () => undefined; load(); };
  changed.add(attach);
  attach();
  return () => { live = false; changed.delete(attach); off(); };
 }, []);
 return v;
}
/** One line in the header on every tab (audit MOB-05): offline state and what is waiting, so it is never seen on one tab only. */
export function OfflineStatusLine({ locale }: { locale: 'en' | 'fr' }) {
 const t = T[locale], v = useView();
 const ind = v?.indicator ?? 'NO_IDENTITY', c = v?.counts;
 // Received-but-unconfirmed changes count as waiting: the header never reads "ready" while something is not yet saved.
 const waiting = c ? c.queued + c.submitted + c.pendingDomain : 0;
 const alert = ind === 'OFFLINE' || ind === 'SUSPENDED' || ind === 'UNAVAILABLE' || ind === 'WIPED' || (c?.conflicted ?? 0) > 0 || (c?.expired ?? 0) > 0;
 return <Text accessibilityRole={alert ? 'alert' : undefined} accessibilityLiveRegion="polite" style={[s.line, alert && s.lineAlert]}>
  {t.short[ind]}{waiting > 0 ? ' · ' + t.queued + ': ' + waiting : ''}{c && c.conflicted > 0 ? ' · ' + t.conflicted + ': ' + c.conflicted : ''}{c && c.expired > 0 ? ' · ' + t.states.EXPIRED + ': ' + c.expired : ''}
 </Text>;
}
export default function OfflinePanel({ locale }: { locale: 'en' | 'fr' }) {
 const t = T[locale];
 const v = useView();
 const ind = v?.indicator ?? 'NO_IDENTITY';
 const c = v?.counts;
 const link = conflictUrl();
 return <View accessibilityLabel={t.title} style={s.card}>
  <Text accessibilityRole="header" style={s.title}>{t.title}</Text>
  <Text accessibilityLiveRegion="polite" style={s.text}>{t[ind]}</Text>
  {c && <Text style={s.text}>{t.queued}: {c.queued + c.submitted} · {t.pendingDomain}: {c.pendingDomain} · {t.conflicted}: {c.conflicted} · {t.denied}: {c.denied}{c.expired > 0 ? ' · ' + t.states.EXPIRED + ': ' + c.expired : ''}</Text>}
  {c && v!.rows.length === 0 && <Text style={s.text}>{t.none}</Text>}
  {v?.rows.filter(r => r.state === 'QUEUED' || r.state === 'SUBMITTED' || r.state === 'PENDING_DOMAIN' || r.state === 'CONFLICTED' || r.state === 'DENIED' || r.state === 'EXPIRED').map(r => <Text key={r.seq} style={s.row}>{t.change} {r.seq}: {codeLabel('operation', r.operationType, locale)} · {codeLabel('record', r.recordType, locale)} · {t.states[r.state] ?? codeWords(r.state)}{r.code ? ' · ' + t.reasonLabel + ': ' + codeLabel('reason', r.code, locale) : ''}</Text>)}
  {c && c.conflicted > 0 && (link
   ? <Pressable accessibilityRole="link" accessibilityHint={t.resolveWebHint} onPress={() => { void Linking.openURL(link); }} style={s.link}><Text style={s.linkText}>{t.resolveWeb}</Text></Pressable>
   : <Text style={s.text}>{t.resolveWebNone}</Text>)}
  {v?.unlocked && ind !== 'WIPED' && <View style={s.actions}>
   <Pressable accessibilityRole="button" onPress={() => { void runtime?.syncNow(); }} style={s.btn}><Text style={s.btnText}>{t.sync}</Text></Pressable>
   <Pressable accessibilityRole="button" onPress={() => { void runtime?.lock('locked'); }} style={s.btn}><Text style={s.btnText}>{t.lock}</Text></Pressable>
  </View>}
 </View>;
}
const s = StyleSheet.create({
 card: { backgroundColor: theme.surface, padding: 16, borderRadius: 8, borderWidth: 1, borderColor: theme.borderDecorative, marginTop: 16 },
 line: { fontSize: 14, lineHeight: 20, color: theme.textSecondary, fontWeight: '600' }, lineAlert: { color: theme.warningForeground },
 title: { fontSize: 20, lineHeight: 28, fontWeight: '600', color: theme.textPrimary }, text: { fontSize: 16, lineHeight: 24, color: theme.textSecondary, marginTop: 8 },
 row: { fontSize: 16, lineHeight: 24, color: theme.textPrimary, marginTop: 4 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
 link: { minHeight: 48, justifyContent: 'center', marginTop: 8 }, linkText: { color: theme.primary, fontSize: 16, fontWeight: '600', textDecorationLine: 'underline' },
 btn: { minHeight: 48, minWidth: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8, backgroundColor: theme.primary }, btnText: { color: theme.surface, fontSize: 16, fontWeight: '600', textAlign: 'center' }
});
