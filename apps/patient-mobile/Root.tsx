import React, { useEffect, useState } from 'react';
import { AppState, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import App from './App';
import OfflinePanel, { configureOfflineRuntime } from './OfflinePanel';
import { createController } from './nativeOffline';
import { SessionCard, useSnapshot } from '../../packages/mobile-runtime/ui/SessionCard';
import { PatientHome } from '../../packages/mobile-runtime/ui/PatientHome';
import type { PatientTab } from '../../packages/mobile-runtime/ui/PatientHome';
import { BottomNav, Chips, colors } from '../../packages/mobile-runtime/ui/kit';
import type { Locale } from '../../packages/mobile-runtime/src/index';

const PATIENT_TABS: Record<Locale, readonly { id: PatientTab; label: string }[]> = {
 en: [
  { id: 'home', label: 'Home' },
  { id: 'appointments', label: 'Visits' },
  { id: 'records', label: 'Records' },
  { id: 'more', label: 'More' }
 ],
 fr: [
  { id: 'home', label: 'Accueil' },
  { id: 'appointments', label: 'Visites' },
  { id: 'records', label: 'Dossiers' },
  { id: 'more', label: 'Plus' }
 ]
};

/** Decides what is on screen: the locked shell until a verified sign-in, the portal screens after. Content is covered while backgrounded. */
export default function Root() {
 const [controller] = useState(() => createController('patient', configureOfflineRuntime));
 const snap = useSnapshot(controller);
 const [locale, setLocale] = useState<Locale>('en');
 const [activeTab, setActiveTab] = useState<PatientTab>('home');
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
 // M18 does not need an offline device: a signed-in patient without one still reaches the portal, whose server decides what may be shown.
 const portalReady = snap.status === 'READY' || (snap.status === 'NOT_ENROLLED' && snap.userId !== null);
 if (!portalReady || !foreground) return <App initialLocale={locale} onLocale={setLocale} gate={l => <SessionCard controller={controller} locale={l} />} />;
 return <SafeAreaProvider><SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={s.safe}><StatusBar barStyle="dark-content" backgroundColor={colors.surface} />
  <View style={s.header}>
   <View>
    <Text style={s.brand}>Medicuria</Text>
    <Text style={s.context} numberOfLines={1}>{locale === 'fr' ? 'Portail patient' : 'Patient portal'}</Text>
   </View>
   <Chips items={[{ id: 'en', label: 'EN' }, { id: 'fr', label: 'FR' }]} active={locale} onSelect={setLocale} />
  </View>
  <ScrollView style={s.scroller} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
   {activeTab === 'more' ? <SessionCard controller={controller} locale={locale} /> : null}
   <PatientHome
    controller={controller}
    locale={locale}
    activeTab={activeTab}
    moreSlot={<OfflinePanel locale={locale} />}
   />
  </ScrollView>
  <BottomNav
   items={PATIENT_TABS[locale]}
   active={activeTab}
   onSelect={setActiveTab}
   accessibilityLabel={locale === 'fr' ? 'Navigation principale du portail patient' : 'Patient portal main navigation'}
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

