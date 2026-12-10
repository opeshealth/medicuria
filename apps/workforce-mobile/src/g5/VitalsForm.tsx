import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { AppText, Button } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { fonts, minTarget, space } from '../theme';
import { ApiError } from '../api/client';
import { useT } from '../i18n/g5';
import {
  errorMessage, getItem, localTews, newIdempotencyKey, previewTews, saveVitals, tewsBreakdown,
  ackRedFlags, getRedFlags,
  type Avpu, type Mobility, type RedFlagBoard, type TewsPart, type TewsResult, type VitalsInput, type WorkItem,
} from './api';
import { Choices, num } from './ui';
import { Icon, ICON } from './icons';

type Key = 'temp' | 'pulse' | 'bp_sys' | 'bp_dia' | 'spo2' | 'rr' | 'weight' | 'height';
/** Server validation ranges (VitalsInput in docs/api/openapi.yaml). */
const RANGE: Record<Key, [number, number]> = {
  temp: [25, 45], pulse: [20, 300], bp_sys: [40, 300], bp_dia: [20, 200], spo2: [30, 100], rr: [0, 120], weight: [0, 500], height: [0, 300],
};
/** Which TEWS part a field feeds (for the highlighted border). */
const PART: Partial<Record<Key, TewsPart>> = { temp: 'temp', pulse: 'hr', rr: 'rr', bp_sys: 'sbp' };

export function VitalsForm({ id, onSaved }: { id: string; onSaved?: (item: WorkItem) => void }) {
  const t = useT();
  const { palette, speak, readAloud, haptic, highContrast, textScale } = useA11y();
  const wide = useWindowDimensions().width >= 768;
  const [item, setItem] = useState<WorkItem | null>(null);
  const [red, setRed] = useState<RedFlagBoard | null>(null);
  const [acked, setAcked] = useState<RedFlagBoard['ack'] | null>(null);
  const [readback, setReadback] = useState('');
  const [ackBusy, setAckBusy] = useState(false);
  const [vals, setVals] = useState<Record<Key, string>>({ temp: '', pulse: '', bp_sys: '', bp_dia: '', spo2: '', rr: '', weight: '', height: '' });
  const [mobility, setMobility] = useState<Mobility[]>([]);
  const [avpu, setAvpu] = useState<Avpu[]>([]);
  const [trauma, setTrauma] = useState<boolean | undefined>(undefined);
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [preview, setPreview] = useState<TewsResult | null>(null);
  const [saved, setSaved] = useState<WorkItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per attempt at saving this form: a retry after a network error is not saved twice.
  const keyRef = useRef(newIdempotencyKey());
  const lastColour = useRef<string | null>(null);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    setItem(null); setSaved(null); setError(null); keyRef.current = newIdempotencyKey();
    getItem(id).then(setItem).catch(() => setError(t.loadError));
    getRedFlags(id).then((b) => {
      setRed(b);
      setAcked(b?.ack ?? null);
    }).catch(() => setRed(null));
  }, [id, t.loadError]);

  async function acknowledgeFlags() {
    if (!id || !red?.flags?.length || readback.trim().length < 8) return;
    setAckBusy(true);
    try {
      await ackRedFlags(id, red.flags.map((f) => f.id), readback.trim());
      haptic('tap');
      setAcked({ name: 'me', at: new Date().toISOString() });
      setReadback('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.loadError);
    } finally { setAckBusy(false); }
  }

  const errors = useMemo(() => {
    const e: Partial<Record<Key, string>> = {};
    (Object.keys(RANGE) as Key[]).forEach((k) => {
      const n = num(vals[k]);
      if (vals[k] !== '' && (n === undefined || n < RANGE[k][0] || n > RANGE[k][1])) e[k] = `${t.outOfRange} ${RANGE[k][0]}–${RANGE[k][1]}`;
    });
    return e;
  }, [vals, t.outOfRange]);

  const input: VitalsInput = useMemo(() => {
    const v: VitalsInput = {};
    (Object.keys(RANGE) as Key[]).forEach((k) => { const n = num(vals[k]); if (n !== undefined && !errors[k]) v[k] = n; });
    if (mobility[0]) v.mobility = mobility[0];
    if (avpu[0]) v.avpu = avpu[0];
    if (trauma !== undefined) v.trauma = trauma;
    if (override) { v.priority = 'emergency'; v.discriminator = 'red'; }
    return v;
  }, [vals, mobility, avpu, trauma, override, errors]);

  const parts = useMemo(() => tewsBreakdown(input), [input]);

  // Live preview: instant device estimate, then the server's rules (debounced).
  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview(localTews(input));
    const h = setTimeout(() => { previewTews(id, input).then(setPreview).catch(() => undefined); }, 500);
    return () => clearTimeout(h);
  }, [id, input]);

  useEffect(() => {
    if (!preview || preview.colour === lastColour.current) return;
    lastColour.current = preview.colour;
    AccessibilityInfo.announceForAccessibility(`${t.tews} ${preview.score}, ${t.acuity[preview.colour]}`);
  }, [preview, t]);

  async function save() {
    if (override && overrideReason.trim().length < 3) return;
    setBusy(true); setError(null);
    try {
      const r = await saveVitals(id, input, keyRef.current, override && overrideReason.trim() ? overrideReason.trim() : undefined);
      setSaved(r);
      keyRef.current = newIdempotencyKey();
      const msg = `${t.saved} ${r.ticket}. ${r.acuity ? t.acuity[r.acuity] : ''}`;
      AccessibilityInfo.announceForAccessibility(msg);
      haptic('next');
      if (readAloud) speak(msg);
      onSaved?.(r);
    } catch (e) {
      if (e instanceof ApiError) keyRef.current = newIdempotencyKey(); // server answered: a changed form gets a new key
      const msg = e instanceof ApiError && (e.status === 409 || e.status === 422) ? errorMessage(e.data) ?? t.saveError : t.saveError;
      setError(msg);
      AccessibilityInfo.announceForAccessibility(msg);
    } finally {
      setBusy(false);
    }
  }

  const set = (k: Key) => (v: string) => setVals((s) => ({ ...s, [k]: v }));
  const pointsOf = (k: Key) => { const p = PART[k]; return p ? parts.find((x) => x.key === p)?.points ?? 0 : 0; };

  const valueInput = (k: Key, label: string, flex = true) => (
    <TextInput
      testID={`vital-${k}`}
      value={vals[k]}
      onChangeText={set(k)}
      accessibilityLabel={label}
      accessibilityHint={errors[k] ?? undefined}
      keyboardType="decimal-pad"
      placeholder="—"
      placeholderTextColor={palette.steelGrey}
      style={[styles.value, flex && { flex: 1 }, { fontSize: 30 * textScale, color: errors[k] ? palette.danger : palette.nightNavy, fontFamily: fonts.bold }]}
    />
  );

  const card = (k: Key | 'bp', label: string, icon: string, unit: string) => {
    const err = k === 'bp' ? errors.bp_sys ?? errors.bp_dia : errors[k];
    const hot = (k === 'bp' ? pointsOf('bp_sys') : pointsOf(k)) > 0;
    const border = err ? palette.danger : hot ? palette.signalBlue : highContrast ? '#000000' : palette.silverMist;
    return (
      <View key={k} style={[styles.vital, k === 'bp' && !wide ? styles.full : styles.half, { borderColor: border, borderWidth: hot || err ? 2 : 1.5, backgroundColor: palette.white }]}>
        <View style={styles.labelRow}>
          <Icon d={icon} size={18} color={palette.slate} />
          <AppText variant="caption" weight="semibold" color={palette.slate} style={{ flex: 1 }}>{label}</AppText>
        </View>
        <View style={styles.valueRow}>
          {k === 'bp' ? (
            <>
              {valueInput('bp_sys', t.bpSys)}
              <AppText weight="bold" style={{ fontSize: 30 * textScale, lineHeight: 36 * textScale }}>/</AppText>
              {valueInput('bp_dia', t.bpDia)}
            </>
          ) : valueInput(k, label)}
          <AppText variant="secondary" color={palette.slate}>{unit}</AppText>
        </View>
        {err ? <AppText variant="caption" color={palette.danger}>{err}</AppText> : null}
      </View>
    );
  };

  const colour = saved?.acuity ?? preview?.colour ?? null;
  const pill = colour ? ({
    red: [palette.dangerBg, palette.danger], orange: [palette.warningBg, palette.warning], yellow: [palette.warningBg, palette.warning],
    green: [palette.successBg, palette.success], blue: [palette.primaryBg, palette.techBlue],
  } as const)[colour] : null;
  const counted = parts.filter((p) => p.points > 0);
  const other = (preview?.score ?? 0) - counted.reduce((a, p) => a + p.points, 0);
  const scoreLabel = colour ? `${t.tews} ${preview?.score ?? 0}, ${t.acuity[colour]}${t.target[colour] ? `, ${t.target[colour]}` : ''}` : t.tews;

  const redFlagCard = red?.flags?.length ? (
    <View accessible accessibilityRole="alert" accessibilityLabel={t.redFlagBanner}
      style={{ borderRadius: 14, borderWidth: highContrast ? 2 : 1.5, borderColor: palette.danger, backgroundColor: palette.dangerBg, padding: space(3), gap: space(1.5) }}>
      <AppText weight="bold" color={highContrast ? '#000000' : palette.danger}>{t.redFlagBanner}</AppText>
      {red.flags.map((f) => (
        <View key={f.id} style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
          <AppText variant="caption" weight="bold" color={highContrast ? '#000000' : palette.danger}>{'•'}</AppText>
          <AppText variant="caption" color={highContrast ? '#000000' : palette.danger} style={{ flexShrink: 1 }}>{f.cite}</AppText>
        </View>
      ))}
      {acked ? (
        <AppText variant="caption" color={highContrast ? '#000000' : palette.slate}>{t.redFlagAckedBy} {acked.name ?? ''}{acked.at ? ` · ${new Date(acked.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : ''}</AppText>
      ) : (
        <>
          <TextInput
            value={readback}
            onChangeText={setReadback}
            multiline
            accessibilityLabel={t.redFlagReadback}
            placeholder={t.redFlagReadback}
            placeholderTextColor={palette.steelGrey}
            style={{ minHeight: 46, padding: 10, borderRadius: 10, borderWidth: 1.5, borderColor: palette.danger, color: palette.nightNavy, textAlignVertical: 'top', backgroundColor: palette.white }} />
          <Pressable accessibilityRole="button" accessibilityLabel={t.redFlagAck} disabled={ackBusy || readback.trim().length < 8} onPress={acknowledgeFlags}
            style={({ pressed }) => [{ minHeight: minTarget, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: palette.danger, backgroundColor: pressed || readback.trim().length < 8 ? 'transparent' : palette.danger, opacity: ackBusy || readback.trim().length < 8 ? 0.55 : 1 }]}>
            <AppText weight="bold" color={readback.trim().length >= 8 && !highContrast ? palette.white : palette.danger}>{t.redFlagAck}</AppText>
          </Pressable>
        </>
      )}
    </View>
  ) : null;

  const tewsCard = (
    <View style={[styles.tews, { backgroundColor: palette.nightNavy, borderWidth: highContrast ? 2 : 0, borderColor: '#FFFFFF' }]}
      accessible accessibilityLiveRegion="polite" accessibilityLabel={scoreLabel}>
      <AppText variant="caption" weight="semibold" color={highContrast ? '#FFFFFF' : palette.softSteel} style={{ letterSpacing: 1, textTransform: 'uppercase' }}>{t.tewsLive}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(2) }}>
        <AppText weight="bold" color={palette.white} style={{ fontSize: 64 * textScale, lineHeight: 68 * textScale }}>{preview?.score ?? 0}</AppText>
        <AppText color={palette.softSteel === '#000000' ? '#FFFFFF' : palette.softSteel}>{t.points}</AppText>
      </View>
      {colour && pill ? (
        <View style={[styles.pill, { backgroundColor: pill[0], borderColor: pill[1] }]}>
          <AppText variant="headline" weight="bold" color={pill[1]} center>
            {t.acuity[colour]}{t.target[colour] ? ` · ${t.target[colour]}` : ''}
          </AppText>
        </View>
      ) : null}
      <View style={{ gap: space(1) }}>
        {counted.map((p) => (
          <View key={p.key} style={styles.between}>
            <AppText variant="caption" weight="regular" color={palette.white}>{t.part[p.key]}</AppText>
            <AppText variant="caption" weight="bold" color={palette.white}>+{p.points}</AppText>
          </View>
        ))}
        <View style={styles.between}>
          <AppText variant="caption" weight="regular" color={palette.white}>{t.otherSigns}</AppText>
          <AppText variant="caption" weight="bold" color={palette.white}>{other > 0 ? `+${other}` : '0'}</AppText>
        </View>
      </View>
      <AppText variant="caption" weight="regular" color={palette.white}>
        {saved ? `${t.savedResult}: ${saved.acuity_label ?? (colour ? t.acuity[colour] : '')}` : preview?.source === 'server' ? t.previewServer : t.previewDevice}
      </AppText>
      {preview?.overrides.map((o) => <AppText key={o} variant="caption" color={palette.white}>{o}</AppText>)}
    </View>
  );

  const actions = (
    <>
      <Pressable
        onPress={() => { haptic('tap'); setOverride((o) => !o); }}
        accessibilityRole="switch"
        accessibilityState={{ checked: override }}
        accessibilityLabel={t.override}
        accessibilityHint={t.overrideHint}
        style={[styles.overrideBtn, { borderColor: override ? palette.danger : palette.silverMist, borderWidth: override ? 2 : 1, backgroundColor: override ? palette.dangerBg : palette.white }]}
      >
        <AppText weight="semibold" color={palette.danger} center style={{ fontSize: 15 * textScale }}>{override ? `✓ ${t.overrideOn}` : t.overrideBtn}</AppText>
      </Pressable>
      {override ? (
        <TextInput
          value={overrideReason}
          onChangeText={setOverrideReason}
          multiline
          accessibilityLabel={t.overrideReason}
          placeholder={t.overrideReason}
          placeholderTextColor={palette.steelGrey}
          style={{ minHeight: 48, padding: 10, borderRadius: 10, borderWidth: 1.5, borderColor: palette.danger, color: palette.nightNavy, textAlignVertical: 'top', backgroundColor: palette.white, fontSize: 15 * textScale }} />
      ) : null}
      <View style={wide ? { marginTop: 'auto' } : undefined}>
        <Button label={t.save} onPress={save} loading={busy} disabled={busy || !item || Object.keys(errors).length > 0 || (override && overrideReason.trim().length < 3) || !!saved} variant={override ? 'danger' : 'primary'} />
      </View>
    </>
  );

  const main = (
    <View style={{ gap: space(4), flex: wide ? 1 : undefined, minWidth: 0 }}>
      {item ? (
        <View>
          <AppText variant="title" accessibilityRole="header">{item.patient_name} · {item.ticket}</AppText>
          <AppText variant="secondary" color={palette.slate}>
            {[item.gender, item.age != null ? `${item.age} ${t.years}` : null, item.chief_complaint, item.department ?? item.visit_type].filter(Boolean).join(' · ')}
          </AppText>
        </View>
      ) : null}
      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
      <View style={styles.grid}>
        {card('temp', t.v.temp, ICON.thermo, '°C')}
        {card('pulse', t.v.hr, ICON.heart, 'bpm')}
        {card('bp', t.v.bp, ICON.pulse, 'mmHg')}
        {card('spo2', t.v.spo2, ICON.drop, '%')}
        {card('rr', t.v.rr, ICON.wind, '/min')}
        {card('weight', t.v.weight, ICON.weight, 'kg')}
        {card('height', t.v.height, ICON.ruler, 'cm')}
      </View>
      <Choices label={t.mobility} value={mobility} onChange={setMobility}
        options={(['walking', 'with_help', 'stretcher'] as Mobility[]).map((m) => ({ value: m, label: t.mob[m] }))} />
      <Choices label={t.avpu} value={avpu} onChange={setAvpu}
        options={(['alert', 'confused', 'voice', 'pain', 'unresponsive'] as Avpu[]).map((a) => ({ value: a, label: t.av[a] }))} />
      <Choices label={t.trauma} value={trauma === undefined ? [] : [trauma ? 'yes' : 'no']} onChange={(v) => setTrauma(v[0] === undefined ? undefined : v[0] === 'yes')}
        options={[{ value: 'no', label: t.no }, { value: 'yes', label: t.yes }]} />
    </View>
  );

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', gap: space(5) }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space(6) }} keyboardShouldPersistTaps="handled">
          {redFlagCard}
          {main}
        </ScrollView>
        <ScrollView style={{ width: 290, maxWidth: '40%', flexGrow: 0 }} contentContainerStyle={{ gap: space(3), flexGrow: 1 }}>
          {tewsCard}
          {actions}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space(4), padding: space(4), paddingBottom: space(8) }}>
      {redFlagCard}
      {main}
      {tewsCard}
      {actions}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  half: { flexGrow: 1, flexBasis: '40%', minWidth: 132 },
  full: { flexBasis: '100%' },
  vital: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  value: { minHeight: minTarget, padding: 0, minWidth: 40 },
  tews: { borderRadius: 22, padding: space(5), gap: space(3) },
  pill: { minHeight: 54, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(2) },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  overrideBtn: { minHeight: minTarget, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(3) },
});

