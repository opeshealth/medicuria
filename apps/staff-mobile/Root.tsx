import React, { useEffect, useState } from 'react';
import { AppState, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import App from './App';
import { GateAttendance } from './GateAttendance';
import { configureOfflineRuntime } from './OfflinePanel';
import { createController, newUuid } from './nativeOffline';
import { SessionCard, useSnapshot } from '../../packages/mobile-runtime/ui/SessionCard';
import { StaffHome } from '../../packages/mobile-runtime/ui/StaffHome';
import { Chips, colors } from '../../packages/mobile-runtime/ui/kit';
import type { Locale } from '../../packages/mobile-runtime/src/index';

/** Decides what is on screen: the locked shell until the server says the session and device are READY, the working screens after. Content is covered while backgrounded. */
export default function Root() {
 const [controller] = useState(() => createController('staff', configureOfflineRuntime));
 const snap = useSnapshot(controller);
 const [locale, setLocale] = useState<Locale>('en');
 const [foreground, setForeground] = useState(AppState.currentState === 'active');
 useEffect(() => {
  const sub = AppState.addEventListener('change', state => {
   const active = state === 'active';
   setForeground(active);
   void (active ? controller.foreground() : controller.background());
  });
  return () => sub.remove();
 }, [controller]);
 useEffect(() => {
  if (!snap.expiresAt) return;
  const t = setTimeout(() => { void controller.expire(); }, Math.max(0, snap.expiresAt - Date.now()));
  return () => clearTimeout(t);
 }, [controller, snap.expiresAt]);
 if (snap.status !== 'READY' || !foreground) return <App initialLocale={locale} onLocale={setLocale} gate={l => <SessionCard controller={controller} locale={l} />} />;
 return <SafeAreaProvider><SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={s.safe}><StatusBar barStyle="dark-content" backgroundColor={colors.surface} />
  <View style={s.header}><Text style={s.brand}>Medicuria</Text><Chips items={[{ id: 'en', label: 'EN' }, { id: 'fr', label: 'FR' }]} active={locale} onSelect={setLocale} /></View>
  <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
   <SessionCard controller={controller} locale={locale} />
   <GateAttendance key={[snap.userId,snap.scope,snap.deviceId].join(':')} controller={controller} locale={locale} />
   <StaffHome controller={controller} locale={locale} uuid={newUuid} />
  </ScrollView>
 </SafeAreaView></SafeAreaProvider>;
}
const s = StyleSheet.create({ safe: { flex: 1, backgroundColor: colors.canvas }, header: { backgroundColor: colors.surface, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8, minHeight: 64, justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border }, brand: { fontSize: 20, fontWeight: '700', color: colors.navy }, content: { padding: 16, paddingBottom: 32 } });
