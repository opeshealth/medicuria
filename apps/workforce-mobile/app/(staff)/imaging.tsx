/**
 * Imaging board for radiologists and sonographers.
 * Tabs come from clinical-core ImagingHttpHandler worklists (GET imaging/worklists/{name}) and are shown only for grants the person holds.
 * "To report" is the requests list narrowed to acquired exams (the service has no separate reporting worklist).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListRow, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { useSession } from '../../src/shell/session';
import { minTarget, space, type, colors } from '../../src/theme';
import { P, usePermissions } from '../../src/medicuria/permissions';
import { Pill } from '../../src/orders/ui';
import { Icon, T, useConsole, useStatusText } from '../../src/doctor/console';
import { worklist, type ImagingRequestRow, type ResultRow, type VerificationRow, type Worklist, type WorklistRow } from '../../src/imaging/api';
import { imagingError, useImagingT } from '../../src/imaging/i18n';
import { modalityName } from '../../src/imaging/words';
import { showDateTime } from '../../src/drawn/wire/util';
import { patientNames, payment, words, type People } from '../../src/drawn/wire/lab/common';

type TabId = Worklist | 'report';
const TABS: { id: TabId; source: Worklist; needs: string }[] = [
  { id: 'screening', source: 'screening', needs: P.imagingScreeningReview },
  { id: 'schedule', source: 'schedule', needs: P.imagingSchedule },
  { id: 'acquisition', source: 'acquisition', needs: P.imagingAcquire },
  { id: 'report', source: 'requests', needs: P.imagingReport },
  { id: 'verification', source: 'verification', needs: P.imagingVerify },
  { id: 'requests', source: 'requests', needs: P.imagingRead },
  { id: 'results', source: 'results', needs: P.imagingRead },
];
const ICON_SCAN = 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10';

const isVerification = (r: WorklistRow): r is VerificationRow => 'versionId' in r && 'rowVersion' in r && 'submittedAt' in r;
const isResult = (r: WorklistRow): r is ResultRow => 'versionId' in r && 'verifiedAt' in r;

export default function ImagingBoard() {
  const t = useImagingT();
  const { role } = useSession();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const c = useConsole();
  const st = useStatusText();
  const { palette, highContrast, textScale, language } = useA11y();
  const perms = usePermissions();
  const tabs = useMemo(() => TABS.filter((x) => perms.includes(x.needs)), [perms]);
  const [tab, setTab] = useState<TabId | null>(null);
  const active = tab && tabs.some((x) => x.id === tab) ? tab : tabs[0]?.id ?? null;
  const [lists, setLists] = useState<Partial<Record<Worklist, WorklistRow[]>>>({});
  const [names, setNames] = useState<People | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [q, setQ] = useState('');
  const title = role === 'sonographer' ? t.titleEcho : t.title;

  const load = useCallback(async () => {
    const sources = [...new Set(tabs.map((x) => x.source))];
    const errs: string[] = [];
    const next: Partial<Record<Worklist, WorklistRow[]>> = {};
    await Promise.all(sources.map(async (s) => {
      try { next[s] = await worklist(s); } catch (e) { errs.push(`${t.tabs[s]}: ${imagingError(t, e)}`); }
    }));
    setLists((prev) => ({ ...prev, ...next }));
    setErrors(errs);
    // Whose examination it is: names are read after the lists, which are never held back for them.
    const who = await patientNames(Object.values(next).flat().map((r) => r?.patientId), language === 'fr' ? 'fr' : 'en');
    setNames(() => who);
  }, [tabs, t, language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);

  const rowsFor = (id: TabId): WorklistRow[] | undefined => {
    const def = TABS.find((x) => x.id === id)!;
    const rows = lists[def.source];
    if (!rows) return undefined;
    if (id === 'report') return rows.filter((r) => { const x = r as ImagingRequestRow; return !x.cancelledAt && (x.lifecycleState === 'ACQUIRED' || x.lifecycleState === 'REPORTED'); });
    return rows;
  };
  const term = q.trim().toLowerCase();
  const lang = language === 'fr' ? 'fr' as const : 'en' as const;
  const modality = (r: WorklistRow) => { const m = (r as ImagingRequestRow).modalityCode; return m ? modalityName(m, lang) : ''; };
  const match = (r: WorklistRow) => !term || [names?.(r.patientId), r.accessionNumber, r.procedureDisplay, modality(r), (r as ImagingRequestRow).indication]
    .some((x) => (x ?? '').toLowerCase().includes(term));
  const current = active ? (rowsFor(active) ?? []).filter(match) : [];

  const open = (requestId: string) => router.push(`/(staff)/imaging/${encodeURIComponent(requestId)}` as never);

  const renderRow = (r: WorklistRow) => {
    let state: string; let color: string = st.info; const pills: React.ReactNode[] = [];
    if (isVerification(r)) {
      state = `${t.version} ${r.versionNo}${r.kind === 'AMENDMENT' ? ` · ${t.amendment}` : ''} · ${t.submitted} ${showDateTime(r.submittedAt, lang)}`; color = st.warning;
      if (r.criticalFinding) pills.push(<Pill key="c" label={t.critical} fg={palette.danger} bg={palette.dangerBg} />);
    } else if (isResult(r)) {
      state = `${t.verifiedAt} ${showDateTime(r.verifiedAt, lang)}`; color = st.success;
      if (r.criticalFinding) pills.push(<Pill key="c" label={t.critical} fg={palette.danger} bg={palette.dangerBg} />);
    } else {
      const x = r as ImagingRequestRow;
      state = x.cancelledAt ? t.cancelled : x.screeningState === 'PENDING_REVIEW' || x.screeningState === 'REVIEW_DECLINED' ? t.screen[x.screeningState] : t.life[x.lifecycleState ?? ''] ?? words(x.lifecycleState);
      color = x.cancelledAt ? st.media : x.screeningState === 'PENDING_REVIEW' ? st.warning : st.info;
      if (x.priority && x.priority !== 'ROUTINE') pills.push(<Pill key="p" label={t.priorities[x.priority] ?? words(x.priority)} fg={palette.danger} bg={palette.dangerBg} />);
      if (x.contrastRequired) pills.push(<Pill key="k" label={t.contrast} fg={palette.danger} bg={palette.dangerBg} />);
    }
    const sub = [names?.(r.patientId), r.accessionNumber, modality(r), showDateTime((r as ImagingRequestRow).createdAt ?? null, lang)].filter(Boolean).join(' · ');
    const key = isVerification(r) || isResult(r) ? r.versionId : r.requestId;
    const x = r as ImagingRequestRow;
    const pays = x.arrivedAt || x.cancelledAt ? '' : payment(x as unknown as Record<string, unknown>, language);
    const tone = color === st.warning ? 'warning' as const : color === st.success ? 'success' as const : 'normal' as const;
    return (
      <ListRow key={key} onPress={() => open(r.requestId)} accessibilityLabel={`${r.procedureDisplay ?? ''}, ${sub}, ${state}${pays ? `, ${pays}` : ''}`}
        title={r.procedureDisplay ?? '—'}
        values={[
          ...(names ? [{ label: t.patient, value: names(r.patientId) }] : []),
          ...(r.accessionNumber ? [{ label: t.accession, value: r.accessionNumber }] : []),
          ...(x.modalityCode ? [{ label: t.modality, value: modality(r) }] : []),
          ...(x.createdAt ? [{ label: t.requested, value: showDateTime(x.createdAt, lang) }] : []),
          { label: t.state, value: state, tone },
          ...(pays ? [{ label: t.payment, value: pays, tone: x.paymentHolds ? 'warning' as const : 'normal' as const }] : []),
        ]}>
        {pills.length ? <View style={styles.row}>{pills}</View> : null}
      </ListRow>
    );
  };

  const worklists = (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map((x) => {
        const n = rowsFor(x.id)?.length;
        const label = x.id === 'report' ? t.report : t.tabs[x.id];
        return (
          <Pressable key={x.id} onPress={() => setTab(x.id)} accessibilityRole="tab" accessibilityState={{ selected: active === x.id }}
            accessibilityLabel={`${label}, ${n ?? ''}`}
            style={[styles.tab, { borderColor: active === x.id ? c.selBorder : c.border, backgroundColor: active === x.id ? c.raised : 'transparent' }]}>
            <T size={14} weight="semibold" color={active === x.id ? c.text : c.sub}>{label} · {n ?? '…'}</T>
          </Pressable>
        );
      })}
    </View>
  );
  const searchBox = (
    <View style={[styles.search, { backgroundColor: palette.imperial, width: tablet ? 320 : '100%', maxWidth: '100%', marginHorizontal: tablet ? 20 : 0 }]}>
      <Icon d={ICON_SCAN} size={20} color={palette.softSteel} />
      <TextInput value={q} onChangeText={setQ} placeholder={t.searchPh} placeholderTextColor={palette.softSteel} accessibilityLabel={t.searchPh}
        returnKeyType="search" style={{ flex: 1, minHeight: minTarget, color: palette.glacier, fontSize: type.secondary * textScale }} />
    </View>
  );
  const body = (
    <View style={{ gap: 12 }}>
      {errors.map((e) => <StateView key={e} kind="error" message={e} onRetry={load} />)}
      {worklists}
      {active && !rowsFor(active) && !errors.length ? <StateView kind="loading" /> : null}
      {active ? (current.length ? current.map(renderRow) : rowsFor(active) ? <StateView kind="empty" message={term ? t.noMatch : t.none} /> : null) : <StateView kind="empty" message={t.none} />}
    </View>
  );
  const headerScreen = <Stack.Screen options={{ title: '' }} />;
  const total = active ? rowsFor(active)?.length ?? 0 : 0;
  const heading = (size: number) => (
    <View style={{ paddingHorizontal: 20, paddingTop: tablet ? 28 : 8, paddingBottom: 12, gap: 4 }}>
      <T size={14} weight="semibold" color={c.accent}>{title}</T>
      <T size={size} weight="bold" color={c.text} accessibilityRole="header">{t.worklist} <T size={size} weight="medium" color={c.sub}>· {total}</T></T>
    </View>
  );

  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: highContrast ? colors.white : palette.glacier }}>
        {headerScreen}
        <View style={{ flex: 1, backgroundColor: c.bg }}>
          {heading(26)}
          {searchBox}
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 12, paddingBottom: 24 }}>{body}</ScrollView>
        </View>
      </View>
    );
  }
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {headerScreen}
      <Watermark size={280} />
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        {heading(32)}
        <View style={{ paddingHorizontal: 16, gap: 12 }}>{searchBox}{body}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space(1) },
  search: { minHeight: minTarget, borderRadius: 14, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  tab: { minHeight: minTarget, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: space(4), justifyContent: 'center' },
});
