import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Card, Screen, Watermark } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { ApiError } from '../../../src/api/client';
import { useT } from '../../../src/i18n/g8';
import { ActionButton, ICON, T, useConsole } from '../../../src/g8/console';
import { FigurePanelDark, FigureVitalsLight, PatientHeaderDark, PatientHeaderLight, PreConsultDark, PreConsultLight } from '../../../src/g8/patientView';
import { Chip, Field, SectionTitle, Tile, g8styles, useAnnounce } from '../../../src/g8/ui';
import {
  complete, getLabTests, getNote, getVisit, getWards, NOTE_SECTIONS, orderLab, prescribe, saveNote, searchFormulary, searchIcd,
  type ConsultPatient, type ConsultVisit, type Diagnosis, type FormularyItem, type IcdCode, type LabTest, type NoteSection,
  type RxLine, type Sections, type Ward, RX_FREQUENCIES,
} from '../../../src/g8/api';

const FREQUENCIES = RX_FREQUENCIES;
type Panel = 'lab' | 'rx' | 'admit' | 'dx' | null;

export default function Consult() {
  const { id, focus } = useLocalSearchParams<{ id: string; focus?: string }>();
  const t = useT();
  const { palette } = useA11y();
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;

  const [visit, setVisit] = useState<ConsultVisit | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [version, setVersion] = useState<number | undefined>();
  const [sections, setSections] = useState<Sections>({});
  const [diagnoses, setDiagnoses] = useState<Diagnosis[]>([]);
  const [icdQ, setIcdQ] = useState('');
  const [icd, setIcd] = useState<IcdCode[] | null>(null);
  const [tests, setTests] = useState<LabTest[]>([]);
  const [picked, setPicked] = useState<number[]>([]);
  const [priority, setPriority] = useState<'routine' | 'urgent'>('routine');
  const [drugQ, setDrugQ] = useState('');
  const [drugs, setDrugs] = useState<FormularyItem[] | null>(null);
  const [lines, setLines] = useState<(RxLine & { name: string })[]>([]);
  const [allergy, setAllergy] = useState<string | null>(null);
  const [doseReason, setDoseReason] = useState<string | null>(null);
  const [wards, setWards] = useState<Ward[]>([]);
  const [ward, setWard] = useState<number | null>(null);
  const [admitReason, setAdmitReason] = useState('');
  const [confirming, setConfirming] = useState<'discharge' | 'admit' | null>(null);
  const [done, setDone] = useState(false);
  const [panel, setPanel] = useState<Panel>(focus === 'lab' || focus === 'rx' ? focus : null);
  const c = useConsole();
  const toggle = (k: Exclude<Panel, null>) => setPanel(panel === k ? null : k);

  const fail = (e: unknown) => {
    const msg = e instanceof ApiError ? e.message : t.loadError;
    setError(msg);
    announce(`${t.error}: ${msg}`);
  };

  const load = useCallback(async () => {
    try {
      const [v, n] = await Promise.all([getVisit(id), getNote(id).catch(() => null)]);
      setVisit(v);
      if (n) {
        setVersion(n.version || undefined);
        setDiagnoses(n.diagnoses ?? []);
        const s: Sections = {};
        for (const k of NOTE_SECTIONS) if (n.sections?.[k]) s[k] = n.sections[k] ?? '';
        setSections(s);
      }
      setError(null);
    } catch (e) { fail(e); }
    getLabTests().then(setTests).catch(() => undefined);
    getWards().then(setWards).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function run(key: string, fn: () => Promise<void>) {
    setBusy(key);
    try { await fn(); setError(null); } catch (e) { fail(e); } finally { setBusy(null); }
  }

  const saveDraft = () => run('draft', async () => {
    const n = await saveNote(id, sections, diagnoses, version);
    setVersion(n.version);
    announce(t.draftSaved);
  });

  const findIcd = () => run('icd', async () => setIcd(await searchIcd(icdQ.trim())));
  const addDx = (c: IcdCode) => {
    if (diagnoses.some((d) => d.code === c.code)) return;
    setDiagnoses([...diagnoses, { code: c.code, title: c.title, primary: diagnoses.length === 0 }]);
    announce(`${t.add}: ${c.code} ${c.title}`);
  };
  const makePrimary = (code: string) => setDiagnoses(diagnoses.map((d) => ({ ...d, primary: d.code === code })));
  const removeDx = (code: string) => {
    const rest = diagnoses.filter((d) => d.code !== code);
    if (rest.length && !rest.some((d) => d.primary)) rest[0] = { ...rest[0], primary: true };
    setDiagnoses(rest);
  };

  const sendLab = () => run('lab', async () => {
    const o = await orderLab(id, picked, priority, sections.presenting_complaint);
    setPicked([]);
    announce(`${t.labOrdered}${o.number ? ` ${o.number}` : ''}`);
  });

  const findDrug = () => run('drug', async () => setDrugs(await searchFormulary(drugQ.trim())));
  const addLine = (f: FormularyItem) => {
    setLines([...lines, {
      formulary_item_id: f.id, name: `${f.generic_name} ${f.strength ?? ''}`.trim(),
      dose: f.default_dose ?? 1, frequency: f.default_frequency ?? 'OD', duration_days: f.default_duration_days ?? 5,
    }]);
    setDrugs(null);
    setDrugQ('');
  };
  const sendRx = () => run('rx', async () => {
    try {
      const r = await prescribe(id, lines.map(({ name: _n, ...l }) => l), allergy ?? undefined, doseReason ?? undefined);
      setLines([]);
      setAllergy(null);
      setDoseReason(null);
      announce(`${t.rxSent}${r.number ? ` ${r.number}` : ''}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 422 && JSON.stringify(e.data ?? '').includes('dose_override_reason') && doseReason === null) {
        setDoseReason('');
        announce(t.doseNeeded);
        return;
      }
      if (e instanceof ApiError && e.status === 422 && JSON.stringify(e.data ?? '').toLowerCase().includes('allerg') && allergy === null) {
        setAllergy('');
        announce(t.allergyNeeded);
        return;
      }
      throw e;
    }
  });

  const finish = (kind: 'discharge' | 'admit') => run('complete', async () => {
    if (!diagnoses.some((d) => d.primary)) { setConfirming(null); announce(t.needDiagnosis); setError(t.needDiagnosis); return; }
    await complete(id, sections, diagnoses, kind === 'admit' && ward ? { type: 'admitted', ward_id: ward, reason: admitReason } : { type: 'discharged' });
    setConfirming(null);
    setDone(true);
    announce(t.completed);
  });

  if (!visit) {
    return <Screen><AppText accessibilityRole={error ? 'alert' : undefined}>{error ?? t.loading}</AppText>{error ? <Button label={t.retry} onPress={load} /> : null}</Screen>;
  }

  const p = visit.patient;
  const primaryDx = diagnoses.find((d) => d.primary);
  const openChart = p?.id != null
    ? () => router.push({ pathname: '/(staff)/chart/[patientId]', params: { patientId: String(p.id) } })
    : undefined;

  const notesCard = (
    <View style={[styles.lightCard, { backgroundColor: palette.white, borderColor: palette.silverMist }]}>
      <T size={13} weight="bold" color={palette.slate} accessibilityRole="header" style={styles.caps}>{t.notes}</T>
      {NOTE_SECTIONS.map((k: NoteSection) => (
        <Field key={k} label={t[k]} multiline value={sections[k] ?? ''} onChangeText={(v) => setSections({ ...sections, [k]: v })} />
      ))}
      <View style={[g8styles.wrap, { gap: space(2) }]}>
        <T size={13} color={palette.slate}>{t.dr.diagnosis}</T>
        {primaryDx ? (
          <View accessible accessibilityLabel={`${t.dr.diagnosis}: ${primaryDx.code} ${primaryDx.title}`} style={[styles.dxPill, { backgroundColor: palette.clinicalNavy }]}>
            <T size={13} weight="semibold" color="#F3F7F9"><T size={13} mono weight="semibold" color="#F3F7F9">{primaryDx.code}</T> · {primaryDx.title}</T>
          </View>
        ) : <T size={13} color={palette.slate}>{t.noDiagnosis}</T>}
        <Chip label={t.dr.addDiagnosis} selected={panel === 'dx'} onPress={() => toggle('dx')} />
      </View>
      <Button label={t.saveDraft} variant="secondary" loading={busy === 'draft'} disabled={!!busy} onPress={saveDraft} />
    </View>
  );

  const dxCard = (
    <Card>
      <SectionTitle>{t.diagnosis}</SectionTitle>
      {diagnoses.length ? diagnoses.map((d) => (
        <View key={d.code} style={[g8styles.row, { borderColor: palette.silverMist }]}>
          <AppText weight="semibold">{d.code} · {d.title}</AppText>
          <AppText variant="caption">{d.primary ? t.primary : t.secondary}</AppText>
          <View style={g8styles.wrap}>
            {!d.primary ? <Chip label={t.primary} selected={false} onPress={() => makePrimary(d.code)} a11yLabel={`${t.primary}: ${d.code}`} /> : null}
            <Chip label={t.remove} selected={false} onPress={() => removeDx(d.code)} a11yLabel={`${t.remove} ${d.code}`} />
          </View>
        </View>
      )) : <AppText>{t.noDiagnosis}</AppText>}
      <Field label={t.searchIcd} value={icdQ} onChangeText={setIcdQ} onSubmitEditing={findIcd} returnKeyType="search" />
      <Button label={t.search} variant="secondary" loading={busy === 'icd'} disabled={!!busy || icdQ.trim().length < 2} onPress={findIcd} />
      {icd?.length === 0 ? <AppText>{t.noMatches}</AppText> : null}
      {icd?.map((c) => (
        <Pressable key={c.code} onPress={() => addDx(c)} accessibilityRole="button" accessibilityLabel={`${t.add} ${c.code} ${c.title}`}
          style={[g8styles.row, { borderColor: palette.silverMist }]}>
          <AppText><AppText weight="bold">{c.code}</AppText> {c.title}</AppText>
        </Pressable>
      ))}
    </Card>
  );

  const labCard = (
    <Card>
      <SectionTitle>{t.orderLab}</SectionTitle>
      <View style={g8styles.wrap}>
        {tests.map((x) => {
          const on = picked.includes(x.id);
          return <Chip key={x.id} label={x.name} selected={on} a11yLabel={`${x.name}, ${on ? t.selected : t.notSelected}`}
            onPress={() => setPicked(on ? picked.filter((i) => i !== x.id) : [...picked, x.id])} />;
        })}
      </View>
      <View style={g8styles.wrap}>
        <Chip label={t.routine} selected={priority === 'routine'} onPress={() => setPriority('routine')} />
        <Chip label={t.urgent} selected={priority === 'urgent'} onPress={() => setPriority('urgent')} />
      </View>
      <Button label={t.sendOrder} loading={busy === 'lab'} disabled={!!busy || picked.length === 0} onPress={sendLab} />
    </Card>
  );

  const rxCard = (
    <Card>
      <SectionTitle>{t.prescribe}</SectionTitle>
      {lines.map((l, i) => (
        <View key={`${l.formulary_item_id}-${i}`} style={[g8styles.row, { borderColor: palette.silverMist }]}>
          <AppText weight="semibold">{l.name}</AppText>
          <View style={g8styles.wrap}>
            <View style={{ minWidth: 100, flex: 1 }}>
              <Field label={t.dose} keyboardType="numeric" value={String(l.dose)}
                onChangeText={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, dose: Number(v) || 0 } : x)))} />
            </View>
            <View style={{ minWidth: 100, flex: 1 }}>
              <Field label={t.days} keyboardType="numeric" value={String(l.duration_days)}
                onChangeText={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, duration_days: Number(v) || 0 } : x)))} />
            </View>
            {l.frequency === 'PRN' ? (
              <View style={{ minWidth: 100, flex: 1 }}>
                <Field label={t.prnMax} keyboardType="numeric" value={l.prn_max_per_24h ? String(l.prn_max_per_24h) : ''}
                  onChangeText={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, prn_max_per_24h: Number(v) || undefined } : x)))} />
              </View>
            ) : null}
          </View>
          <AppText variant="secondary">{t.frequency}</AppText>
          <View style={g8styles.wrap}>
            {FREQUENCIES.map((f) => <Chip key={f} label={f} selected={l.frequency === f}
              onPress={() => setLines(lines.map((x, j) => (j === i ? { ...x, frequency: f } : x)))} />)}
          </View>
          <Chip label={t.remove} selected={false} a11yLabel={`${t.remove} ${l.name}`} onPress={() => setLines(lines.filter((_, j) => j !== i))} />
        </View>
      ))}
      <Field label={t.searchDrug} value={drugQ} onChangeText={setDrugQ} onSubmitEditing={findDrug} returnKeyType="search" />
      <Button label={t.search} variant="secondary" loading={busy === 'drug'} disabled={!!busy || drugQ.trim().length < 2} onPress={findDrug} />
      {drugs?.length === 0 ? <AppText>{t.noMatches}</AppText> : null}
      {drugs?.map((f) => (
        <Pressable key={f.id} onPress={() => addLine(f)} accessibilityRole="button" accessibilityLabel={`${t.addLine}: ${f.generic_name} ${f.strength ?? ''}`}
          style={[g8styles.row, { borderColor: palette.silverMist }]}>
          <AppText>{f.generic_name} {f.strength ?? ''}</AppText>
          {f.is_controlled || f.high_alert || f.programme ? (
            <AppText variant="caption" weight="bold">{[f.is_controlled ? t.controlled : null, f.high_alert ? t.highAlert : null, f.programme ? t.programme : null].filter(Boolean).join(' · ')}</AppText>
          ) : null}
        </Pressable>
      ))}
      {allergy !== null ? (
        <View style={{ gap: space(2) }}>
          <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.allergyNeeded}</AppText>
          <Field label={t.allergyReason} value={allergy} onChangeText={setAllergy} />
        </View>
      ) : null}
      {doseReason !== null ? (
        <View style={{ gap: 8 }}>
          <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.doseNeeded}</AppText>
          <Field label={t.doseReason} value={doseReason} onChangeText={setDoseReason} />
        </View>
      ) : null}
      <Button label={t.sendRx} loading={busy === 'rx'} disabled={!!busy || lines.length === 0 || (allergy !== null && allergy.trim().length < 3) || (doseReason !== null && doseReason.trim().length < 3)} onPress={sendRx} />
    </Card>
  );

  const finishCard = done ? (
    <Card>
      <AppText variant="headline" accessibilityRole="alert">{t.completed}</AppText>
      <Button label={t.back} onPress={() => router.back()} />
    </Card>
  ) : (
    <Card>
      <SectionTitle>{t.admit}</SectionTitle>
      <View style={g8styles.wrap}>
        {wards.map((w) => (
          <Chip key={w.id} label={`${w.name} · ${w.counts.free ?? 0} ${t.freeBeds}`} selected={ward === w.id}
            onPress={() => setWard(ward === w.id ? null : w.id)} />
        ))}
      </View>
      {ward ? <Field label={t.reason} value={admitReason} onChangeText={setAdmitReason} multiline /> : null}
      {confirming ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="bold" accessibilityRole="alert">{t.confirm}: {confirming === 'admit' ? t.admitAndComplete : t.completeDischarge}?</AppText>
          <View style={g8styles.wrap}>
            <Button label={t.confirm} loading={busy === 'complete'} disabled={!!busy} onPress={() => finish(confirming)} />
            <Button label={t.cancel} variant="secondary" disabled={!!busy} onPress={() => setConfirming(null)} />
          </View>
        </View>
      ) : (
        <View style={{ gap: space(2) }}>
          {ward ? <Button label={t.admitAndComplete} disabled={!!busy || admitReason.trim().length < 3} onPress={() => setConfirming('admit')} /> : null}
          <Button label={t.completeDischarge} variant={ward ? 'secondary' : 'primary'} disabled={!!busy} onPress={() => setConfirming('discharge')} />
        </View>
      )}
    </Card>
  );

  const errorLine = error ? <T size={14} weight="semibold" accessibilityRole="alert" color={tablet ? palette.danger : c.accent}>{t.error}: {error}</T> : null;

  const openPanel = panel === 'dx' ? dxCard : panel === 'lab' ? labCard : panel === 'rx' ? rxCard : panel === 'admit' || done ? finishCard : null;
  const completeNow = () => {
    setPanel('admit');
    setConfirming(ward && admitReason.trim().length >= 3 ? 'admit' : 'discharge');
  };
  const actions = (kind: 'light' | 'dark') => (
    <>
      <ActionButton kind={kind} label={t.dr.orderLab} d={kind === 'light' ? ICON.lab : undefined} pressed={panel === 'lab'} onPress={() => toggle('lab')} style={kind === 'dark' ? styles.third : undefined} />
      <ActionButton kind={kind} label={t.dr.prescribe} d={kind === 'light' ? ICON.pill : undefined} pressed={panel === 'rx'} onPress={() => toggle('rx')} style={kind === 'dark' ? styles.third : undefined} />
      {kind === 'light' ? <ActionButton kind={kind} label={t.dr.admit} d={ICON.bed} pressed={panel === 'admit' && !confirming} onPress={() => { setConfirming(null); toggle('admit'); }} /> : null}
      {kind === 'light' && openChart ? <ActionButton kind={kind} label={t.dr.openChart} d={ICON.note} a11yLabel={`${t.chart}, ${p?.full_name ?? ''}`} onPress={openChart} /> : null}
      <ActionButton kind="primary" label={t.complete} disabled={!!busy || done} onPress={completeNow} style={kind === 'dark' ? styles.third : { marginLeft: 'auto' }} />
    </>
  );
  const screenOpts = <Stack.Screen options={tablet ? {} : { headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerTitle: '' }} />;

  if (tablet) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.glacier }}>
        {screenOpts}
        <Watermark size={560} />
        <ScrollView contentContainerStyle={styles.tabletCol} keyboardShouldPersistTaps="handled">
          {errorLine}
          <PatientHeaderLight visit={visit} t={t} />
          <FigureVitalsLight visit={visit} t={t} />
          <View style={styles.twoCol}>
            <PreConsultLight visit={visit} t={t} />
            {notesCard}
          </View>
          <View style={styles.actions}>{actions('light')}</View>
          {openPanel}
        </ScrollView>
      </View>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {screenOpts}
      <Watermark size={280} />
      <ScrollView contentContainerStyle={styles.phoneCol} keyboardShouldPersistTaps="handled">
        {errorLine}
        <PatientHeaderDark visit={visit} t={t} onBack={() => router.back()} backLabel={t.dr.backToQueue} />
        <FigurePanelDark visit={visit} t={t} />
        <PreConsultDark visit={visit} t={t} />
        {openChart ? <ActionButton kind="dark" label={t.dr.openChart} a11yLabel={`${t.chart}, ${p?.full_name ?? ''}`} onPress={openChart} /> : null}
        {notesCard}
        {openPanel}
        {panel !== 'admit' ? <ActionButton kind="dark" label={t.dr.admit} onPress={() => { setConfirming(null); toggle('admit'); }} /> : null}
      </ScrollView>
      <View style={styles.phoneActions}>{actions('dark')}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  tabletCol: { padding: 28, paddingBottom: space(8), gap: 18, width: '100%', maxWidth: 1110, alignSelf: 'center' },
  phoneCol: { paddingHorizontal: 16, paddingTop: 8, gap: 12, paddingBottom: space(6) },
  twoCol: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'stretch' },
  lightCard: { flex: 1, minWidth: 260, borderWidth: 1, borderRadius: 18, padding: 16, gap: 10 },
  caps: { letterSpacing: 0.8, textTransform: 'uppercase' },
  dxPill: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  phoneActions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  third: { flex: 1, paddingHorizontal: 6, minHeight: 54, borderRadius: 16 },
});
