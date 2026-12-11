/**
 * My results: the doctor's inbox of open critical laboratory results (acknowledge with read-back), expected laboratory results assigned
 * to me, and verified imaging reports I requested and have not yet acknowledged. Sections the person may not read say so instead of
 * looking empty; every acknowledgement is an explicit command.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Button, Card, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Chip, Field, SectionTitle, g8styles, useAnnounce } from '../../src/g8/ui';
import { P, useCan } from '../../src/medicuria/permissions';
import {
  acknowledgeCritical, acknowledgeImagingReport, assignedExpected, imagingResults, openCritical,
  type CriticalResult, type ExpectedResult, type ImagingResult,
} from '../../src/consult/results';
import { errorText, useConsultText, type ConsultText } from '../../src/consult/text';

type Part<T> = { kind: 'loading' } | { kind: 'ok'; items: T[] } | { kind: 'fail'; message: string };
const short = (id: string) => id.slice(0, 8).toUpperCase();
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

function PartState<T>({ p, empty }: { p: Part<T>; empty: string }) {
  const { palette } = useA11y();
  if (p.kind === 'loading') return null;
  if (p.kind === 'fail') return <AppText accessibilityRole="alert" color={palette.danger}>{p.message}</AppText>;
  return p.items.length ? null : <AppText>{empty}</AppText>;
}

function CriticalRow({ n, t, onDone }: { n: CriticalResult; t: ConsultText; onDone: () => void }) {
  const { palette } = useA11y();
  const announce = useAnnounce();
  const [readBack, setReadBack] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ack = async () => {
    setBusy(true); setErr(null);
    try { await acknowledgeCritical(n.notificationId, note); announce(t.acked); onDone(); } catch (e) { const m = errorText(e, t.lang); setErr(m); announce(m); } finally { setBusy(false); }
  };
  return (
    <View style={[g8styles.row, { borderColor: palette.danger, borderWidth: 2, borderRadius: 12, padding: space(2), gap: space(2) }]}>
      <AppText weight="bold" color={palette.danger}>
        {[n.testCode, n.analyteCode].filter(Boolean).join(' · ')}: {n.value ?? ''} {n.unit ?? ''}{n.interpretation ? ` (${n.interpretation})` : ''}
      </AppText>
      <AppText variant="caption">{t.patient} {short(n.patientId)} · {when(n.createdAt)}{n.dueAt ? ` · ${t.due} ${when(n.dueAt)}` : ''}</AppText>
      <Chip label={t.readBack} selected={readBack} onPress={() => setReadBack(!readBack)} />
      <Field label={t.note} value={note} onChangeText={setNote} maxLength={500} />
      {err ? <AppText accessibilityRole="alert" color={palette.danger}>{err}</AppText> : null}
      <Button label={t.ack} loading={busy} disabled={busy || !readBack} onPress={ack} />
    </View>
  );
}

export default function MyResults() {
  const t = useConsultText();
  const { palette } = useA11y();
  const announce = useAnnounce();
  const canLab = useCan(P.labRead);
  const canImaging = useCan(P.imagingRead);
  const [critical, setCritical] = useState<Part<CriticalResult>>({ kind: 'loading' });
  const [expected, setExpected] = useState<Part<ExpectedResult>>({ kind: 'loading' });
  const [imaging, setImaging] = useState<Part<ImagingResult>>({ kind: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const part = async <T,>(fn: () => Promise<T[]>, set: (p: Part<T>) => void) => {
      try { set({ kind: 'ok', items: await fn() }); } catch (e) { set({ kind: 'fail', message: errorText(e, t.lang) }); }
    };
    await Promise.all([
      canLab ? part(openCritical, setCritical) : Promise.resolve(),
      canLab ? part(assignedExpected, setExpected) : Promise.resolve(),
      canImaging ? part(imagingResults, setImaging) : Promise.resolve(),
    ]);
  }, [canLab, canImaging, t.lang]);
  useEffect(() => { void load(); }, [load]);

  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const ackImaging = async (r: ImagingResult) => {
    setBusy(r.versionId); setErr(null);
    try { await acknowledgeImagingReport(r.versionId); announce(t.acked); await load(); } catch (e) { const m = errorText(e, t.lang); setErr(m); announce(m); } finally { setBusy(null); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.myResults }} />
      <Watermark size={360} />
      <ScrollView contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {err ? <AppText accessibilityRole="alert" color={palette.danger}>{err}</AppText> : null}
        {canLab ? (
          <Card>
            <SectionTitle>{t.critical}</SectionTitle>
            {critical.kind === 'loading' ? <AppText>{t.loading}</AppText> : null}
            <PartState p={critical} empty={t.criticalNone} />
            {critical.kind === 'ok' ? critical.items.map((n) => <CriticalRow key={n.notificationId} n={n} t={t} onDone={() => void load()} />) : null}
          </Card>
        ) : null}
        {canLab ? (
          <Card>
            <SectionTitle>{t.expected}</SectionTitle>
            {expected.kind === 'loading' ? <AppText>{t.loading}</AppText> : null}
            <PartState p={expected} empty={t.expectedNone} />
            {expected.kind === 'ok' ? expected.items.map((x) => (
              <View key={x.itemId} style={[g8styles.row, { borderColor: palette.silverMist }]}>
                <AppText weight="semibold">{x.testCode}</AppText>
                <AppText variant="caption">
                  {t.patient} {short(x.patientId)}{x.dueAt ? ` · ${t.due} ${when(x.dueAt)}` : ''}{x.timing === 'OVERDUE' ? ` · ${t.overdue}` : ''}
                </AppText>
                <Button label={t.open} variant="secondary" onPress={() => router.push({ pathname: '/(staff)/chart/[patientId]', params: { patientId: x.patientId } } as never)} />
              </View>
            )) : null}
          </Card>
        ) : null}
        {canImaging ? (
          <Card>
            <SectionTitle>{t.imagingReports}</SectionTitle>
            {imaging.kind === 'loading' ? <AppText>{t.loading}</AppText> : null}
            <PartState p={imaging} empty={t.imagingNone} />
            {imaging.kind === 'ok' ? imaging.items.map((r) => (
              <View key={r.versionId} style={[g8styles.row, { borderColor: r.criticalFinding ? palette.danger : palette.silverMist }]}>
                <AppText weight="semibold">{r.procedureDisplay ?? r.modalityCode ?? ''}</AppText>
                {r.criticalFinding ? <AppText weight="bold" color={palette.danger}>{t.criticalFinding}</AppText> : null}
                <AppText variant="caption">{t.patient} {short(r.patientId)}{r.accessionNumber ? ` · ${t.accession} ${r.accessionNumber}` : ''} · {when(r.verifiedAt)}</AppText>
                <Button label={t.ackReport} loading={busy === r.versionId} disabled={!!busy} onPress={() => void ackImaging(r)} />
              </View>
            )) : null}
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}
