import React, { useEffect, useState } from 'react';
import { AppState, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import App from './App';
import { GateAttendance } from './GateAttendance';
import AsyncStorage from '@react-native-async-storage/async-storage';
import OfflinePanel, { OfflineStatusLine, configureOfflineRuntime } from './OfflinePanel';
import { createController, newUuid } from './nativeOffline';
import { clearGateScansOnSignOut, clearGateScansOnWipe } from './gateScanStore';
import { SessionCard, useSnapshot } from '../../packages/mobile-runtime/ui/SessionCard';
import { StaffHome } from '../../packages/mobile-runtime/ui/StaffHome';
import { useSavedLocale } from '../../packages/mobile-runtime/ui/locale';
import { BottomNav, Chips, colors } from '../../packages/mobile-runtime/ui/kit';
import type { Locale } from '../../packages/mobile-runtime/src/index';

/* Every tab holds real work (restored after commit ac03920fc replaced the runtime with placeholders): the offline queue of
 * this device, attendance at the gate, and the session with its device controls. */
type StaffTab = 'work' | 'attendance' | 'more';
const STAFF_TABS: Record<Locale, readonly { id: StaffTab; label: string }[]> = {
 en: [{ id: 'work', label: 'Offline work' }, { id: 'attendance', label: 'Attendance' }, { id: 'more', label: 'Session' }],
 fr: [{ id: 'work', label: 'Travail hors ligne' }, { id: 'attendance', label: 'Présence' }, { id: 'more', label: 'Session' }]
};

/** Decides what is on screen: the locked shell until the server says the session and device are READY, the working screens after. Content is covered while backgrounded. */
export default function Root() {
 // SM-04: an unconfirmed gate scan never outlives the session. Sign-out, revocation and a device wipe clear it (gateScanStore).
 const [controller] = useState(() => {
  let stopWipeWatch: () => void = () => undefined;
  return createController('staff', device => {
   stopWipeWatch();
   stopWipeWatch = device ? clearGateScansOnWipe(device) : () => undefined;
   configureOfflineRuntime(device);
  });
 });
 useEffect(() => clearGateScansOnSignOut(controller), [controller]);
 const snap = useSnapshot(controller);
 const [locale, setLocale] = useSavedLocale(AsyncStorage, 'staff');
 const [activeTab, setActiveTab] = useState<StaffTab>('work');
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
  <View style={s.header}>
   <View>
    <Text style={s.brand}>Medicuria</Text>
    <OfflineStatusLine locale={locale} />
   </View>
   <Chips items={[{ id: 'en', label: 'EN' }, { id: 'fr', label: 'FR' }]} active={locale} onSelect={setLocale} />
  </View>
  <ScrollView style={s.scroller} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
   {activeTab === 'work' ? <StaffHome controller={controller} locale={locale} uuid={newUuid} /> : null}
   {activeTab === 'attendance' ? <GateAttendance key={[snap.userId, snap.scope, snap.deviceId].join(':')} controller={controller} locale={locale} /> : null}
   {activeTab === 'more' ? <><SessionCard controller={controller} locale={locale} /><OfflinePanel locale={locale} /></> : null}
  </ScrollView>
  <BottomNav
   items={STAFF_TABS[locale]}
   active={activeTab}
   onSelect={setActiveTab}
   accessibilityLabel={locale === 'fr' ? 'Navigation principale du personnel' : 'Staff main navigation'}
  />
 </SafeAreaView></SafeAreaProvider>;
}
const s = StyleSheet.create({
 safe: { flex: 1, backgroundColor: colors.canvas },
 scroller: { flex: 1 },
 header: { backgroundColor: colors.surface, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8, minHeight: 64, justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border },
 brand: { fontSize: 20, fontWeight: '700', color: colors.navy },
 content: { padding: 16, paddingBottom: 24 }
});

