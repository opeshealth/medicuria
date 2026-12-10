import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View , AccessibilityInfo } from 'react-native';
import { router } from 'expo-router';
import { AppText, Button, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { getDoctorQueue, startConsultation } from '../../src/staff/api';
import type { QueueEntry } from '../../src/staff/types';
import { useT } from '../../src/i18n/g8';
import { acuityWord } from '../../src/staff/AcuityBadge';

export default function Antenatal() {
  const t = useT();
  const a = t.antenatal;
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, highContrast, textScale, speak, readAloud, haptic } = useA11y();
  const [entries, setEntries] = useState<QueueEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getDoctorQueue();
      const anc = (data.entries ?? []).filter((e) => e.visit_type?.code === 'antenatal');
      setEntries(anc);
      setError(null);
    } catch {
      setError(t.loadError);
    } finally {
      setLoading(false);
    }
  }, [t.loadError]);

// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const h = setInterval(load, 30_000); return () => clearInterval(h); }, [load]);

  function gestationOf(e: QueueEntry): string {
    const row = e.answers.find((x) => /weeks pregnant/i.test(x.question) || /gestation/i.test(x.question));
    return row ? row.answer : '—';
  }
  function dangerOf(e: QueueEntry): string {
    const row = e.answers.find((x) => /danger/i.test(x.question) || /Do you have any/i.test(x.question));
    const ans = row?.answer?.trim();
    if (!ans || /^none$/i.test(ans)) return a.none;
    return ans;
  }

  async function start(e: QueueEntry) {
    setBusyId(e.id);
    try {
      await startConsultation(e.id);
      const msg = `${a.startConsult}: ${e.ticket}.`;
      AccessibilityInfo.announceForAccessibility(msg);
      haptic('moved');
      if (readAloud) speak(msg);
      router.push({ pathname: '/(staff)/consult/[id]', params: { id: String(e.id) } } as never);
    } catch {
      setError(t.error);
    } finally {
      setBusyId(null);
    }
  }

  const line = highContrast ? '#000000' : palette.silverMist;

  return (
    <View style={{ flex: 1, backgroundColor: highContrast ? palette.white : palette.glacier }}>
      <Watermark size={tablet ? 560 : 280} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: tablet ? 28 : 20, paddingVertical: tablet ? 26 : 20, gap: space(4) }}>
        <View>
          <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 26 * textScale, lineHeight: 34 * textScale }}>{a.title}</AppText>
          <AppText color={palette.slate} style={{ fontSize: 15 * textScale }}>{a.subtitle}</AppText>
        </View>
        {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
        {loading && entries.length === 0 ? <AppText>{t.loading}</AppText> : null}
        {!loading && entries.length === 0 ? <AppText>{a.empty}</AppText> : null}
        <View style={{ gap: space(3) }}>
          {entries.map((e) => (
            <View key={e.id} style={[styles.card, { borderColor: line, backgroundColor: palette.white }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <AppText weight="bold" style={{ fontSize: 18 * textScale }}>{e.patient_name}</AppText>
                <AppText color={palette.techBlue} style={{ fontFamily: 'monospace', fontSize: 14 * textScale }}>{e.ticket}</AppText>
              </View>
              <AppText variant="secondary" color={palette.slate}>{acuityWord(e.acuity)}</AppText>
              <View style={styles.row}>
                <AppText variant="secondary" weight="semibold">{a.gestation}:</AppText>
                <AppText>{gestationOf(e)} {a.weeks}</AppText>
              </View>
              <View style={styles.row}>
                <AppText variant="secondary" weight="semibold">{a.nextVisit}:</AppText>
                <AppText>—</AppText>
              </View>
              <View style={styles.row}>
                <AppText variant="secondary" weight="semibold">{a.dangerSigns}:</AppText>
                <AppText>{dangerOf(e)}</AppText>
              </View>
              <Button
                label={a.startConsult}
                accessibilityLabel={`${a.startConsult} ${e.ticket}`}
                loading={busyId === e.id}
                disabled={busyId !== null}
                onPress={() => start(e)}
              />
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 16, padding: space(4), gap: space(2) },
  row: { flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' },
});