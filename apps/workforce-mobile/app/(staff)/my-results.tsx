/**
 * My results: the doctor's inbox of open critical laboratory results (acknowledge with read-back), expected laboratory results assigned
 * to me, and verified imaging reports I requested and have not yet acknowledged. Sections the person may not read say so instead of
 * looking empty; every acknowledgement is an explicit command.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Badge, Card, CriticalAlert, ListRow, RowAction, StateView, Watermark } from '../../src/components';
import { currentRequestLanguage } from '../../src/api/client';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Chip, Field, SectionTitle, useAnnounce } from '../../src/doctor/ui';
import { P, useCan } from '../../src/medicuria/permissions';
import {
  acknowledgeCritical, acknowledgeImagingReport, assignedExpected, criticalValue, imagingResults, openCritical,
  type CriticalResult, type ExpectedResult, type ImagingResult,
} from '../../src/consult/results';
import { errorText, useConsultText, type ConsultText } from '../../src/consult/text';
import { showAs } from '../../src/drawn/wire/util';
import { words } from '../../src/drawn/wire/reception/common';
import { usePatientNumbers } from '../../src/reception/numbers';

type Part<T> = { kind: 'loading' } | { kind: 'ok'; items: T[] } | { kind: 'fail'; message: string };
const when = (iso?: string | null) => (iso ? showAs(iso, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, currentRequestLanguage()) : '');

function PartState<T>({ p, empty, loading, onRetry }: { p: Part<T>; empty: string; loading: string; onRetry: () => void }) {
  if (p.kind === 'loading') return <StateView kind="loading" message={loading} />;
  if (p.kind === 'fail') return <StateView kind="error" message={p.message} onRetry={onRetry} />;
  return p.items.length ? null : <StateView kind="empty" message={empty} />;
}

function CriticalRow({ n, no, t, onDone }: { n: CriticalResult; no: string; t: ConsultText; onDone: () => void }) {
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
    <CriticalAlert
      headline={`${[words(n.testCode), words(n.analyteCode)].filter(Boolean).join(' · ')}: ${criticalValue(n, t.lang)}`}
      detail={`${t.patient} ${no} · ${when(n.createdAt)}${n.dueAt ? ` · ${t.due} ${when(n.dueAt)}` : ''}`}
      actionLabel={t.ack} actionIcon="tick" onAction={() => void ack()} actionDisabled={busy || !readBack || n.canAcknowledge === false}>
      <Chip label={t.readBack} selected={readBack} onPress={() => setReadBack(!readBack)} />
      <Field label={t.note} value={note} onChangeText={setNote} maxLength={500} />
      {n.canAcknowledge === false ? <AppText>{t.lang === 'fr' ? 'Cette alerte est adressée à un autre médecin.' : 'This alert is for another doctor.'}</AppText> : null}
      {err ? <AppText accessibilityRole="alert" weight="semibold">{err}</AppText> : null}
    </CriticalAlert>
  );
}

export default function MyResults() {
  const t = useConsultText();
  const { palette } = useA11y();
  const announce = useAnnounce();
  const canLab = useCan(P.labRead);
  const canExpected = useCan(P.labOrder);
  const canImaging = useCan(P.imagingRead);
  const [critical, setCritical] = useState<Part<CriticalResult>>({ kind: 'loading' });
  const [expected, setExpected] = useState<Part<ExpectedResult>>({ kind: 'loading' });
  const [imaging, setImaging] = useState<Part<ImagingResult>>({ kind: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const short = usePatientNumbers([critical, expected, imaging].flatMap((p) => (p.kind === 'ok' ? p.items.map((x: { patientId: string }) => x.patientId) : [])));

  const load = useCallback(async () => {
    const part = async <T,>(fn: () => Promise<T[]>, set: (p: Part<T>) => void) => {
      try { set({ kind: 'ok', items: await fn() }); } catch (e) { set({ kind: 'fail', message: errorText(e, t.lang) }); }
    };
    await Promise.all([
      canLab ? part(openCritical, setCritical) : Promise.resolve(),
      canExpected ? part(assignedExpected, setExpected) : Promise.resolve(),
      canImaging ? part(imagingResults, setImaging) : Promise.resolve(),
    ]);
  }, [canLab, canExpected, canImaging, t.lang]);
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
        {!canLab && !canImaging ? <StateView kind="error" message={t.lang === 'fr' ? 'Vous n’avez pas l’autorisation de lire les résultats.' : 'You do not have permission to read results.'} /> : null}
        {canLab ? (
          <Card>
            <SectionTitle>{t.critical}</SectionTitle>
            <PartState p={critical} empty={t.criticalNone} loading={t.loading} onRetry={() => void load()} />
            {critical.kind === 'ok' ? critical.items.map((n) => <CriticalRow key={n.notificationId} n={n} no={short(n.patientId)} t={t} onDone={() => void load()} />) : null}
          </Card>
        ) : null}
        {canExpected ? (
          <Card>
            <SectionTitle>{t.expected}</SectionTitle>
            <PartState p={expected} empty={t.expectedNone} loading={t.loading} onRetry={() => void load()} />
            {expected.kind === 'ok' ? expected.items.map((x) => (
              <ListRow key={x.itemId} title={words(x.testCode)}
                values={[
                  { label: t.patient, value: short(x.patientId) },
                  ...(x.dueAt ? [{ label: t.due, value: when(x.dueAt), tone: x.timing === 'OVERDUE' ? 'danger' as const : 'normal' as const }] : []),
                ]}
                actions={<RowAction label={t.open} icon="records" onPress={() => router.push({ pathname: '/(staff)/chart/[patientId]', params: { patientId: x.patientId } } as never)} />}>
                {x.timing === 'OVERDUE' ? <Badge tone="danger" label={t.overdue} /> : null}
              </ListRow>
            )) : null}
          </Card>
        ) : null}
        {canImaging ? (
          <Card>
            <SectionTitle>{t.imagingReports}</SectionTitle>
            <PartState p={imaging} empty={t.imagingNone} loading={t.loading} onRetry={() => void load()} />
            {imaging.kind === 'ok' ? imaging.items.map((r) => (
              r.criticalFinding ? (
                <CriticalAlert key={r.versionId} headline={`${t.criticalFinding}: ${r.procedureDisplay ?? r.modalityCode ?? ''}`}
                  detail={`${t.patient} ${short(r.patientId)}${r.accessionNumber ? ` · ${t.accession} ${r.accessionNumber}` : ''} · ${when(r.verifiedAt)}`}
                  actionLabel={t.ackReport} actionIcon="tick" onAction={() => void ackImaging(r)} actionDisabled={!!busy} />
              ) : (
                <ListRow key={r.versionId} title={r.procedureDisplay ?? r.modalityCode ?? ''}
                  values={[
                    { label: t.patient, value: short(r.patientId) },
                    ...(r.accessionNumber ? [{ label: t.accession, value: r.accessionNumber }] : []),
                    { label: t.verified, value: when(r.verifiedAt) },
                  ]}
                  actions={<RowAction label={t.ackReport} icon="tick" tone="primary" disabled={!!busy} onPress={() => void ackImaging(r)} />} />
              )
            )) : null}
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}
