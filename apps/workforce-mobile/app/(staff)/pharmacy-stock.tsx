import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Button, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors, tintBorder, type as typeScale } from '../../src/theme';
import { useT } from '../../src/i18n/g6';
import { lowStock, nearExpiry, searchStock, type ExpiryBatch, type FormularyItem } from '../../src/g6/api';
import { createFormularyItem, updateFormularyItem } from '../../src/g8/adminApi';
import { FEATURE_READY } from '../../src/medicuria/features';
import { useSession } from '../../src/shell';
import { ApiError } from '../../src/api/client';
import { mmYYYY, num, Pill, Seal } from '../../src/g6/ui';
import { namer } from '../../src/drawn/wire/pharmacy/kit';
import { BatchActions, useCanHoldBatches } from '../../src/pharmacy/BatchActions';
import { pharmacyError, usePharmacyText } from '../../src/pharmacy/text';

type Status = 'ok' | 'low' | 'exp';
type Row = { key: string; name: string; batch: string; exp: string; qty: number; status: Status; expired?: boolean; fid?: number; batchId?: string; batchStatus?: string };

const ES = {
  en: {
    addMed: 'Add medicine', editMed: 'Edit medicine', medCode: 'Code (unique)', medName: 'Generic name', medLabel: 'Label (printed)',
    medForm: 'Form (tablet, vial…)', medStrength: 'Strength (e.g. 500mg)', medRoute: 'Route (oral, IV…)', medUnit: 'Dispensing unit (tablet, vial…)',
    medDoseUnit: 'Dose unit', reorder: 'Reorder level', price: 'Selling price (e.g. 3500)', controlled: 'Controlled substance', highAlert: 'High alert',
    save: 'Save', cancel: 'Cancel', saved: 'Medicine saved.', medError: 'Could not save the medicine.', active: 'Active', inactive: 'Inactive',
  },
  fr: {
    addMed: 'Ajouter un médicament', editMed: 'Modifier le médicament', medCode: 'Code (unique)', medName: 'Dénomination commune', medLabel: 'Libellé (imprimé)',
    medForm: 'Forme (comprimé, flacon…)', medStrength: 'Dosage (ex. 500mg)', medRoute: 'Voie (orale, IV…)', medUnit: 'Unité de délivrance (comprimé, flacon…)',
    medDoseUnit: 'Unité de dose', reorder: 'Seuil de réappro.', price: 'Prix de vente (ex. 3500)', controlled: 'Substance contrôlée', highAlert: 'Alerte maximale',
    save: 'Enregistrer', cancel: 'Annuler', saved: 'Médicament enregistré.', medError: 'Impossible d’enregistrer le médicament.', active: 'Actif', inactive: 'Inactif',
  },
};

/** Dark console input (matches the stock table's light theme — inputs are white cards). */
function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="caption" weight="bold" color={palette.imperial} style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>{label}</AppText>
      <TextInput
        value={value} onChangeText={onChange} accessibilityLabel={label} autoCorrect={false}
        style={{ minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? colors.ink : tintBorder.primary, borderRadius: 10, paddingHorizontal: 12, fontSize: typeScale.body, color: palette.clinicalNavy, backgroundColor: colors.white }}
      />
    </View>
  );
}

/** Design: PharmacyStock. Stock & expiry table built from GET /pharmacy/stock (all, low, expiry views). */
export default function PharmacyStock() {
  const t = useT();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, textScale, language } = useA11y();
  const s = ES[language === 'fr' ? 'fr' : 'en'];
  const session = useSession();
  // Add/Edit medicine end in notYet() (g8 adminApi formulary editing): hidden until FEATURE_READY.formularyEdit is on.
  const canManage = FEATURE_READY.formularyEdit && (session.role === 'pharmacist' || session.role === 'admin');
  const [all, setAll] = useState<FormularyItem[]>([]);
  const [low, setLow] = useState<FormularyItem[]>([]);
  const [expiry, setExpiry] = useState<ExpiryBatch[]>([]);
  // Stock carries only the code of a medicine: its name comes from the hospital's list, and the code stays when that list cannot be read.
  const [nameOf, setNameOf] = useState<((code: unknown) => string) | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lowError, setLowError] = useState<string | null>(null);
  const [held, setHeld] = useState<{ id: string; label: string; status: string } | null>(null);
  const canHold = useCanHoldBatches();
  const pt = usePharmacyText();
  const [addOpen, setAddOpen] = useState(false);
  const [editing, setEditing] = useState<FormularyItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [f, setF] = useState({ code: '', generic_name: '', label: '', form: '', strength: '', route: 'oral', unit: '', dose_unit: '', reorder_level: '10', price: '' });

  const load = useCallback(async () => {
    try {
      // Loaded one by one: a view Medicuria lacks (low stock) must not blank the whole screen.
      const [a, b, c] = await Promise.allSettled([searchStock(''), lowStock(), nearExpiry()]);
      setAll(a.status === 'fulfilled' ? a.value : []);
      setLow(b.status === 'fulfilled' ? b.value : []);
      setExpiry(c.status === 'fulfilled' ? c.value : []);
      const lang = language === 'fr' ? 'fr' : 'en';
      setError(a.status === 'rejected' ? `${t.loadError} ${pharmacyError(a.reason, lang)}` : null);
      // The reorder report is the stores service (m22:read); a refusal is shown, not hidden behind an empty list.
      setLowError(b.status === 'rejected' ? (b.reason instanceof ApiError && b.reason.status === 403 ? pt.lowNoGrant : pharmacyError(b.reason, lang)) : null);
    } catch (e) { setError(`${t.loadError} ${pharmacyError(e, language === 'fr' ? 'fr' : 'en')}`); }
  }, [t.loadError, language, pt.lowNoGrant]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let live = true;
    namer({ desk: session.role ?? '', lang: language === 'fr' ? 'fr' : 'en', userId: String(session.id ?? '') }).then((f) => { if (live) setNameOf(() => f); }, () => undefined);
    return () => { live = false; };
  }, [language, session.role, session.id]);

  const lowIds = new Set(low.map((i) => i.id));
  const expBatchIds = new Set(expiry.map((b) => b.id));
  const label = (i: FormularyItem) => [i.generic_name === i.code && nameOf ? nameOf(i.code) : i.generic_name, i.strength, i.form].filter(Boolean).join(' ');

  // One row per item (earliest batch); expiring batches and low items always appear, worst first.
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const b of expiry) {
    rows.push({ key: `b${b.id}`, name: label(b.item), batch: b.batch_no, exp: mmYYYY(b.expiry_date), qty: b.quantity, status: 'exp', expired: b.expired, fid: b.item.id, batchId: b.batch_id, batchStatus: b.batch_status });
    seen.add(`b${b.id}`);
  }
  for (const i of [...low, ...all.filter((x) => !lowIds.has(x.id))]) {
    const first = (i.batches ?? []).slice().sort((a, b) => a.expiry_date.localeCompare(b.expiry_date))[0];
    if (first && seen.has(`b${first.id}`)) continue;
    rows.push({ key: `i${i.id}`, name: label(i), batch: first?.batch_no ?? '—', exp: first ? mmYYYY(first.expiry_date) : '—', qty: i.on_hand,
      status: lowIds.has(i.id) ? 'low' : first && expBatchIds.has(first.id) ? 'exp' : 'ok', fid: i.id, batchId: first?.batch_id, batchStatus: first?.batch_status });
  }

  const st = (r: Row) => ({
    ok: { label: t.statusOk, fg: palette.techBlue, bg: palette.primaryBg, bd: tintBorder.primary },
    low: { label: t.statusLow, fg: palette.warning, bg: palette.warningBg, bd: tintBorder.warning },
    exp: { label: r.expired ? t.expired : t.statusExp, fg: palette.danger, bg: palette.dangerBg, bd: tintBorder.danger },
  }[r.status]);

  const kpis = [
    { label: t.inFormulary, value: all.length, c: palette.clinicalNavy },
    { label: t.belowReorder, value: low.length, c: palette.warning },
    { label: t.nearExpiry, value: expiry.length, c: palette.danger },
  ];

  const headCell = (s: string, flex: number) => (
    <AppText variant="caption" weight="bold" color={palette.imperial} style={{ flex, letterSpacing: 0.8, textTransform: 'uppercase' }}>{s}</AppText>
  );

  return (
    <Screen padded={false} style={{ maxWidth: '100%', paddingHorizontal: tablet ? 28 : space(4), paddingVertical: tablet ? 28 : space(4), gap: 16 }}>
      <Stack.Screen options={{ title: t.stockExpiry }} />
      <Watermark size={tablet ? 560 : 320} />
      <View style={styles.head}>
        <Seal />
        <View style={{ flex: 1 }}>
          <AppText variant="caption" weight="semibold" color={palette.techBlue}>{t.pharmacyTitle}</AppText>
          <AppText variant="title" accessibilityRole="header" style={{ fontSize: typeScale.title * textScale }}>{t.stockExpiry}</AppText>
        </View>
        <Button label={t.refresh} variant="secondary" onPress={load} />
      </View>
      {canManage ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <Button label={s.addMed} onPress={() => { setEditing(null); setF({ code: '', generic_name: '', label: '', form: '', strength: '', route: 'oral', unit: '', dose_unit: '', reorder_level: '10', price: '' }); setAddOpen(true); }} />
        </View>
      ) : null}
      {flash ? <View accessibilityRole="status" style={{ backgroundColor: palette.successBg, borderColor: tintBorder.success, borderWidth: 1, borderRadius: 12, padding: 12 }}><AppText variant="secondary">{flash}</AppText></View> : null}
      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
      {lowError ? <AppText accessibilityRole="alert" color={palette.danger}>{lowError}</AppText> : null}

      <View style={styles.kpis}>
        {kpis.map((k) => (
          <View key={k.label} style={[styles.kpi, { backgroundColor: palette.white, borderColor: palette.silverMist }]} accessible accessibilityLabel={`${k.label}: ${k.value}`}>
            <AppText variant="caption" weight="regular">{k.label}</AppText>
            <AppText weight="bold" color={k.c} style={{ fontSize: typeScale.title * textScale, lineHeight: 34 * textScale }}>{k.value}</AppText>
          </View>
        ))}
      </View>

      <View style={[styles.table, { backgroundColor: palette.white, borderColor: palette.silverMist }]} accessibilityRole="list">
        {tablet ? (
          <View style={[styles.grid, { backgroundColor: palette.primaryBg, paddingVertical: 12 }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {headCell(t.medicine, 2.4)}{headCell(t.batch, 1)}{headCell(t.expires, 1)}{headCell(t.inStock, 1)}{headCell(t.status, 1.2)}
          </View>
        ) : null}
        {!rows.length ? <View style={{ padding: 18 }}><AppText variant="secondary">{t.none}</AppText></View> : null}
        {rows.map((r) => {
          const s2 = st(r);
          const a11y = `${r.name}, ${t.batch} ${r.batch}, ${t.expires} ${r.exp}, ${t.inStock} ${r.qty}, ${s2.label}${canManage && r.fid ? `, ${s.editMed}` : ''}`;
          const rowStyle = [styles.grid, styles.row, { borderTopColor: palette.silverMist }];
          const phoneRowStyle = [styles.phoneRow, { borderTopColor: palette.silverMist }];
          const onPress = canManage && r.fid ? () => {
            const item = all.find((x) => x.id === r.fid);
            if (item) setEditing(item);
          } : canHold && r.batchId ? () => setHeld({ id: r.batchId as string, label: `${r.name} · ${r.batch}`, status: r.batchStatus ?? '' }) : undefined;
          return tablet ? (
            <Pressable key={r.key} style={[...rowStyle, { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, opacity: onPress ? 1 : 0.9 }]} accessible accessibilityLabel={a11y} accessibilityRole={onPress ? 'button' : 'listitem'} onPress={onPress} disabled={!onPress}>
              <AppText weight="semibold" style={{ flex: 2.4, fontSize: typeScale.body * textScale }}>{r.name}</AppText>
              <AppText variant="secondary" style={{ flex: 1, fontVariant: ['tabular-nums'] }}>{r.batch}</AppText>
              <AppText variant="secondary" style={{ flex: 1 }}>{r.exp}</AppText>
              <AppText weight="bold" style={{ flex: 1, fontSize: typeScale.body * textScale }}>{num(r.qty)}</AppText>
              <View style={{ flex: 1.2 }}><Pill label={s2.label} fg={s2.fg} bg={s2.bg} bd={s2.bd} /></View>
            </Pressable>
          ) : (
            <Pressable key={r.key} style={[...phoneRowStyle, { opacity: onPress ? 1 : 0.9 }]} accessible accessibilityLabel={a11y} accessibilityRole={onPress ? 'button' : 'listitem'} onPress={onPress} disabled={!onPress}>
              <View style={styles.between}><AppText weight="semibold" style={{ flex: 1 }}>{r.name}</AppText><AppText weight="bold">{num(r.qty)}</AppText></View>
              <AppText variant="secondary"><AppText variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>{r.batch}</AppText> · {t.expires} {r.exp}</AppText>
              <Pill label={s2.label} fg={s2.fg} bg={s2.bg} bd={s2.bd} />
            </Pressable>
          );
        })}
      </View>

      <BatchActions batch={held} onClose={() => setHeld(null)} onDone={() => { setHeld(null); setFlash(pt.holdDone); void load(); }} />
      {/* Add / edit medicine */}
      <Modal visible={addOpen || (!!editing && !flash)} animationType="slide" onRequestClose={() => { setAddOpen(false); setEditing(null); }}>
        <View style={{ flex: 1, backgroundColor: palette.glacier, paddingTop: 60, paddingHorizontal: 20, gap: space(3) }}>
          <AppText variant="title" accessibilityRole="header" style={{ fontSize: typeScale.title * textScale }}>{editing ? s.editMed : s.addMed}</AppText>
          <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: 40 }}>
            {editing ? (
              <View style={{ gap: space(3) }}>
                <Field label={s.reorder} value={String(editing.reorder_level ?? 0)} onChange={(v) => setEditing({ ...editing, reorder_level: parseInt(v, 10) || 0 })} />
                <Field label={s.price} value={editing.price ? String(editing.price / 100) : ''} onChange={(v) => setEditing({ ...editing, price: v ? Math.round(parseFloat(v) * 100) : null })} />
                <Button label={s.save} loading={busy} onPress={() => { void (async () => {
                  setBusy(true);
                  try {
                    await updateFormularyItem(editing.code, { reorder_level: editing.reorder_level ?? 0, price: editing.price ? String(editing.price / 100) : undefined, is_active: editing.is_active ?? true });
                    setEditing(null); setFlash(s.saved); await load();
                  } catch (e) { setError(e instanceof ApiError ? e.message : s.medError); } finally { setBusy(false); }
                })(); }} />
                <Button variant="secondary" label={s.cancel} onPress={() => setEditing(null)} />
              </View>
            ) : (
              <View style={{ gap: space(3) }}>
                <Field label={s.medCode} value={f.code} onChange={(v) => setF({ ...f, code: v.toUpperCase() })} />
                <Field label={s.medName} value={f.generic_name} onChange={(v) => setF({ ...f, generic_name: v })} />
                <Field label={s.medLabel} value={f.label} onChange={(v) => setF({ ...f, label: v })} />
                <Field label={s.medForm} value={f.form} onChange={(v) => setF({ ...f, form: v })} />
                <Field label={s.medStrength} value={f.strength} onChange={(v) => setF({ ...f, strength: v })} />
                <Field label={s.medRoute} value={f.route} onChange={(v) => setF({ ...f, route: v })} />
                <Field label={s.medUnit} value={f.unit} onChange={(v) => setF({ ...f, unit: v })} />
                <Field label={s.medDoseUnit} value={f.dose_unit} onChange={(v) => setF({ ...f, dose_unit: v })} />
                <Field label={s.reorder} value={f.reorder_level} onChange={(v) => setF({ ...f, reorder_level: v.replace(/\D/g, '') })} />
                <Field label={s.price} value={f.price} onChange={(v) => setF({ ...f, price: v })} />
                <Button label={s.save} loading={busy} disabled={!f.code.trim() || !f.generic_name.trim() || !f.form.trim() || !f.strength.trim() || !f.unit.trim() || !f.dose_unit.trim()}
                  onPress={() => { void (async () => {
                    setBusy(true);
                    try {
                      await createFormularyItem({ code: f.code.trim(), generic_name: f.generic_name.trim(), label: f.label.trim() || undefined, form: f.form.trim(), strength: f.strength.trim(), route: f.route.trim() || 'oral', unit: f.unit.trim(), dose_unit: f.dose_unit.trim(), reorder_level: parseInt(f.reorder_level, 10) || 0, price: f.price.trim() || undefined });
                      setAddOpen(false); setFlash(s.saved); await load();
                    } catch (e) { setError(e instanceof ApiError ? e.message : s.medError); } finally { setBusy(false); }
                  })(); }} />
                <Button variant="secondary" label={s.cancel} onPress={() => setAddOpen(false)} />
              </View>
            )}
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, flexWrap: 'wrap' },
  kpis: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  kpi: { flexGrow: 1, flexBasis: 160, borderWidth: 1, borderRadius: 18, paddingVertical: 14, paddingHorizontal: 16, gap: 4 },
  table: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  grid: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 },
  row: { borderTopWidth: 1, paddingVertical: 13 },
  phoneRow: { borderTopWidth: 1, padding: 16, gap: 6 },
  between: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
});
