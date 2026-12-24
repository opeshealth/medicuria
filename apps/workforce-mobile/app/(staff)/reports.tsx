/**
 * My performance (Reports & analytics): every staff role sees its own day,
 * week, month and year numbers — doctor consultations, nurse vitals, lab
 * tests verified, pharmacy dispensations, cashier payments, gate passes,
 * admin facility totals — with one clean bar chart for the period.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText, Button, Icon, Screen, Watermark } from '../../src/components';
import type { IconName } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';
import { getPerformance, type Performance, type Period } from '../../src/profile/api';
import { money } from '../../src/console/api';
import { hospitalHour, hospitalToday, showAs } from '../../src/drawn/wire/util';

const S = {
  en: {
    eyebrow: 'Reports & analytics', title: 'My performance', roleWord: 'Role',
    periods: { day: 'Day', week: 'Week', month: 'Month', year: 'Year' } as Record<Period, string>,
    loadError: 'Could not load your numbers. Trying again later.', empty: 'Nothing recorded in this period.',
    kpis: {
      consultations: ['Consultations', 'Consultations'],
      patients: ['Patients seen', 'Patients vus'],
      visits: ['Patients received', 'Patients reçus'],
      collected_minor: ['Collected', 'Encaissé'],
      vitals: ['Vitals entered', 'Constantes saisies'],
      shifts: ['Shifts clocked', 'Gardes pointées'],
      verified: ['Tests verified', 'Tests vérifiés'],
      resulted: ['Results entered', 'Résultats saisis'],
      dispensed: ['Prescriptions dispensed', 'Prescriptions délivrées'],
      items: ['Items handed over', 'Articles remis'],
      payments: ['Payments taken', 'Paiements reçus'],
      passes: ['Passes issued', 'Passes émis'],
      checked_in: ['Visitors checked in', 'Visiteurs entrés'],
    } as Record<string, [string, string]>,
    icons: {
      consultations: 'book', patients: 'users', visits: 'users', collected_minor: 'cash', vitals: 'thermometer',
      shifts: 'calendar', verified: 'checkIn', resulted: 'flask', dispensed: 'pill', items: 'drop',
      payments: 'cash', passes: 'card', checked_in: 'door',
    } as Record<string, IconName>,
    seriesLabel: 'Activity over the period',
    barLabel: (label: string, v: number) => `${label}: ${v}`,
    refresh: 'Refresh', roleNames: {
      admin: 'Facility overview', doctor: 'Doctor', nurse: 'Nurse', ward_nurse: 'Ward / attending nurse', lab: 'Laboratory',
      pharmacist: 'Pharmacy', cashier: 'Cashier', security: 'Gate / security',
      radiologist: 'Radiology', sonographer: 'Echography',
      pediatrician: 'Pediatrics', obstetrician: 'Antenatal / Obstetrics',
    } as Record<string, string>,
  },
  fr: {
    eyebrow: 'Rapports et analyses', title: 'Ma performance', roleWord: 'Rôle',
    periods: { day: 'Jour', week: 'Semaine', month: 'Mois', year: 'Année' } as Record<Period, string>,
    loadError: 'Impossible de charger vos chiffres. Nouvelle tentative plus tard.', empty: 'Rien d’enregistré sur cette période.',
    kpis: {
      consultations: ['Consultations', 'Consultations'],
      patients: ['Patients vus', 'Patients vus'],
      visits: ['Patients reçus', 'Patients reçus'],
      collected_minor: ['Encaissé', 'Encaissé'],
      vitals: ['Constantes saisies', 'Constantes saisies'],
      shifts: ['Gardes pointées', 'Gardes pointées'],
      verified: ['Tests vérifiés', 'Tests vérifiés'],
      resulted: ['Résultats saisis', 'Résultats saisis'],
      dispensed: ['Prescriptions délivrées', 'Prescriptions délivrées'],
      items: ['Articles remis', 'Articles remis'],
      payments: ['Paiements reçus', 'Paiements reçus'],
      passes: ['Passes émis', 'Passes émis'],
      checked_in: ['Visiteurs entrés', 'Visiteurs entrés'],
    } as Record<string, [string, string]>,
    icons: {
      consultations: 'book', patients: 'users', visits: 'users', collected_minor: 'cash', vitals: 'thermometer',
      shifts: 'calendar', verified: 'checkIn', resulted: 'flask', dispensed: 'pill', items: 'drop',
      payments: 'cash', passes: 'card', checked_in: 'door',
    } as Record<string, IconName>,
    seriesLabel: 'Activité sur la période',
    barLabel: (label: string, v: number) => `${label} : ${v}`,
    refresh: 'Actualiser', roleNames: {
      admin: 'Vue de l’établissement', doctor: 'Médecin', nurse: 'Infirmier(ère)', ward_nurse: 'Infirmier(ère) de service', lab: 'Laboratoire',
      pharmacist: 'Pharmacie', cashier: 'Caisse', security: 'Entrée / sécurité',
      radiologist: 'Radiologie', sonographer: 'Échographie',
      pediatrician: 'Pédiatrie', obstetrician: 'Anténatal / Obstétrique',
    } as Record<string, string>,
  },
};

const PERIODS: Period[] = ['day', 'week', 'month', 'year'];

function bucketLabel(iso: string, period: Period, lang: 'en' | 'fr'): string {
  if (period === 'day') return `${String(hospitalHour(iso)).padStart(2, '0')}:00`;
  if (period === 'week') return showAs(iso, { weekday: 'short' }, lang);
  if (period === 'month') return String(Number(hospitalToday(new Date(iso)).slice(8)));
  return showAs(iso, { month: 'short' }, lang);
}

export default function Reports() {
  const { palette, language, highContrast, textScale, haptic } = useA11y();
  const s = S[language] ?? S.en;
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [period, setPeriod] = useState<Period>('day');
  const [data, setData] = useState<Performance | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (p: Period) => {
    setLoading(true);
    try {
      setData(await getPerformance(p));
      setError(null);
    } catch {
      setError(s.loadError);
    } finally {
      setLoading(false);
    }
  }, [s.loadError]);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load(period);
  }, [period, load]);

  const max = Math.max(1, ...(data?.series.map((b) => b.value) ?? [1]));
  const moneyKpi = (k: { key: string; value: number }) => (k.key.endsWith('_minor') ? money(k.value) : String(k.value));

  return (
    <Screen padded={false} style={{ gap: 0 }}>
      <Watermark />
      <View style={[styles.hero, { backgroundColor: highContrast ? colors.ink : palette.clinicalNavy }]}>
        <AppText variant="caption" weight="semibold" color={highContrast ? colors.white : palette.iceCyan} style={styles.caps}>{s.eyebrow}</AppText>
        <AppText color={highContrast ? colors.white : palette.glacier} weight="bold" accessibilityRole="header"
          style={{ fontSize: typeScale.title * textScale, lineHeight: 30 * textScale }}>{s.title}</AppText>
        {data ? (
          <AppText variant="secondary" color={highContrast ? colors.white : palette.softSteel}>{s.roleNames[data.role] ?? data.role}</AppText>
        ) : null}
      </View>

      <View style={{ padding: space(4), paddingBottom: space(8), gap: space(3), width: '100%', maxWidth: tablet ? 860 : undefined, alignSelf: 'center' }}>
        {/* Period chips: day / week / month / year */}
        <View accessibilityRole="tablist" accessibilityLabel={s.title} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {PERIODS.map((p) => {
            const on = period === p;
            return (
              <Pressable
                key={p}
                accessibilityRole="tab"
                accessibilityLabel={s.periods[p]}
                accessibilityState={{ selected: on }}
                onPress={() => { haptic('tap'); setPeriod(p); }}
                style={{
                  minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3.5), borderRadius: 22,
                  borderWidth: on || highContrast ? 2 : 1,
                  borderColor: highContrast ? colors.ink : on ? palette.techBlue : palette.silverMist,
                  backgroundColor: on && !highContrast ? palette.techBlue : palette.white,
                }}
              >
                <AppText weight={on ? 'bold' : 'regular'} color={highContrast ? colors.ink : on ? colors.white : palette.clinicalNavy}>{s.periods[p]}</AppText>
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={s.refresh}
            onPress={() => load(period)}
            hitSlop={6}
            style={{ width: minTarget, height: minTarget, borderRadius: 16, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? colors.ink : palette.silverMist, backgroundColor: palette.white, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="refresh" size={20} color={highContrast ? colors.ink : palette.techBlue} />
          </Pressable>
        </View>

        {error ? <AppText color={palette.danger} accessibilityRole="alert">{error}</AppText> : null}
        {loading && !data ? (
          <View style={{ padding: space(6), alignItems: 'center' }}>
            <ActivityIndicator color={palette.techBlue} />
          </View>
        ) : null}

        {data ? (
          <>
            {/* KPI cards */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2.5) }}>
              {data.kpis.map((k) => {
                const label = (s.kpis[k.key] ?? [k.key, k.key])[language === 'fr' ? 1 : 0];
                const icon = s.icons[k.key] ?? 'award';
                return (
                  <View
                    key={k.key}
                    accessible
                    accessibilityLabel={`${label}: ${moneyKpi(k)}`}
                    style={[styles.kpi, {
                      flexBasis: tablet ? '30%' : '46%',
                      backgroundColor: palette.white,
                      borderColor: highContrast ? colors.ink : palette.silverMist,
                    }]}
                  >
                    <View style={[styles.kpiIcon, { backgroundColor: highContrast ? colors.ink : palette.primaryBg }]}>
                      <Icon name={icon} size={20} color={highContrast ? colors.white : palette.techBlue} />
                    </View>
                    <AppText variant="caption" weight="semibold" color={palette.slate}>{label}</AppText>
                    <AppText weight="bold" style={{ fontSize: typeScale.title * textScale, lineHeight: 32 * textScale }} color={highContrast ? colors.ink : palette.clinicalNavy}>
                      {moneyKpi(k)}
                    </AppText>
                  </View>
                );
              })}
            </View>

            {/* Bar chart of the period */}
            <View style={[styles.chartCard, { backgroundColor: palette.white, borderColor: highContrast ? colors.ink : palette.silverMist }]}>
              <AppText variant="caption" weight="bold" color={palette.slate} accessibilityRole="header" style={styles.caps}>{s.seriesLabel}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space(1), minHeight: 160 }}>
                {data.series.map((b) => {
                  const h = Math.round((b.value / max) * 120) + (b.value ? 6 : 3);
                  const label = bucketLabel(b.from, data.period, language);
                  return (
                    <View
                      key={b.from}
                      accessible
                      accessibilityLabel={s.barLabel(label, b.value)}
                      style={{ flex: 1, alignItems: 'center', gap: 3 }}
                    >
                      {b.value ? <AppText variant="caption" weight="bold" color={palette.clinicalNavy}>{b.value}</AppText> : <View style={{ height: 12 }} />}
                      <View style={{ height: h, width: '100%', borderRadius: 6, backgroundColor: b.value ? (highContrast ? colors.ink : palette.techBlue) : highContrast ? colors.ink : palette.silverMist }} />
                      <AppText variant="caption" color={palette.slate} style={{ fontSize: typeScale.caption }} numberOfLines={1}>{label}</AppText>
                    </View>
                  );
                })}
              </View>
              {data.series.every((b) => !b.value) ? <AppText variant="secondary" color={palette.slate}>{s.empty}</AppText> : null}
            </View>

            <Button variant="secondary" label={s.refresh} onPress={() => load(period)} />
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: space(5), paddingTop: space(6), paddingBottom: space(5), gap: space(1.5) },
  caps: { letterSpacing: 1, textTransform: 'uppercase' },
  kpi: { borderWidth: 1, borderRadius: 18, padding: space(3.5), gap: 4, minWidth: 140, flexGrow: 1 },
  kpiIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  chartCard: { borderWidth: 1, borderRadius: 18, padding: space(4), gap: space(3) },
});
