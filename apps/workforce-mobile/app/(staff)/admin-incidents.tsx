/** Incident history (admin): past mass-casualty incidents; tap opens the live board screen. */
import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { KMessage, KScreen, useKit, usePoll } from '../../src/g7/kit';
import { getIncidentHistory, type IncidentRow } from '../../src/g8/adminApi';
import { mono } from '../../src/g2/design';

const S = {
  en: {
    eyebrow: 'Emergency', title: 'Incident history', active: 'ACTIVE', stoodDown: 'Stood down',
    expected: (n: number) => `${n} casualties expected`, empty: 'No incidents recorded yet.',
    error: 'Could not load incidents.', loading: 'Loading…', open: 'Open incident board',
  },
  fr: {
    eyebrow: 'Urgence', title: 'Historique des afflux', active: 'EN COURS', stoodDown: 'Levé',
    expected: (n: number) => `${n} victimes attendues`, empty: 'Aucun afflux enregistré.',
    error: 'Impossible de charger les afflux.', loading: 'Chargement…', open: 'Ouvrir le tableau',
  },
};

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function AdminIncidents() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(true);
  const router = useRouter();
  const [rows, setRows] = useState<IncidentRow[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try { setRows(await getIncidentHistory()); setError(false); } catch { setError(true); }
  }, []);
  usePoll(load, 60_000);

  return (
    <KScreen dark label={s.title}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
        <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 200 }}>
          <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: 13 }}>{s.eyebrow}</AppText>
          <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: 26 }}>{s.title}</AppText>
        </View>
      </View>

      {error ? <KMessage k={k} text={s.error} error /> : null}
      {!rows && !error ? <AppText color={k.muted}>{s.loading}</AppText> : null}
      {rows?.length === 0 ? <AppText color={k.muted}>{s.empty}</AppText> : null}

      <View style={{ gap: space(2) }}>
        {(rows ?? []).map((inc) => {
          const active = inc.status === 'active';
          return (
            <Pressable key={String(inc.id)} accessibilityRole="button"
              accessibilityLabel={`${inc.name}, ${active ? s.active : s.stoodDown}, ${s.open}`}
              onPress={() => router.push({ pathname: '/(staff)/admin-incident', params: { id: String(inc.id) } } as never)}
              style={({ pressed }) => [
                { borderRadius: 18, padding: space(3.5), gap: 4, backgroundColor: k.hc ? '#FFFFFF' : active ? k.p.imperial : k.p.clinicalNavy, borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? '#000000' : active ? k.p.danger : k.p.imperial, opacity: pressed ? 0.8 : 1 },
              ]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
                <View accessible accessibilityLabel={active ? s.active : s.stoodDown}
                  style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: k.hc ? '#000000' : active ? k.p.danger : k.p.slate }}>
                  <AppText variant="caption" weight="bold" color={k.hc ? '#000000' : '#FFFFFF'}>{active ? s.active : s.stoodDown}</AppText>
                </View>
                <AppText variant="caption" color={k.soft} style={{ fontFamily: mono }}>{inc.reference}</AppText>
              </View>
              <AppText variant="headline" weight="bold" color={k.text}>{inc.name}</AppText>
              <AppText variant="secondary" color={k.soft}>
                {when(inc.declared_at)}{inc.location ? ` · ${inc.location}` : ''}{inc.expected_casualties ? ` · ${s.expected(inc.expected_casualties)}` : ''}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </KScreen>
  );
}
