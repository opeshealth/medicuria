/** Women followed for a pregnancy, from the same list as the drawn antenatal page. A consultation is started only for a woman who waits in the queue. */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, ScrollView, useWindowDimensions, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, ListRow, RowAction, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { getDoctorQueue, startConsultation } from '../../src/staff/api';
import type { QueueEntry } from '../../src/staff/types';
import { useT } from '../../src/i18n/doctor';
import { acuityWord } from '../../src/staff/AcuityBadge';
import { followedRefusal, followedWomen, waitingPlace, type Followed } from '../../src/drawn/wire/doctor/maternity';

const WORDS = {
  en: { subtitle: 'Women followed for a pregnancy', empty: 'No woman is followed for a pregnancy now.', last: 'Last visit', noVisit: 'No visit yet', alert: 'Last visit outside the safe range' },
  fr: { subtitle: 'Femmes suivies pour une grossesse', empty: 'Aucune femme n’est suivie pour une grossesse.', last: 'Dernière visite', noVisit: 'Aucune visite', alert: 'Dernière visite hors des limites' },
};

export default function Antenatal() {
  const t = useT();
  const a = t.antenatal;
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, highContrast, speak, readAloud, haptic, language } = useA11y();
  const w = WORDS[language];
  const [women, setWomen] = useState<Followed[]>([]);
  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setWomen(await followedWomen({ lang: language, desk: 'obstetrician', userId: '' }));
      setError(null);
    } catch (e) {
      setError(followedRefusal(e, language) ?? t.loadError);
    } finally {
      setLoading(false);
    }
  }, [t.loadError, language]);
  // Without the queue the women are still shown; only “Start consult” is missing.
  const loadQueue = useCallback(async () => {
    try { setQueue((await getDoctorQueue()).entries ?? []); } catch { setQueue([]); }
  }, []);

  // The queue moves all the time. The visits are one read for each woman, so they are read again every five minutes only.
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const h = setInterval(load, 300_000); return () => clearInterval(h); }, [load]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadQueue(); const h = setInterval(loadQueue, 30_000); return () => clearInterval(h); }, [loadQueue]);

  const notRecorded = language === 'fr' ? 'Non renseigné' : 'Not recorded';
  const dangerOf = (p: Followed) => [p.alert ? w.alert : '', p.risk].filter(Boolean).join(' · ');
  const lastOf = (p: Followed) => (p.lastVisit === null ? '' : p.lastVisit ? `${w.last} ${p.lastVisit}` : w.noVisit);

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
          <AppText variant="secondary">{w.subtitle}</AppText>
        </View>
        {error ? <StateView kind="error" message={error} onRetry={load} /> : null}
        {loading && women.length === 0 ? <StateView kind="loading" message={t.loading} /> : null}
        {!loading && !error && women.length === 0 ? <StateView kind="empty" message={w.empty} /> : null}
        <View style={{ gap: space(3) }}>
          {women.map((p) => {
            const e = waitingPlace(queue, p.patientId);
            return (
              <ListRow key={p.id} title={p.name} subtitle={[e && `${e.ticket} · ${acuityWord(e.acuity)}`, lastOf(p)].filter(Boolean).join(' · ')}
                values={[
                  { label: a.gestation, value: p.weeks === null ? notRecorded : `${p.weeks} ${a.weeks}` },
                  ...(p.nextVisit ? [{ label: a.nextVisit, value: p.nextVisit }] : []),
                  { label: a.dangerSigns, value: dangerOf(p) || notRecorded, tone: dangerOf(p) ? 'danger' : 'warning' },
                ]}
                actions={e ? <RowAction label={a.startConsult} icon="stethoscope" tone="primary" accessibilityLabel={`${a.startConsult} ${e.ticket}`}
                  disabled={busyId !== null} onPress={() => start(e)} /> : undefined} />
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
