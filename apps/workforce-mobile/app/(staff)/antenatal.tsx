/** Antenatal queue on the phone. */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, ScrollView, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, ListRow, RowAction, StateView, Watermark } from '../../src/components';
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
  const { palette, highContrast, speak, readAloud, haptic, language } = useA11y();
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

  const notRecorded = language === 'fr' ? 'Non renseigné' : 'Not recorded';
  function gestationOf(e: QueueEntry): string {
    const row = e.answers.find((x) => /weeks pregnant/i.test(x.question) || /gestation/i.test(x.question));
    return row?.answer?.trim() ? `${row.answer.trim()} ${a.weeks}` : notRecorded;
  }
  function dangerOf(e: QueueEntry): string {
    const row = e.answers.find((x) => /danger/i.test(x.question) || /Do you have any/i.test(x.question));
    const ans = row?.answer?.trim();
    if (!ans) return notRecorded;
    if (/^(none|aucun)$/i.test(ans)) return a.none;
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

  return (
    <View style={{ flex: 1, backgroundColor: highContrast ? palette.white : palette.glacier }}>
      <Watermark size={tablet ? 560 : 280} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: tablet ? 28 : 20, paddingVertical: tablet ? 26 : 20, gap: space(4) }}>
        <View>
          <AppText variant="title" accessibilityRole="header">{a.title}</AppText>
          <AppText variant="secondary">{a.subtitle}</AppText>
        </View>
        {error ? <StateView kind="error" message={error} onRetry={load} /> : null}
        {loading && entries.length === 0 ? <StateView kind="loading" message={t.loading} /> : null}
        {!loading && !error && entries.length === 0 ? <StateView kind="empty" message={a.empty} /> : null}
        <View style={{ gap: space(3) }}>
          {entries.map((e) => (
            <ListRow key={e.id} title={e.patient_name} subtitle={`${e.ticket} · ${acuityWord(e.acuity)}`}
              values={[
                { label: a.gestation, value: gestationOf(e) },
                { label: a.nextVisit, value: '—' },
                { label: a.dangerSigns, value: dangerOf(e), tone: dangerOf(e) === a.none ? 'normal' : dangerOf(e) === notRecorded ? 'warning' : 'danger' },
              ]}
              actions={<RowAction label={a.startConsult} icon="stethoscope" tone="primary" accessibilityLabel={`${a.startConsult} ${e.ticket}`}
                disabled={busyId !== null} onPress={() => start(e)} />} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}
