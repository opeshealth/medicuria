/** One prescription: its lines, the stock of each medicine and the dispensing steps. */
import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { useT } from '../i18n/orders';
import { getPrescription, searchStock, type Batch, type FormularyItem, type Prescription } from './api';
import { namer, type Namer } from '../drawn/wire/pharmacy/kit';
import { DispenseFlow } from '../pharmacy/DispenseFlow';
import { pharmacyError } from '../pharmacy/text';
import { hhmm, Icon, ICONS, mmYYYY, num, Pill } from './ui';

const usable = (b: Batch) => !b.expired && b.quantity > 0;

/** Prescription detail (design: PharmacyTablet main pane): lines with batch / expiry / stock and the dispensing steps. */
export function RxPanel({ number, onChanged }: { number: string; onChanged?: () => void }) {
  const t = useT();
  const { palette, textScale, language } = useA11y();
  const [stockError, setStockError] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const compact = width < 768;
  const [rx, setRx] = useState<Prescription | null>(null);
  const [batches, setBatches] = useState<Record<number, Batch[]>>({});
  const [stockItem, setStockItem] = useState<Record<number, FormularyItem | undefined>>({});
  const [chosen, setChosen] = useState<Record<number, number>>({});
  const [error, setError] = useState<string | null>(null);
  // The lines carry the product code; people read the name of the medicine.
  const [nameOf, setNameOf] = useState<Namer | null>(null);
  useEffect(() => {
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
      let stockFail: string | null = null;
      await Promise.all(r.items.map(async (it) => {
        const term = (it.medicine ?? '');
        // A failed stock read is shown under the lines, not treated as "no stock".
        const items = await searchStock(term).catch((e: unknown) => { stockFail = pharmacyError(e, language === 'fr' ? 'fr' : 'en'); return [] as FormularyItem[]; });
        const f = items.find((x) => x.code === it.medicine);
        fi[it.id] = f;
        const bs = (f?.batches ?? []).slice().sort((a, b) => a.expiry_date.localeCompare(b.expiry_date)); // FEFO
        map[it.id] = bs;
        const first = bs.find(usable);
        if (first) pick[it.id] = first.id;
      }));
      setBatches(map);
      setStockItem(fi);
      setChosen(pick);
      setStockError(stockFail);
    } catch (e) {
      setError(pharmacyError(e, language === 'fr' ? 'fr' : 'en'));
    }
  }, [number, t.loadError, language]);

// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  if (!rx) return <AppText accessibilityRole={error ? 'alert' : undefined}>{error ?? '…'}</AppText>;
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
        const sig = it.directions ?? [it.dose, it.frequency, it.duration_days ? `${it.duration_days} d` : null].filter(Boolean).join(' · ');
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
              <AppText variant="caption" weight="regular">{it.quantity_dispensed} {t.dispensedOf} {it.quantity}</AppText>
            </View>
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
      <DispenseFlow orderRef={rx.number} onChanged={() => { onChanged?.(); void load(); }} />
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: space(3) },
  item: { borderWidth: 1, borderRadius: 20, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 16 },
  note: { borderWidth: 1, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
});
