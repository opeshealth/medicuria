import { colors as theme } from '@medicuria/ux-core';
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { MobileOfflineDevice } from '../../packages/offline-device-sdk/src/index';
import type { OfflineView } from '../../packages/offline-device-sdk/src/index';
/** M38 offline status + queue view. Root.tsx attaches the runtime through configureOfflineRuntime() after sign-in; absent => fail closed (NO_IDENTITY). */
let runtime: MobileOfflineDevice | null = null;
const changed = new Set<() => void>();
export function configureOfflineRuntime(r: MobileOfflineDevice | null) { runtime = r; for (const f of [...changed]) f(); }
const T = {
 en: { title: 'Offline synchronization', NO_IDENTITY: 'Not signed in. Offline queue is sealed; nothing is synchronized.', UNAVAILABLE: 'Secure offline storage is unavailable. Offline use is disabled.', LOCKED: 'Locked. Queued changes stay encrypted until you sign in again.', READY: 'Ready', SYNCING: 'Synchronizing', OFFLINE: 'Offline. Changes are kept on this device and are not saved centrally yet.', RETRY_LATER: 'Will retry automatically', SUSPENDED: 'Synchronization stopped. Sign in again to continue.', WIPED: 'This device was revoked or erased. Local offline data was destroyed. Enrol the device again.', sync: 'Sync now', queued: 'Pending', pendingDomain: 'Received by the server, not yet confirmed by the clinical system. Do not treat as saved', conflicted: 'Conflicts (resolve on the web console)', denied: 'Rejected', none: 'No pending changes.', lock: 'Lock' },
 fr: { title: 'Synchronisation hors ligne', NO_IDENTITY: 'Non connecté. La file hors ligne est chiffrée; rien n’est synchronisé.', UNAVAILABLE: 'Le stockage sécurisé hors ligne est indisponible. Mode hors ligne désactivé.', LOCKED: 'Verrouillé. Les modifications en attente restent chiffrées jusqu’à la reconnexion.', READY: 'Prêt', SYNCING: 'Synchronisation en cours', OFFLINE: 'Hors ligne. Les modifications restent sur cet appareil et ne sont pas encore enregistrées centralement.', RETRY_LATER: 'Nouvelle tentative automatique', SUSPENDED: 'Synchronisation arrêtée. Reconnectez-vous pour continuer.', WIPED: 'Cet appareil a été révoqué ou effacé. Les données locales ont été détruites. Réinscrivez l’appareil.', sync: 'Synchroniser', queued: 'En attente', pendingDomain: 'Reçues par le serveur, pas encore confirmées par le système clinique. Ne pas considérer comme enregistrées', conflicted: 'Conflits (à résoudre sur la console web)', denied: 'Rejetés', none: 'Aucune modification en attente.', lock: 'Verrouiller' }
} as const;
export default function OfflinePanel({ locale }: { locale: 'en' | 'fr' }) {
 const t = T[locale];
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
 const ind = v?.indicator ?? 'NO_IDENTITY';
 const c = v?.counts;
 return <View accessibilityLabel={t.title} style={s.card}>
  <Text accessibilityRole="header" style={s.title}>{t.title}</Text>
  <Text accessibilityLiveRegion="polite" style={s.text}>{t[ind]}</Text>
  {c && <Text style={s.text}>{t.queued}: {c.queued + c.submitted} · {t.pendingDomain}: {c.pendingDomain} · {t.conflicted}: {c.conflicted} · {t.denied}: {c.denied}</Text>}
  {c && v!.rows.length === 0 && <Text style={s.text}>{t.none}</Text>}
  {v?.rows.filter(r => r.state === 'QUEUED' || r.state === 'SUBMITTED' || r.state === 'PENDING_DOMAIN' || r.state === 'CONFLICTED' || r.state === 'DENIED').map(r => <Text key={r.seq} style={s.row}>{r.operationType} · {r.recordType} · {r.state}{r.code ? ' · ' + r.code : ''} · {r.idempotencyRef}</Text>)}
  {v?.unlocked && ind !== 'WIPED' && <View style={s.actions}>
   <Pressable accessibilityRole="button" onPress={() => { void runtime?.syncNow(); }} style={s.btn}><Text style={s.btnText}>{t.sync}</Text></Pressable>
   <Pressable accessibilityRole="button" onPress={() => { void runtime?.lock('locked'); }} style={s.btn}><Text style={s.btnText}>{t.lock}</Text></Pressable>
  </View>}
 </View>;
}
const s = StyleSheet.create({
 card: { backgroundColor: theme.surface, padding: 16, borderRadius: 12, borderWidth: 1, borderColor: theme.borderDecorative, marginTop: 24 },
 title: { fontSize: 20, lineHeight: 28, fontWeight: '600', color: theme.textPrimary }, text: { fontSize: 16, lineHeight: 24, color: theme.textSecondary, marginTop: 8 },
 row: { fontSize: 16, lineHeight: 24, color: theme.textPrimary, marginTop: 4 }, actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
 btn: { minHeight: 48, minWidth: 48, paddingHorizontal: 16, justifyContent: 'center', borderRadius: 8, backgroundColor: theme.primary }, btnText: { color: theme.surface, fontSize: 16, fontWeight: '600', textAlign: 'center' }
});
