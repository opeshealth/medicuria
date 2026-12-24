/** One consultation: the note, the diagnoses, the orders and how the visit ends. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Card, Screen, Watermark } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { useT } from '../../../src/i18n/doctor';
import { ActionButton, ICON, T, useConsole } from '../../../src/doctor/console';
import { FigurePanelDark, FigureVitalsLight, PatientHeaderDark, PatientHeaderLight, PreConsultDark, PreConsultLight } from '../../../src/doctor/patientView';
import { Chip, Field, SectionTitle, doctorStyles, useAnnounce } from '../../../src/doctor/ui';
import {
  complete, getNote, getVisit, getWards, NOTE_SECTIONS, saveNote,
  type ConsultVisit, type Diagnosis, type IcdCode, type NoteSection,
  type Sections, type Ward,
} from '../../../src/doctor/api';
import { settleDiagnoses } from '../../../src/doctor/consultEncounter';
import { ImagingOrderCard, LabOrderCard, PrescribeCard } from '../../../src/consult/OrderPanels';
import { takeCharge } from '../../../src/consult/charge';
import { consultScope } from '../../../src/consult/orders';
import { findDiagnoses } from '../../../src/consult/diagnoses';
import { errorText, useConsultText } from '../../../src/consult/text';
import { getSession } from '../../../src/shell/session';
import { ConsultSafetyPanels } from '../../../src/medOrders/PatientSafetyPanels';
import { ConsultNotesPanel } from '../../../src/notes/NotesPanel';

type Panel = 'lab' | 'img' | 'rx' | 'admit' | 'dx' | null;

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
  // As the hospital has them: removing one, or changing the main one, is sent with the next save.
  const [recorded, setRecorded] = useState<Diagnosis[]>([]);
  const [icdQ, setIcdQ] = useState('');
  const [icd, setIcd] = useState<IcdCode[] | null>(null);
  const ct = useConsultText();
  const [wards, setWards] = useState<Ward[]>([]);
  const [ward, setWard] = useState<Ward['id'] | null>(null);
  const [admitReason, setAdmitReason] = useState('');
  const [confirming, setConfirming] = useState<'discharge' | 'admit' | null>(null);
  const [done, setDone] = useState(false);
  // Saving compares with what is on screen, so an unread note must never be saved over.
  const [noteRead, setNoteRead] = useState(false);
  const [wardsFailed, setWardsFailed] = useState(false);
  const working = useRef(false);
  const [panel, setPanel] = useState<Panel>(focus === 'lab' || focus === 'img' || focus === 'rx' ? focus : null);
  const c = useConsole();
  const toggle = (k: Exclude<Panel, null>) => setPanel(panel === k ? null : k);

  const fail = (e: unknown) => {
    const msg = errorText(e, ct.lang);
    setError(msg);
    announce(`${t.error}: ${msg}`);
  };

  const loadWards = () => { getWards().then((x) => { setWards(x); setWardsFailed(false); }, () => setWardsFailed(true)); };
  const load = useCallback(async () => {
    let noteErr: unknown = null;
    try {
      const [v, n] = await Promise.all([getVisit(id), getNote(id).catch((e: unknown) => { noteErr = e; return null; })]);
      setVisit(v);
      if (n) {
        setVersion(n.version || undefined);
        setDiagnoses(n.diagnoses ?? []);
        setRecorded(n.diagnoses ?? []);
        const s: Sections = {};
        for (const k of NOTE_SECTIONS) if (n.sections?.[k]) s[k] = n.sections[k] ?? '';
        setSections(s);
        setNoteRead(true);
      }
      if (noteErr) fail(noteErr); else setError(null);
    } catch (e) { fail(e); }
    loadWards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function run(key: string, fn: () => Promise<void>) {
    if (working.current) return;
    working.current = true; setBusy(key);
    try { await fn(); setError(null); } catch (e) { fail(e); } finally { working.current = false; setBusy(null); }
  }

  const saveDraft = () => run('draft', async () => {
    await settleDiagnoses(id, recorded, diagnoses);
    const n = await saveNote(id, sections, diagnoses, version);
    setVersion(n.version);
    setRecorded(diagnoses);
    announce(t.draftSaved);
  });

  const findIcd = () => run('icd', async () => setIcd(await findDiagnoses(icdQ.trim(), ct.lang)));
  const addDx = (c: IcdCode) => {
    if (diagnoses.some((d) => d.code === c.code)) return;
    setDiagnoses([...diagnoses, { code: c.code, title: c.title, primary: diagnoses.length === 0, system: c.system }]);
    announce(`${t.add}: ${c.code} ${c.title}`);
  };
  const makePrimary = (code: string) => setDiagnoses(diagnoses.map((d) => ({ ...d, primary: d.code === code })));
  const removeDx = (code: string) => {
    const rest = diagnoses.filter((d) => d.code !== code);
    if (rest.length && !rest.some((d) => d.primary)) rest[0] = { ...rest[0], primary: true };
    setDiagnoses(rest);
  };

  const finish = (kind: 'discharge' | 'admit') => run('complete', async () => {
    if (!diagnoses.some((d) => d.primary)) { setConfirming(null); announce(t.needDiagnosis); setError(t.needDiagnosis); return; }
    const at = await consultScope(String(id));
    await takeCharge(at.patientId, at.encounterId, String(getSession().id ?? ''));
    await settleDiagnoses(id, recorded, diagnoses);
    await complete(id, sections, diagnoses, kind === 'admit' && ward ? { type: 'admitted', ward_id: ward, ward_name: wards.find((w) => w.id === ward)?.name ?? null, reason: admitReason } : { type: 'discharged' });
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
      {!noteRead ? <><T size={14} weight="semibold" accessibilityRole="alert" color={palette.danger}>{ct.noteFail}</T><Button label={t.retry} onPress={load} /></> : null}
      {noteRead && NOTE_SECTIONS.map((k: NoteSection) => (
        <Field key={k} label={t[k]} multiline value={sections[k] ?? ''} onChangeText={(v) => setSections({ ...sections, [k]: v })} />
      ))}
      <View style={[doctorStyles.wrap, { gap: space(2) }]}>
        <T size={13} color={palette.slate}>{t.dr.diagnosis}</T>
        {primaryDx ? (
          <View accessible accessibilityLabel={`${t.dr.diagnosis}: ${primaryDx.code} ${primaryDx.title}`} style={[styles.dxPill, { backgroundColor: palette.clinicalNavy }]}>
            <T size={13} weight="semibold" color="#F3F7F9"><T size={13} style={{ fontVariant: ['tabular-nums'] }} weight="semibold" color="#F3F7F9">{primaryDx.code}</T> · {primaryDx.title}</T>
          </View>
        ) : <T size={13} color={palette.slate}>{t.noDiagnosis}</T>}
        <Chip label={t.dr.addDiagnosis} selected={panel === 'dx'} onPress={() => toggle('dx')} />
      </View>
      <Button label={t.saveDraft} variant="secondary" loading={busy === 'draft'} disabled={!!busy || !noteRead} onPress={saveDraft} />
    </View>
  );

  const dxCard = (
    <Card>
      <SectionTitle>{t.diagnosis}</SectionTitle>
      {diagnoses.length ? diagnoses.map((d) => (
        <View key={d.code} style={[doctorStyles.row, { borderColor: palette.silverMist }]}>
          <AppText weight="semibold">{d.code} · {d.title}</AppText>
          <AppText variant="caption">{d.primary ? t.primary : t.secondary}</AppText>
          <View style={doctorStyles.wrap}>
            {!d.primary ? <Chip label={t.primary} selected={false} onPress={() => makePrimary(d.code)} a11yLabel={`${t.primary}: ${d.code}`} /> : null}
            <Chip label={t.remove} selected={false} onPress={() => removeDx(d.code)} a11yLabel={`${t.remove} ${d.code}`} />
          </View>
        </View>
      )) : <AppText>{t.noDiagnosis}</AppText>}
      <Field label={t.searchIcd} value={icdQ} onChangeText={setIcdQ} onSubmitEditing={findIcd} returnKeyType="search" />
      <Button label={t.search} variant="secondary" loading={busy === 'icd'} disabled={!!busy || icdQ.trim().length < 2} onPress={findIcd} />
      {icd?.length === 0 ? <AppText>{t.noMatches}</AppText> : null}
      {icd?.map((c) => (
        <Pressable key={`${c.system ?? ''}${c.code}`} onPress={() => addDx(c)} accessibilityRole="button" accessibilityLabel={`${t.add} ${c.code} ${c.title}`}
          style={[doctorStyles.row, { borderColor: palette.silverMist }]}>
          <AppText><AppText weight="bold">{c.code}</AppText> {c.title}</AppText>
        </Pressable>
      ))}
    </Card>
  );

  const labCard = <LabOrderCard visitId={String(id)} indication={sections.presenting_complaint} />;
  const imgCard = <ImagingOrderCard visitId={String(id)} />;
  const rxCard = <><PrescribeCard visitId={String(id)} /><ConsultSafetyPanels visitId={String(id)} /></>;

  const finishCard = done ? (
    <Card>
      <AppText variant="headline" accessibilityRole="alert">{t.completed}</AppText>
      <Button label={t.back} onPress={() => router.back()} />
    </Card>
  ) : (
    <Card>
      <SectionTitle>{t.admit}</SectionTitle>
      {wardsFailed ? <><AppText accessibilityRole="alert" color={palette.danger}>{ct.wardsFail}</AppText><Button label={t.retry} variant="secondary" onPress={loadWards} /></> : null}
      <View style={doctorStyles.wrap}>
        {wards.map((w) => (
          <Chip key={w.id} label={`${w.name} · ${w.counts.free ?? 0} ${t.freeBeds}`} selected={ward === w.id}
            onPress={() => setWard(ward === w.id ? null : w.id)} />
        ))}
      </View>
      {ward ? <Field label={t.reason} value={admitReason} onChangeText={setAdmitReason} multiline /> : null}
      {confirming ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="bold" accessibilityRole="alert">{t.confirm}: {confirming === 'admit' ? t.admitAndComplete : t.completeDischarge}?</AppText>
          <View style={doctorStyles.wrap}>
            <Button label={t.confirm} loading={busy === 'complete'} disabled={!!busy || !noteRead} onPress={() => finish(confirming)} />
            <Button label={t.cancel} variant="secondary" disabled={!!busy} onPress={() => setConfirming(null)} />
          </View>
        </View>
      ) : (
        <View style={{ gap: space(2) }}>
          {ward ? <Button label={t.admitAndComplete} disabled={!!busy || !noteRead || admitReason.trim().length < 3} onPress={() => setConfirming('admit')} /> : null}
          <Button label={t.completeDischarge} variant={ward ? 'secondary' : 'primary'} disabled={!!busy || !noteRead} onPress={() => setConfirming('discharge')} />
        </View>
      )}
    </Card>
  );

  const errorLine = error ? <T size={14} weight="semibold" accessibilityRole="alert" color={tablet ? palette.danger : c.accent}>{t.error}: {error}</T> : null;

  const openPanel = <>{panel === 'dx' ? dxCard : panel === 'lab' ? labCard : panel === 'img' ? imgCard : panel === 'rx' ? rxCard : panel === 'admit' || done ? finishCard : null}<ConsultNotesPanel visitId={String(id)} /></>;
  const completeNow = () => {
    setPanel('admit');
    setConfirming(ward && admitReason.trim().length >= 3 ? 'admit' : 'discharge');
  };
  const actions = (kind: 'light' | 'dark') => (
    <>
      <ActionButton kind={kind} label={t.dr.orderLab} d={kind === 'light' ? ICON.lab : undefined} pressed={panel === 'lab'} onPress={() => toggle('lab')} style={kind === 'dark' ? styles.third : undefined} />
      <ActionButton kind={kind} label={ct.orderImaging} d={kind === 'light' ? ICON.lab : undefined} pressed={panel === 'img'} onPress={() => toggle('img')} style={kind === 'dark' ? styles.third : undefined} />
      <ActionButton kind={kind} label={t.dr.prescribe} d={kind === 'light' ? ICON.pill : undefined} pressed={panel === 'rx'} onPress={() => toggle('rx')} style={kind === 'dark' ? styles.third : undefined} />
      {kind === 'light' ? <ActionButton kind={kind} label={t.dr.admit} d={ICON.bed} pressed={panel === 'admit' && !confirming} onPress={() => { setConfirming(null); toggle('admit'); }} /> : null}
      {kind === 'light' && openChart ? <ActionButton kind={kind} label={t.dr.openChart} d={ICON.note} a11yLabel={`${t.chart}, ${p?.full_name ?? ''}`} onPress={openChart} /> : null}
      <ActionButton kind="primary" label={t.complete} disabled={!!busy || done || !noteRead} onPress={completeNow} style={kind === 'dark' ? styles.third : { marginLeft: 'auto' }} />
    </>
  );
  const screenOpts = <Stack.Screen options={tablet ? {} : { title: '' }} />;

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
