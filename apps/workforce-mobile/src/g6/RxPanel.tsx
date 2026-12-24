import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { AppText, Button } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space, type } from '../theme';
import { useT } from '../i18n/g6';
import { useAnnounce } from './LabOrderPanel';
import { dispense, getPrescription, searchStock, USE_MOCKS, type Batch, type FormularyItem, type Prescription } from './api';
import { namer, type Namer } from '../drawn/wire/pharmacy/kit';
import { DispenseFlow } from '../pharmacy/DispenseFlow';
import { pharmacyError } from '../pharmacy/text';
import { hhmm, Icon, ICONS, mmYYYY, num, Pill, StepButton } from './ui';
import { FEATURE_READY } from '../medicuria/features';

const usable = (b: Batch) => !b.expired && b.quantity > 0;

/** Prescription detail (design: PharmacyTablet main pane): lines with batch / expiry / stock, quantity stepper, dispense & counsel. */
export function RxPanel({ number, onChanged }: { number: string; onChanged?: () => void }) {
  const t = useT();
  const { palette, haptic, textScale, language } = useA11y();
  /** Against Medicuria, dispensing is the step-by-step flow; the one-call stepper below is the mock design only. */
  const stepFlow = !USE_MOCKS && FEATURE_READY.pharmacyDispense;
  const [stockError, setStockError] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const compact = width < 768;
  const announce = useAnnounce();
  const [rx, setRx] = useState<Prescription | null>(null);
  const [batches, setBatches] = useState<Record<number, Batch[]>>({});
  const [stockItem, setStockItem] = useState<Record<number, FormularyItem | undefined>>({});
  const [chosen, setChosen] = useState<Record<number, number>>({});
  const [qty, setQty] = useState<Record<number, number>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The lines carry the product code; people read the name of the medicine.
  const [nameOf, setNameOf] = useState<Namer | null>(null);
  useEffect(() => {
    if (USE_MOCKS) return;
    let live = true;
    namer({ desk: '', lang: language === 'fr' ? 'fr' : 'en', userId: '' }).then((f) => { if (live) setNameOf(() => f); }, () => undefined);
    return () => { live = false; };
  }, [language]);
  const named = (code: string) => (nameOf ? nameOf(code) : code);

  const load = useCallback(async () => {
    try {
      const r = await getPrescription(number);
      setRx(r);
      setError(null);
      const map: Record<number, Batch[]> = {};
      const fi: Record<number, FormularyItem | undefined> = {};
      const pick: Record<number, number> = {};
      const q: Record<number, number> = {};
      let stockFail: string | null = null;
      await Promise.all(r.items.map(async (it) => {
        const term = USE_MOCKS ? (it.medicine ?? '').split(' ')[0] : (it.medicine ?? '');
        // A failed stock read is shown under the lines, not treated as "no stock".
        const items = await searchStock(term).catch((e: unknown) => { stockFail = pharmacyError(e, language === 'fr' ? 'fr' : 'en'); return [] as FormularyItem[]; });
        // Mocks link by formulary id; Medicuria lines carry the product code as the medicine.
        const f = USE_MOCKS ? items.find((x) => x.id === it.formulary_item_id) : items.find((x) => x.code === it.medicine);
        fi[it.id] = f;
        const bs = (f?.batches ?? []).slice().sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)); // FEFO
        map[it.id] = bs;
        const first = bs.find(usable);
        if (first) pick[it.id] = first.id;
        q[it.id] = Math.max(0, it.quantity - it.quantity_dispensed);
      }));
      setBatches(map);
      setStockItem(fi);
      setChosen(pick);
      setQty(q);
      setStockError(stockFail);
    } catch (e) {
      setError(USE_MOCKS ? t.loadError : pharmacyError(e, language === 'fr' ? 'fr' : 'en'));
    }
  }, [number, t.loadError, language]);

// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function submit() {
    if (!rx) return;
    setBusy(true);
    setError(null);
    try {
      const lines = rx.items
        .map((it) => ({ prescription_item_id: it.id, quantity: qty[it.id] ?? 0, stock_batch_id: chosen[it.id] ?? null }))
        .filter((l) => l.quantity > 0);
      const updated = await dispense(rx.number, lines, notes);
      setRx(updated);
      haptic('tap');
      announce(`${t.dispensedOk} ${rx.number}`);
      onChanged?.();
      await load();
    } catch (e) {
      const msg = pharmacyError(e, language === 'fr' ? 'fr' : 'en');
      setError(msg);
      announce(`${t.error}: ${msg}`);
    } finally {
      setBusy(false);
    }
  }

  if (!rx) return <AppText accessibilityRole={error ? 'alert' : undefined}>{error ?? '…'}</AppText>;
  const open = rx.status === 'issued' || rx.status === 'partially_dispensed';
  const meta = [
    rx.prescriber ? `${t.prescribedBy} ${rx.prescriber}` : null,
    hhmm(rx.signed_at) || null,
    rx.payment_cleared == null ? null : rx.payment_cleared ? t.paid : t.notPaid,
  ].filter(Boolean).join(' · ');

  const lowLines = rx.items.map((it) => {
    const f = stockItem[it.id];
    return f && f.reorder_level != null && f.on_hand <= f.reorder_level ? t.lowAlert(it.medicine ? named(it.medicine) : f.generic_name, f.on_hand, f.reorder_level) : null;
  }).filter((x): x is string => !!x);

  return (
    <View style={{ gap: 16 }}>
      <View style={styles.top}>
        <View style={{ flexShrink: 1, gap: 2 }}>
          <AppText variant="title" accessibilityRole="header">
            {rx.patient.name ?? '—'}{rx.ticket ? ' · ' : ''}
            {rx.ticket ? <AppText variant="title" style={{ fontVariant: ['tabular-nums'] }}>{rx.ticket}</AppText> : null}
          </AppText>
          <AppText variant="secondary">{meta}</AppText>
          <AppText variant="caption" weight="regular" style={{ fontVariant: ['tabular-nums'] }}>{rx.number}{rx.patient.medical_id ? ` · ${rx.patient.medical_id}` : ''}</AppText>
        </View>
        {rx.warnings.length ? (
          <Pill label={`${t.warnings} · ${rx.warnings.length}`} fg={palette.danger} bg={palette.dangerBg} bd="#FECDCA" />
        ) : USE_MOCKS ? (
          <Pill label={t.noInteractions} fg={palette.techBlue} bg={palette.primaryBg} />
        ) : null /* The pharmacy queue carries no interaction check, so none is claimed. */}
      </View>

      {rx.warnings.length ? (
        <View accessibilityRole="alert" style={[styles.note, { backgroundColor: palette.dangerBg, borderColor: '#FECDCA' }]}>
          <Icon d={ICONS.warn} size={22} color={palette.danger} />
          <View style={{ flex: 1 }}>
            {rx.warnings.map((w, i) => (
              <AppText key={i} variant="secondary" color={palette.danger}>{typeof w === 'string' ? w : (w as { message?: string }).message ?? JSON.stringify(w)}</AppText>
            ))}
          </View>
        </View>
      ) : null}
      {rx.notes ? <AppText variant="secondary">{rx.notes}</AppText> : null}

      {rx.items.map((it) => {
        const bs = batches[it.id] ?? [];
        const sel = bs.find((b) => b.id === chosen[it.id]);
        const stock = bs.filter(usable).reduce((s, b) => s + b.quantity, 0);
        const remaining = Math.max(0, it.quantity - it.quantity_dispensed);
        const canEdit = open && remaining > 0 && !stepFlow;
        const q = qty[it.id] ?? 0;
        const sig = it.directions ?? [it.dose, it.frequency, it.duration_days ? `${it.duration_days} d` : null].filter(Boolean).join(' · ');
        const setQ = (n: number) => setQty((s) => ({ ...s, [it.id]: Math.max(0, Math.min(remaining, n)) }));
        return (
          <View key={it.id} style={[styles.item, { backgroundColor: palette.white, borderColor: palette.silverMist }, compact ? { flexWrap: 'wrap' } : null]}>
            <Icon d={ICONS.pill} size={28} color={palette.slate} />
            <View style={{ flex: 1, minWidth: 180, gap: 4 }}>
              <AppText weight="semibold" style={{ fontSize: 17 * textScale }}>{it.medicine ? named(it.medicine) : '—'}</AppText>
              {sig ? <AppText variant="secondary">{sig}</AppText> : null}
              <AppText variant="caption" weight="regular" color={palette.clinicalNavy}>
                {sel ? (
                  <>
                    {t.batch} <AppText variant="caption" weight="bold" color={palette.clinicalNavy} style={{ fontVariant: ['tabular-nums'] }}>{sel.batch_no}</AppText>
                    {` · ${t.expires.toLowerCase()} ${mmYYYY(sel.expiry_date)} · `}
                  </>
                ) : null}
                {num(stock)} {t.inStock.toLowerCase()}
              </AppText>
              {!bs.some(usable) && canEdit ? <AppText variant="caption" weight="bold" color={palette.danger}>{t.noBatch}</AppText> : null}
              {!canEdit ? <AppText variant="caption" weight="regular">{it.quantity_dispensed} {t.dispensedOf} {it.quantity}</AppText> : null}
              {canEdit && bs.filter(usable).length > 1 ? (
                <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={`${t.batch}: ${it.medicine ? named(it.medicine) : ''}`}>
                  {bs.map((b) => {
                    const on = chosen[it.id] === b.id;
                    const ok = usable(b);
                    return (
                      <Pressable key={b.id} disabled={!ok} onPress={() => setChosen((c) => ({ ...c, [it.id]: b.id }))}
                        accessibilityRole="radio" accessibilityState={{ selected: on, disabled: !ok }}
                        accessibilityLabel={`${t.batch} ${b.batch_no}, ${b.expired ? t.expired : `${t.expires} ${b.expiry_date}`}, ${b.quantity} ${t.onHand}`}
                        style={[styles.chip, { borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white, opacity: ok ? 1 : 0.5 }]}>
                        <AppText variant="caption" weight={on ? 'bold' : 'regular'} color={palette.clinicalNavy} style={{ fontVariant: ['tabular-nums'] }}>{b.batch_no}</AppText>
                        <AppText variant="caption" weight="regular">{b.expired ? t.expired : mmYYYY(b.expiry_date)} · {num(b.quantity)}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
            {canEdit ? (
              <View style={styles.stepper} accessibilityLabel={`${t.qty}: ${it.medicine ? named(it.medicine) : ''}`}>
                <StepButton label={`${t.fewer}: ${it.medicine ? named(it.medicine) : ''}`} glyph="−" onPress={() => setQ(q - 1)} disabled={q <= 0} />
                <View style={{ width: 54 }} accessible accessibilityLabel={`${t.qty} ${q}`} accessibilityLiveRegion="polite">
                  <AppText variant="headline" weight="bold" center style={{ fontSize: 22 * textScale }}>{q}</AppText>
                </View>
                <StepButton label={`${t.more}: ${it.medicine ? named(it.medicine) : ''}`} glyph="+" onPress={() => setQ(q + 1)} disabled={q >= remaining} />
              </View>
            ) : null}
          </View>
        );
      })}

      {lowLines.map((l) => (
        <View key={l} style={[styles.note, { backgroundColor: palette.primaryBg, borderColor: palette.softSteel }]} accessible accessibilityRole="text" accessibilityLabel={l}>
          <Icon d={ICONS.warn} size={22} color={palette.clinicalNavy} />
          <AppText variant="secondary" color={palette.clinicalNavy} style={{ flex: 1 }}>{l}</AppText>
        </View>
      ))}

      {stockError ? <AppText accessibilityRole="alert" color={palette.danger}>{stockError}</AppText> : null}
      {stepFlow ? <DispenseFlow orderRef={rx.number} onChanged={() => { onChanged?.(); void load(); }} /> : open ? (
        <>
          <TextInput value={notes} onChangeText={setNotes} placeholder={t.counsel} placeholderTextColor={palette.steelGrey} accessibilityLabel={t.counsel} multiline
            textAlignVertical="top"
            style={[styles.textarea, { borderColor: palette.silverMist, backgroundColor: palette.white, color: palette.nightNavy, fontSize: type.secondary * textScale }]} />
          {error ? <AppText accessibilityRole="alert" color={palette.danger}>{t.error}: {error}</AppText> : null}
          <View style={styles.actions}>
            {/* dispense() ends in notYet(): hidden until FEATURE_READY.pharmacyDispense is on. */}
            {FEATURE_READY.pharmacyDispense ? <Button label={t.dispense} onPress={submit} loading={busy} disabled={busy} style={styles.big} /> : null}
          </View>
        </>
      ) : error ? <AppText accessibilityRole="alert" color={palette.danger}>{t.error}: {error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: space(3) },
  item: { borderWidth: 1, borderRadius: 20, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 16 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  note: { borderWidth: 1, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(1) },
  chip: { minHeight: minTarget, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: space(3), justifyContent: 'center' },
  textarea: { minHeight: 80, borderWidth: 1, borderRadius: 16, padding: 12 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10 },
  big: { minHeight: 54, borderRadius: 16, paddingHorizontal: 26 },
});
