import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Locale, MobileController } from '../src/index';
import { apiCall } from '../src/enrollment';
import { useSnapshot } from './SessionCard';
import { Btn, Card, Chips, Note, P, Row, colors } from './kit';

export type PatientTab = 'home' | 'appointments' | 'records' | 'more';

interface ProxyGrant {
  grantId: string;
  patientId: string;
  patientName?: string;
  relationship?: string;
  status: string;
}

interface AppointmentSummary {
  appointmentId: string;
  startsAt: string;
  department?: string;
  clinician?: string;
  status: string;
}

interface RecordSummary {
  id: string;
  title: string;
  recordedAt?: string;
  category?: string;
  summary?: string;
}

const COPY = {
  en: {
    homeTitle: 'Personal health overview',
    actingFor: 'Active record scope',
    selfRecord: 'My own health record',
    proxyTitle: 'Authorized family & proxy access',
    noProxy: 'No active proxy grants are linked to this account.',
    switchSelf: 'Switch to my record',
    appointmentsTitle: 'Appointments & booking slots',
    appointmentsSub: 'Review confirmed visits or request a hospital clinic window.',
    noAppointments: 'No upcoming appointments loaded from the connected facility.',
    windowPreference: 'Preferred appointment window',
    tomorrow: 'Tomorrow',
    week: 'Next 7 days',
    month: 'Next 30 days',
    refresh: 'Refresh',
    recordsTitle: 'Clinical record summary',
    recordsSub: 'Verified summaries, diagnostic reports, and prescriptions.',
    noRecords: 'No released clinical records are available yet.',
    moreTitle: 'Privacy & portal preferences',
    privacyNote: 'Your health record is hidden immediately whenever you switch apps or lock your screen.',
    account: 'Portal account',
    facility: 'Connected facility'
  },
  fr: {
    homeTitle: 'Vue d’ensemble santé',
    actingFor: 'Dossier consulté',
    selfRecord: 'Mon propre dossier médical',
    proxyTitle: 'Accès famille et mandats autorisés',
    noProxy: 'Aucun mandat de représentation actif n’est associé à ce compte.',
    switchSelf: 'Revenir à mon dossier',
    appointmentsTitle: 'Rendez-vous et créneaux',
    appointmentsSub: 'Consultez vos visites confirmées ou choisissez une fenêtre souhaitée.',
    noAppointments: 'Aucun rendez-vous à venir chargé depuis l’établissement connecté.',
    windowPreference: 'Fenêtre souhaitée',
    tomorrow: 'Demain',
    week: '7 prochains jours',
    month: '30 prochains jours',
    refresh: 'Actualiser',
    recordsTitle: 'Synthèse du dossier clinique',
    recordsSub: 'Comptes rendus vérifiés, résultats d’examens et ordonnances.',
    noRecords: 'Aucun document clinique publié n’est encore disponible.',
    moreTitle: 'Confidentialité et préférences du portail',
    privacyNote: 'Votre dossier médical est immédiatement masqué dès que vous quittez l’application ou verrouillez l’écran.',
    account: 'Compte portail',
    facility: 'Établissement connecté'
  }
} as const;

export function PatientHome({
  controller,
  locale,
  activeTab = 'home',
  moreSlot
}: {
  controller: MobileController;
  locale: Locale;
  activeTab?: PatientTab;
  moreSlot?: React.ReactNode;
}) {
  const snap = useSnapshot(controller);
  const t = COPY[locale];
  const [proxies, setProxies] = useState<ProxyGrant[]>([]);
  const [activeProxy, setActiveProxy] = useState<string>('self');
  const [appointments, setAppointments] = useState<AppointmentSummary[]>([]);
  const [records, setRecords] = useState<RecordSummary[]>([]);
  const [windowPreset, setWindowPreset] = useState<'tomorrow' | 'week' | 'month'>('week');
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const api = controller.portalApi();
    if (!api) return;
    let live = true;
    void apiCall<{ items: ProxyGrant[] }>(api, 'GET', '/proxy/grants').then(r => {
      if (live && r.ok && Array.isArray(r.value.items)) setProxies(r.value.items);
    });
    const scopeQuery = activeProxy === 'self' ? '' : `?patientId=${encodeURIComponent(activeProxy)}`;
    void apiCall<{ items: AppointmentSummary[] }>(api, 'GET', `/appointments${scopeQuery}`).then(r => {
      if (live && r.ok && Array.isArray(r.value.items)) setAppointments(r.value.items);
    });
    void apiCall<{ items: RecordSummary[] }>(api, 'GET', `/records${scopeQuery}`).then(r => {
      if (live && r.ok && Array.isArray(r.value.items)) setRecords(r.value.items);
    });
    return () => { live = false; };
  }, [controller, activeProxy, refreshTick]);

  const activeGrant = proxies.find(p => p.patientId === activeProxy);
  const scopeLabel = activeGrant
    ? `${activeGrant.patientName ?? activeGrant.patientId}${activeGrant.relationship ? ` (${activeGrant.relationship})` : ''}`
    : t.selfRecord;

  if (activeTab === 'appointments') {
    return (
      <Card title={t.appointmentsTitle} subtitle={t.appointmentsSub}>
        <Row label={t.actingFor} value={scopeLabel} />
        <Text style={s.sectionLabel}>{t.windowPreference}</Text>
        <Chips
          items={[
            { id: 'tomorrow', label: t.tomorrow },
            { id: 'week', label: t.week },
            { id: 'month', label: t.month }
          ]}
          active={windowPreset}
          onSelect={setWindowPreset}
        />
        {!appointments.length ? (
          <Note>{t.noAppointments}</Note>
        ) : (
          appointments.map(appt => (
            <View key={appt.appointmentId} style={s.itemBox}>
              <Text style={s.itemTitle}>{appt.department ?? appt.appointmentId}</Text>
              <Text style={s.itemMeta}>{new Date(appt.startsAt).toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB')} · {appt.status}</Text>
              {appt.clinician ? <Text style={s.itemMeta}>{appt.clinician}</Text> : null}
            </View>
          ))
        )}
        <Btn secondary label={t.refresh} onPress={() => setRefreshTick(n => n + 1)} />
      </Card>
    );
  }

  if (activeTab === 'records') {
    return (
      <Card title={t.recordsTitle} subtitle={t.recordsSub}>
        <Row label={t.actingFor} value={scopeLabel} />
        {!records.length ? (
          <Note>{t.noRecords}</Note>
        ) : (
          records.map(rec => (
            <View key={rec.id} style={s.itemBox}>
              <Text style={s.itemTitle}>{rec.title}</Text>
              {rec.category || rec.recordedAt ? (
                <Text style={s.itemMeta}>
                  {[rec.category, rec.recordedAt ? new Date(rec.recordedAt).toLocaleDateString(locale === 'fr' ? 'fr-FR' : 'en-GB') : null]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              ) : null}
              {rec.summary ? <P>{rec.summary}</P> : null}
            </View>
          ))
        )}
        <Btn secondary label={t.refresh} onPress={() => setRefreshTick(n => n + 1)} />
      </Card>
    );
  }

  if (activeTab === 'more') {
    return (
      <>
        <Card title={t.moreTitle}>
          <Row label={t.account} value={snap.displayName ?? snap.userId ?? '—'} />
          <Row label={t.facility} value={snap.facilityName ?? snap.scope ?? '—'} />
          <Row label={t.actingFor} value={scopeLabel} />
          <Note>{t.privacyNote}</Note>
        </Card>
        {moreSlot}
      </>
    );
  }

  return (
    <>
      <Card title={t.homeTitle}>
        <Row label={t.actingFor} value={scopeLabel} />
        <Row label={t.facility} value={snap.facilityName ?? snap.scope ?? '—'} />
      </Card>
      <Card title={t.proxyTitle}>
        {!proxies.length ? (
          <P muted>{t.noProxy}</P>
        ) : (
          <View style={s.proxyList}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ selected: activeProxy === 'self' }}
              onPress={() => setActiveProxy('self')}
              style={[s.proxyBtn, activeProxy === 'self' && s.proxyBtnActive]}
            >
              <Text style={[s.proxyBtnText, activeProxy === 'self' && s.proxyBtnTextActive]}>{t.switchSelf}</Text>
            </Pressable>
            {proxies.map(grant => {
              const selected = activeProxy === grant.patientId;
              return (
                <Pressable
                  key={grant.grantId}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  onPress={() => setActiveProxy(grant.patientId)}
                  style={[s.proxyBtn, selected && s.proxyBtnActive]}
                >
                  <Text style={[s.proxyBtnText, selected && s.proxyBtnTextActive]}>
                    {grant.patientName ?? grant.patientId}{grant.relationship ? ` · ${grant.relationship}` : ''}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </Card>
    </>
  );
}

const s = StyleSheet.create({
  sectionLabel: { fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 10 },
  itemBox: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    padding: 12,
    marginTop: 10,
    backgroundColor: colors.canvas
  },
  itemTitle: { fontSize: 15, fontWeight: '700', color: colors.navy },
  itemMeta: { fontSize: 13, color: colors.muted, marginTop: 2 },
  proxyList: { gap: 8, marginTop: 8 },
  proxyBtn: {
    minHeight: 48,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.control,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
    justifyContent: 'center'
  },
  proxyBtnActive: {
    backgroundColor: colors.navy,
    borderColor: colors.navy
  },
  proxyBtnText: { fontSize: 14, fontWeight: '600', color: colors.text },
  proxyBtnTextActive: { color: colors.surface }
});
