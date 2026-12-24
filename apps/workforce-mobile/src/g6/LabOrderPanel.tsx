/** One laboratory order on the phone: specimen, results and verification. A flag is always shown as a word, not only as a colour. */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { AppText, Button } from '../components';
import type { BadgeTone } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space, type } from '../theme';
import { ApiError, currentRequestLanguage } from '../api/client';
import { errorText, flagText } from '../consult/text';
import { FEATURE_READY } from '../medicuria/features';
import { P, useCan } from '../medicuria/permissions';
import { useT, type G6Strings } from '../i18n/g6';
import {
  collectSample, enterResult, errorMessage, getLabOrder, getLabTests, previewFlag, rangeOf, releaseResult, verifyResult,
  type LabFlag, type LabItem, type LabOrder, type LabParameter, type LabTest,
} from './api';
import { useRouter } from 'expo-router';
import { hhmm, Icon, ICONS, NavyHeader } from './ui';

export function flagWord(t: G6Strings, f: LabFlag | null | undefined): { word: string; tone: BadgeTone } {
  switch (f) {
    case 'L': return { word: t.low, tone: 'warning' };
    case 'H': return { word: t.high, tone: 'warning' };
    case 'LL': return { word: t.critLow, tone: 'danger' };
    case 'HH': return { word: t.critHigh, tone: 'danger' };
    case 'A': return { word: t.abnormal, tone: 'warning' };
    case 'AA': return { word: t.critical, tone: 'danger' };
    case 'N': return { word: t.normal, tone: 'success' };
    default: return { word: flagText(f, currentRequestLanguage()), tone: 'neutral' };
  }
}

export function statusWord(t: G6Strings, s: string): string {
  if (s === 'ordered') return t.colOrdered;
  if (s === 'collected' || s === 'in_progress') return t.colSample;
  if (s === 'resulted') return t.colResulted;
  if (s === 'verified' || s === 'released') return t.colVerified;
  return s;
}

export function useAnnounce() {
  const { speak, readAloud } = useA11y();
  return (msg: string) => {
    AccessibilityInfo.announceForAccessibility(msg);
    if (readAloud) speak(msg);
  };
}

/** Range text without the unit (the design shows unit in its own column). */
function rangeText(p: LabParameter): string {
  if (p.type === 'choice') return p.normal?.join(', ') ?? '—';
  const r = rangeOf(p);
  if (!r || (r.low == null && r.high == null)) return '—';
  if (r.low != null && r.high != null) return `${r.low} – ${r.high}`;
  return r.low != null ? `≥ ${r.low}` : `≤ ${r.high}`;
}

function useFlagColors() {
  const { palette } = useA11y();
  return (tone: BadgeTone, raw: boolean) => {
    if (!raw) return { fc: palette.slate, border: palette.silverMist };
    if (tone === 'danger') return { fc: palette.danger, border: '#FECDCA' };
    if (tone === 'warning') return { fc: palette.warning, border: '#FEDF89' };
    return { fc: palette.slate, border: palette.silverMist };
  };
}

function TableHead({ compact }: { compact: boolean }) {
  const t = useT();
  const { palette } = useA11y();
  if (compact) return null;
  const cell = (s: string, flex: number) => (
    <AppText variant="caption" weight="bold" color={palette.imperial} style={{ flex, letterSpacing: 0.8, textTransform: 'uppercase' }}>{s}</AppText>
  );
  return (
    <View style={[styles.grid, { backgroundColor: palette.primaryBg, paddingVertical: 12 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {cell(t.colTest, 2)}{cell(t.colResult, 1.2)}{cell(t.colUnit, 1)}{cell(t.normalRange, 1.4)}{cell(t.flag, 1)}
    </View>
  );
}

/** One parameter row; editable when `onChange` is given. */
function ParamRow({ p, value, flag, onChange, compact, testName }: {
  p: LabParameter | undefined; value: string; flag: LabFlag | null | undefined; onChange?: (v: string) => void; compact: boolean; testName: string;
}) {
  const t = useT();
  const { palette, textScale } = useA11y();
  const colorsFor = useFlagColors();
  const label = p?.label ?? testName;
  const f = flagWord(t, flag);
  const shown = value !== '';
  const c = colorsFor(f.tone, shown);
  const range = p ? rangeText(p) : '—';
  const unit = p?.unit ?? '';

  const valueCell = onChange && p?.type === 'choice' ? (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {(p.options ?? []).map((o) => {
        const sel = value === o;
        return (
          <Pressable key={o} onPress={() => onChange(o)} accessibilityRole="radio" accessibilityState={{ selected: sel }} accessibilityLabel={`${label}: ${o}`}
            style={[styles.chip, { borderColor: sel ? palette.techBlue : palette.silverMist, backgroundColor: sel ? palette.primaryBg : palette.white }]}>
            <AppText weight={sel ? 'bold' : 'regular'} color={palette.clinicalNavy}>{o}</AppText>
          </Pressable>
        );
      })}
    </View>
  ) : onChange ? (
    <TextInput value={value} onChangeText={onChange} keyboardType={p?.type === 'numeric' ? 'decimal-pad' : 'default'}
      accessibilityLabel={`${label}${unit ? `, ${unit}` : ''}, ${t.normalRange} ${range}${shown ? `, ${f.word}` : ''}`}
      style={[styles.input, { borderColor: c.border, color: palette.clinicalNavy, fontSize: 17 * textScale }]} />
  ) : (
    <AppText weight="bold" color={palette.clinicalNavy} style={{ fontSize: 17 * textScale }}>{value || '—'}</AppText>
  );

  const flagEl = shown ? <AppText variant="caption" weight="bold" color={c.fc}>{f.word}</AppText> : null;
  const a11y = onChange ? {} : { accessible: true, accessibilityLabel: `${label}: ${value}${unit ? ` ${unit}` : ''}, ${f.word}, ${t.normalRange} ${range}` };

  if (compact) {
    return (
      <View style={[styles.compactRow, { borderTopColor: palette.silverMist }]} {...a11y}>
        <View style={styles.between}><AppText weight="semibold" style={{ flexShrink: 1 }}>{label}</AppText>{flagEl}</View>
        <View style={styles.inline}>{valueCell}{unit ? <AppText variant="secondary">{unit}</AppText> : null}</View>
        <AppText variant="secondary">{t.normalRange}: {range}</AppText>
      </View>
    );
  }
  return (
    <View style={[styles.grid, { borderTopWidth: 1, borderTopColor: palette.silverMist, paddingVertical: 10 }]} {...a11y}>
      <AppText weight="semibold" style={{ flex: 2, fontSize: 15 * textScale }}>{label}</AppText>
      <View style={{ flex: 1.2, paddingRight: space(2) }}>{valueCell}</View>
      <AppText variant="secondary" style={{ flex: 1 }}>{unit}</AppText>
      <AppText variant="secondary" style={{ flex: 1.4 }}>{range}</AppText>
      <View style={{ flex: 1 }}>{flagEl}</View>
    </View>
  );
}

function ItemSection({ order, item, test, busy, act, compact }: {
  order: LabOrder; item: LabItem; test: LabTest | undefined; busy: string | null; compact: boolean;
  act: (key: string, fn: () => Promise<unknown>, okMsg: string) => Promise<void>;
}) {
  const canVerify = useCan(P.labVerify);
  const canRelease = useCan(P.labRelease);
  const t = useT();
  const { palette, textScale, language } = useA11y();
  const [values, setValues] = useState<Record<string, string>>({});
  const [comment, setComment] = useState(item.comment ?? '');
  const name = (item.test?.code ? `${item.test.code} · ` : '') + (item.test?.name ?? '-');
  const editable = item.status === 'collected' || item.status === 'in_progress';
  const params = (test?.parameters ?? []).filter((p) => !p.calc);

  function submit() {
    const out: Record<string, string | number> = {};
    for (const p of params) {
      const v = (values[p.key] ?? '').trim();
      if (v !== '') out[p.key] = p.type === 'numeric' ? Number(v.replace(',', '.')) : v;
    }
    return act(`s${item.id}`, () => enterResult(item.id, out, comment), `${t.submitted} ${name}`);
  }

  const rows = editable
    ? params.map((p) => (
      <ParamRow key={p.key} p={p} testName={name} compact={compact} value={values[p.key] ?? ''} flag={previewFlag(p, values[p.key] ?? '')}
        onChange={(v) => setValues((s) => ({ ...s, [p.key]: v }))} />
    ))
    : Object.entries(item.result ?? {}).map(([k, v]) => (
      <ParamRow key={k} p={test?.parameters.find((x) => x.key === k)} testName={k} compact={compact} value={String(v)} flag={item.flags?.[k]} />
    ));

  const info = (
    <View style={[styles.infoBox, { backgroundColor: palette.clinicalNavy }]}>
      <AppText variant="caption" weight="regular" color={palette.silverMist} style={{ lineHeight: 20 * textScale }}>
        {t.submitHintA}<AppText variant="caption" weight="bold" color={palette.glacier}>{t.submitHintB}</AppText>{t.submitHintC}
      </AppText>
    </View>
  );

  const aside = (
    <View style={[styles.aside, compact ? null : { width: 300 }]}>
      {editable || item.comment ? (
        <View style={[styles.panel, { backgroundColor: palette.white, borderColor: palette.silverMist }]}>
          <AppText variant="caption" weight="bold" style={{ letterSpacing: 0.8, textTransform: 'uppercase' }}>{t.comment}</AppText>
          {editable ? (
            <TextInput value={comment} onChangeText={setComment} accessibilityLabel={`${t.comment}: ${name}`} multiline textAlignVertical="top"
              style={[styles.textarea, { borderColor: palette.silverMist, color: palette.nightNavy, fontSize: type.secondary * textScale }]} />
          ) : <AppText variant="secondary">{item.comment}</AppText>}
        </View>
      ) : null}
      {editable || item.status === 'resulted' ? info : null}
      {/* Collection (identity check + label read-back) and per-analyte entry with unit and specimen id live in src/lab/SpecimenPanel, shown above
          this panel on the same screen; this panel's one-call versions cannot carry those checks, so they stay off and point there instead. */}
      {(item.status === 'ordered' && !FEATURE_READY.labCollect) || (editable && !FEATURE_READY.labResultEntry) ? (
        <AppText variant="caption">{language === 'fr'
          ? 'Prélèvement et saisie des résultats : section Échantillons ci-dessus (contrôle d’identité, relecture d’étiquette, unité par paramètre).'
          : 'Collect the specimen and enter results in the Specimens section above (identity check, label read-back, unit per analyte).'}</AppText>
      ) : null}
      {item.status === 'ordered' && FEATURE_READY.labCollect ? (
        <Button label={t.collect} loading={busy === 'collect'} disabled={!!busy} accessibilityLabel={`${t.collect}: ${name}`}
          onPress={() => act('collect', () => collectSample(order.number, [item.id]), `${t.collected} ${order.patient?.full_name ?? order.number}`)} />
      ) : null}
      {editable && FEATURE_READY.labResultEntry ? (
        <Button label={t.submitVerify} loading={busy === `s${item.id}`} disabled={!!busy || !params.length} accessibilityLabel={`${t.submitVerify}: ${name}`}
          onPress={submit} style={styles.big} />
      ) : null}
      {item.status === 'resulted' && canVerify ? (
        <Button label={t.verify} loading={busy === `v${item.id}`} disabled={!!busy} accessibilityLabel={`${t.verify}: ${name}`}
          onPress={() => act(`v${item.id}`, () => verifyResult(item.id), `${t.verified} ${name}`)} style={styles.big} />
      ) : null}
      {item.status === 'verified' && canRelease ? (
        <Button label={t.release} loading={busy === `r${item.id}`} disabled={!!busy} accessibilityLabel={`${t.release}: ${name}`}
          onPress={() => act(`r${item.id}`, () => releaseResult(item.id), `${t.released} ${name}`)} style={styles.big} />
      ) : null}
    </View>
  );

  return (
    <View style={{ gap: space(3) }}>
      {order.items.length > 1 ? (
        <AppText variant="headline" accessibilityRole="header">{name} · {statusWord(t, item.status)}{item.is_critical ? ` · ${t.critical}` : ''}</AppText>
      ) : item.is_critical ? <AppText weight="bold" color={palette.danger} accessibilityRole="alert">{t.critical}</AppText> : null}
      <View style={[compact ? styles.col : styles.split]}>
        <View style={[styles.table, { backgroundColor: palette.white, borderColor: palette.silverMist }, compact ? null : { flex: 1 }]}>
          <TableHead compact={compact} />
          {rows.length ? rows : (
            <View style={{ padding: 18 }}><AppText variant="secondary">{statusWord(t, item.status)}</AppText></View>
          )}
        </View>
        {aside}
      </View>
    </View>
  );
}

/** Full lab order in the result-entry layout: collect sample, enter results, verify (second technician), release. */
export function LabOrderPanel({ number, onChanged }: { number: string; onChanged?: () => void }) {
  const t = useT();
  const { palette, haptic, language } = useA11y();
  const { width } = useWindowDimensions();
  const compact = width < 768;
  const announce = useAnnounce();
  const router = useRouter();
  const [order, setOrder] = useState<LabOrder | null>(null);
  const [tests, setTests] = useState<LabTest[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, ts] = await Promise.all([getLabOrder(number), getLabTests().catch(() => [] as LabTest[])]);
      setOrder(o);
      setTests(ts);
      setError(null);
    } catch {
      setError(t.loadError);
    }
  }, [number, t.loadError]);

// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function act(key: string, fn: () => Promise<unknown>, okMsg: string) {
    setBusy(key);
    setError(null);
    try {
      await fn();
      haptic('tap');
      announce(okMsg);
      await load();
      onChanged?.();
    } catch (e) {
      // Server enforces the second-technician rule: show its message as-is.
      const msg = (e instanceof ApiError ? errorMessage(e.data) : null) ?? errorText(e, language);
      setError(msg);
      announce(`${t.error}: ${msg}`);
    } finally {
      setBusy(null);
    }
  }

  if (!order) return <View style={{ padding: space(4) }}><AppText accessibilityRole={error ? 'alert' : undefined}>{error ?? '…'}</AppText></View>;

  const first = order.items.find((i) => i.specimen_id || i.collected_at) ?? order.items[0];
  const firstTest = tests.find((x) => x.id === first?.test?.id);
  const kicker = [
    first?.specimen_id ? `${t.sample} ${first.specimen_id}` : `${t.order} ${order.number}`,
    firstTest?.specimen,
    first?.collected_at ? `${t.taken} ${hhmm(first.collected_at)}` : null,
  ].filter(Boolean).join(' · ');
  const testNames = order.items.map((i) => i.test?.name).filter(Boolean).join(', ');

  return (
    <View>
      <NavyHeader kicker={kicker} title={`${testNames || '—'} · ${order.patient?.full_name ?? '—'}`}
        left={(
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(staff)/lab' as never))} accessibilityRole="button" accessibilityLabel={t.back}
            style={[styles.back, { backgroundColor: palette.imperial }]}>
            <Icon d={ICONS.back} size={22} color={palette.glacier} />
          </Pressable>
        )} />
      <View style={{ paddingHorizontal: compact ? space(4) : 28, paddingVertical: compact ? space(4) : 22, gap: space(5) }}>
        <AppText variant="secondary">
          {order.ticket ? <AppText variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>{order.ticket}</AppText> : null}
          {order.ticket ? ' · ' : ''}{order.patient?.medical_id ?? ''}
          {order.ordered_by ? ` · ${t.orderedBy}: ${order.ordered_by.name}` : ''}
          {order.priority !== 'routine' ? ` · ${order.priority === 'stat' ? t.stat : t.urgent}` : ''}
          {order.clinical_notes ? ` · ${t.notes}: ${order.clinical_notes}` : ''}
        </AppText>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap' }}>
          {order.payment_status ? <View style={{ paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: (order.payment_status === 'paid') ? palette.successBg : palette.dangerBg }}>
            <AppText variant="caption" weight="bold" color={(order.payment_status === 'paid') ? palette.success : palette.danger}>{order.payment_status === 'paid' ? t.paid : t.notPaid}</AppText>
          </View> : null}
          {/* Print removed: it opened the old OPES /api/v1/lab/orders/{n}/print path, which Medicuria does not serve. */}
        </View>
        {error ? <AppText accessibilityRole="alert" color={palette.danger}>{t.error}: {error}</AppText> : null}
        {order.items.map((item) => (
          <ItemSection key={`${item.id}-${item.status}`} order={order} item={item} test={tests.find((x) => x.id === item.test?.id)} busy={busy} act={act} compact={compact} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) },
  inline: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  split: { flexDirection: 'row', gap: 20, alignItems: 'flex-start' },
  col: { gap: 14 },
  table: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  grid: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 },
  compactRow: { borderTopWidth: 1, paddingHorizontal: 16, paddingVertical: 12, gap: 6 },
  aside: { gap: 14 },
  panel: { borderWidth: 1, borderRadius: 20, padding: 16, gap: 8 },
  infoBox: { borderRadius: 20, padding: 16 },
  textarea: { minHeight: 120, borderWidth: 1, borderRadius: 12, padding: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chip: { minHeight: minTarget, minWidth: minTarget, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: space(3), justifyContent: 'center' },
  input: { width: 110, maxWidth: '100%', minHeight: minTarget, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 12, fontWeight: '700' },
  big: { minHeight: 56, borderRadius: 16 },
  back: { width: minTarget, height: minTarget, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
