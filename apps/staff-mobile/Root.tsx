import React, { useEffect, useState } from 'react';
import { AppState, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import App from './App';
import { GateAttendance } from './GateAttendance';
import OfflinePanel, { configureOfflineRuntime } from './OfflinePanel';
import { createController, newUuid } from './nativeOffline';
import { SessionCard, useSnapshot } from '../../packages/mobile-runtime/ui/SessionCard';
import { StaffHome } from '../../packages/mobile-runtime/ui/StaffHome';
import type { StaffTab } from '../../packages/mobile-runtime/ui/StaffHome';
import { BottomNav, Chips, colors } from '../../packages/mobile-runtime/ui/kit';
import type { Locale } from '../../packages/mobile-runtime/src/index';

const STAFF_TABS: Record<Locale, readonly { id: StaffTab; label: string }[]> = {
 en: [
  { id: 'work', label: 'Work' },
  { id: 'patients', label: 'Patients' },
  { id: 'tasks', label: 'Tasks' },
  { id: 'more', label: 'More' }
 ],
 fr: [
  { id: 'work', label: 'Travail' },
  { id: 'patients', label: 'Patients' },
  { id: 'tasks', label: 'Tâches' },
  { id: 'more', label: 'Plus' }
 ]
};

/** Decides what is on screen: the locked shell until the server says the session and device are READY, the working screens after. Content is covered while backgrounded. */
export default function Root() {
 const [controller] = useState(() => createController('staff', configureOfflineRuntime));
 const snap = useSnapshot(controller);
 const [locale, setLocale] = useState<Locale>('en');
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
    <Text style={s.context} numberOfLines={1}>{snap.facilityName ?? snap.scope ?? (locale === 'fr' ? 'Personnel' : 'Staff')}</Text>
   </View>
   <Chips items={[{ id: 'en', label: 'EN' }, { id: 'fr', label: 'FR' }]} active={locale} onSelect={setLocale} />
  </View>
  <ScrollView style={s.scroller} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
   {activeTab === 'more' ? <SessionCard controller={controller} locale={locale} /> : null}
   <StaffHome
    controller={controller}
    locale={locale}
    uuid={newUuid}
    activeTab={activeTab}
    workSlot={<GateAttendance key={[snap.userId, snap.scope, snap.deviceId].join(':')} controller={controller} locale={locale} />}
    tasksSlot={<OfflinePanel locale={locale} />}
   />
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
 header: { backgroundColor: colors.surface, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8, minHeight: 60, justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border },
 brand: { fontSize: 19, fontWeight: '700', color: colors.navy },
 context: { fontSize: 12, color: colors.muted, marginTop: 1 },
 content: { padding: 16, paddingBottom: 24 }
});

