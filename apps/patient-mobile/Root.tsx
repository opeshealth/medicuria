import React, { useEffect, useMemo, useState } from 'react';
import { AppState, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import App from './App';
import AsyncStorage from '@react-native-async-storage/async-storage';
import OfflinePanel, { OfflineStatusLine, configureOfflineRuntime } from './OfflinePanel';
import { createController } from './nativeOffline';
import { SessionCard, useSnapshot } from '../../packages/mobile-runtime/ui/SessionCard';
import { PatientHome } from '../../packages/mobile-runtime/ui/PatientHome';
import type { PatientTab } from '../../packages/mobile-runtime/ui/PatientHome';
import { useSavedLocale } from '../../packages/mobile-runtime/ui/locale';
import { BottomNav, Chips, colors } from '../../packages/mobile-runtime/ui/kit';
import type { Locale } from '../../packages/mobile-runtime/src/index';
import { DisplayProvider } from './ported/ui';
import { PatientDashboard, PortedMoreMenu, PortedScreenView, SignInHero } from './ported/screens';
import type { PortedScreen } from './ported/screens';

const PATIENT_TABS: Record<Locale, readonly { id: PatientTab; label: string }[]> = {
 en: [
  { id: 'home', label: 'Home' },
  { id: 'appointments', label: 'Visits' },
  { id: 'messages', label: 'Messages' },
  { id: 'records', label: 'Records' },
  { id: 'more', label: 'More' }
 ],
 fr: [
  { id: 'home', label: 'Accueil' },
  { id: 'appointments', label: 'Visites' },
  { id: 'messages', label: 'Messages' },
  { id: 'records', label: 'Documents' },
  { id: 'more', label: 'Plus' }
 ]
};

/** Decides what is on screen: the locked shell until a verified sign-in, the portal screens after. Content is covered while backgrounded. */
export default function Root() {
 const [controller] = useState(() => createController('patient', configureOfflineRuntime));
 const snap = useSnapshot(controller);
 const [locale, setLocale] = useSavedLocale(AsyncStorage, 'patient');
 const [activeTab, setActiveTab] = useState<PatientTab>('home');
 // A screen moved from the parked staff-app patient screens, opened over the tabs; null shows the tab.
 const [screen, setScreen] = useState<PortedScreen | null>(null);
 const portal = useMemo(() => controller.portal(), [controller]);
 const [foreground, setForeground] = useState(AppState.currentState === 'active');
 useEffect(() => {
  const sub = AppState.addEventListener('change', state => {
   const active = state === 'active';
   setForeground(active);
   void (active ? controller.foreground() : controller.background());
  });
  return () => sub.remove();
 }, [controller]);
 // Signing out or locking closes any opened screen.
 useEffect(() => { if (snap.userId === null) setScreen(null); }, [snap.userId]);
 useEffect(() => {
  if (!snap.expiresAt) return;
  const t = setTimeout(() => { void controller.expire(); }, Math.max(0, snap.expiresAt - Date.now()));
  return () => clearTimeout(t);
 }, [controller, snap.expiresAt]);
 // M18 does not need an offline device: a signed-in patient without one still reaches the portal, whose server decides what may be shown.
 const portalReady = snap.status === 'READY' || (snap.status === 'NOT_ENROLLED' && snap.userId !== null);
 if (!portalReady || !foreground) return <App initialLocale={locale} onLocale={setLocale} gate={l => <><SignInHero locale={l} /><SessionCard controller={controller} locale={l} /></>} />;
 return <DisplayProvider><SafeAreaProvider><SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={s.safe}><StatusBar barStyle="dark-content" backgroundColor={colors.surface} />
  <View style={s.header}>
   <View>
    <Text style={s.brand}>Medicuria</Text>
    <Text style={s.context}>{locale === 'fr' ? 'Portail patient' : 'Patient portal'}</Text>
    {snap.status === 'READY' ? <OfflineStatusLine locale={locale} /> : null}
   </View>
   <Chips items={[{ id: 'en', label: 'EN' }, { id: 'fr', label: 'FR' }]} active={locale} onSelect={setLocale} />
  </View>
  <ScrollView style={s.scroller} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
   {screen ? <PortedScreenView screen={screen} portal={portal} locale={locale} go={setScreen} /> : <>
    {activeTab === 'home' ? <PatientDashboard portal={portal} locale={locale} go={setScreen} openTab={setActiveTab} /> : null}
    {activeTab === 'more' ? <SessionCard controller={controller} locale={locale} /> : null}
    {activeTab === 'more' ? <PortedMoreMenu locale={locale} go={setScreen} /> : null}
    <PatientHome
     controller={controller}
     locale={locale}
     activeTab={activeTab}
     moreSlot={snap.status === 'READY' ? <OfflinePanel locale={locale} /> : null}
    />
   </>}
  </ScrollView>
  <BottomNav
   items={PATIENT_TABS[locale]}
   active={activeTab}
   onSelect={tab => { setScreen(null); setActiveTab(tab); }}
   accessibilityLabel={locale === 'fr' ? 'Navigation principale du portail patient' : 'Patient portal main navigation'}
  />
 </SafeAreaView></SafeAreaProvider></DisplayProvider>;
}
const s = StyleSheet.create({
 safe: { flex: 1, backgroundColor: colors.canvas },
 scroller: { flex: 1 },
 header: { backgroundColor: colors.surface, paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 8, minHeight: 64, justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border },
 brand: { fontSize: 20, fontWeight: '700', color: colors.navy },
 context: { fontSize: 14, lineHeight: 20, color: colors.muted },
 content: { padding: 16, paddingBottom: 24 }
});

