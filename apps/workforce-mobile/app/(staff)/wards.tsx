/**
 * Bed board — WardBoard design (dark Night Navy console, seal watermark).
 * Per ward: "<ward> · N beds" eyebrow, "Bed board" title, legend chips with counts, bed grid (5 columns on tablet).
 * Bed state is always written as a word, never colour alone.
 * Management: admins add wards/beds and remove beds; ward staff cycle housekeeping
 * states (free / cleaning / out of service) straight from a bed card.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { Stack } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { useT, type DoctorStrings } from '../../src/i18n/doctor';
import { ICON, Icon, T, useConsole } from '../../src/doctor/console';
import { getWardBoard, type BoardWard as Ward } from '../../src/ward/board';
import { usePatientLines } from '../../src/ward/names';
import { P, useCan } from '../../src/medicuria/permissions';
import { addBed, createWard, deleteBed, setBedStatus } from '../../src/doctor/adminApi';
import { errorText } from '../../src/consult/text';
import { confirmBox } from '../../src/bloodBank/ui';
import { useBbT } from '../../src/bloodBank/i18n';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';

const STATES = ['occupied', 'free', 'cleaning', 'out_of_service'] as const;
type BedState = (typeof STATES)[number];

function stateWord(s: string, t: DoctorStrings) {
  const m: Record<BedState, string> = { occupied: t.dr.bedOccupied, free: t.dr.bedFree, cleaning: t.dr.bedCleaning, out_of_service: t.dr.bedOut };
  return m[s as BedState] ?? s.replace(/_/g, ' ');
}

/** Dark-palette text input for the ward/bed forms. */
function DarkField({ label, value, onChange, k }: { label: string; value: string; onChange: (v: string) => void; k: ReturnType<typeof useConsole> }) {
  const { highContrast } = useA11y();
  return (
    <View style={{ gap: 6 }}>
      <T size={13} weight="bold" color={k.muted} style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>{label}</T>
      <TextInput
        value={value} onChangeText={onChange} accessibilityLabel={label} autoCorrect={false}
        style={{ minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? colors.ink : k.border, borderRadius: 10, paddingHorizontal: 12, fontSize: typeScale.body, color: k.text, backgroundColor: k.panel }}
      />
    </View>
  );
}

export default function Wards() {
  const t = useT();
  const box = useBbT(); // the Confirm and Cancel words of the shared confirmation
  const { palette, language } = useA11y();
  const c = useConsole();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [wards, setWards] = useState<Ward[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);

  // forms
  const [wardForm, setWardForm] = useState(false);
  const [wardName, setWardName] = useState('');
  const [wardBeds, setWardBeds] = useState('4');
  const [bedFormWard, setBedFormWard] = useState<{ id: string; name: string } | null>(null);
  const [bedLabel, setBedLabel] = useState('');

  // Ward/bed set-up and in/out of service go to clinical-core and need bed:manage; the server checks it again.
  const isAdmin = useCan(P.bedManage);
  const canHousekeep = isAdmin;

  const load = useCallback(async () => {
    try { setWards(await getWardBoard()); setError(null); } catch { setError(t.loadError); }
  }, [t.loadError]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [load]);

  async function run(fn: () => Promise<string | void>) {
    setBusy(true); setError(null);
    try {
      const msg = await fn();
      if (typeof msg === 'string') setFlash(msg);
      await load();
    } catch (e) {
      setError(errorText(e, language));
    } finally { setBusy(false); }
  }

  /** Asked before a bed leaves service, by a tap or by "remove": the server does the same for both and keeps the bed's history. */
  async function takeOut(bed: { id: number | string; label: string }, ward: { name: string }, act: () => Promise<string>) {
    const [title, message] = language === 'fr' ? [`Mettre le lit ${bed.label} hors service ?`, `${ward.name} : aucun patient ne pourra y être placé. Son historique est gardé.`]
      : [`Take bed ${bed.label} out of service?`, `${ward.name}: no patient can be placed in it. Its history is kept.`];
    if (!(await confirmBox(box, title, message, true))) return;
    await run(act);
  }

  const who = usePatientLines((wards ?? []).flatMap((w) => w.beds.map((b) => b.patientId)));
  const tone = (s: string) => {
    if (c.highContrast) return { c: colors.white, border: colors.white };
    return ({
      occupied: { c: palette.glacier, border: palette.imperial },
      free: { c: palette.silverMist, border: palette.slate },
      cleaning: { c: palette.steelGrey, border: palette.imperial },
      out_of_service: { c: palette.steelGrey, border: palette.slate },
    } as Record<string, { c: string; border: string }>)[s] ?? { c: palette.silverMist, border: palette.slate };
  };

  const cols = tablet ? 5 : 2;
  const gap = 12;
  const pad = tablet ? 28 : 16;
  const cell = (width - pad * 2 - gap * (cols - 1)) / cols;

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      <Stack.Screen options={{ title: t.dr.bedBoard }} />
      <Watermark size={tablet ? 560 : 280} />
      <ScrollView contentContainerStyle={{ padding: pad, gap: 28, paddingBottom: 32 }}>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {flash ? <View accessibilityRole="status" style={{ backgroundColor: c.panel, borderRadius: 12, padding: 12 }}><T size={14} color={c.text}>{flash}</T></View> : null}
        {!wards && !error ? <StateView kind="loading" message={t.loading} /> : null}
        {wards?.length === 0 ? <StateView kind="empty" message={t.noWards} /> : null}

        {isAdmin ? (
          <View style={{ alignSelf: 'flex-start' }}>
            <Button label={t.addWard} onPress={() => setWardForm(true)} />
          </View>
        ) : null}

        {wards?.map((w) => (
          <View key={w.id} style={{ gap: 18 }}>
            <View style={{ flexDirection: tablet ? 'row' : 'column', alignItems: tablet ? 'center' : 'flex-start', gap: 14 }}>
              <View>
                <T size={13} weight="semibold" color={c.accent}>{w.name}{w.code ? ` · ${w.code}` : ''} · {w.beds.length} {t.dr.beds}</T>
                <T size={26} weight="bold" accessibilityRole="header" color={c.text}>{t.dr.bedBoard}</T>
              </View>
              <View style={{ marginLeft: tablet ? 'auto' : 0, flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {STATES.filter((s) => s !== 'out_of_service' || (w.counts[s] ?? 0) > 0).map((s) => (
                  <View key={s} accessible accessibilityLabel={`${stateWord(s, t)}: ${w.counts[s] ?? 0}`}
                    style={[styles.legend, { backgroundColor: c.panel, borderColor: c.highContrast ? colors.white : c.panel }]}>
                    <T size={13} color={c.muted}>{stateWord(s, t)} · {w.counts[s] ?? 0}</T>
                  </View>
                ))}
              </View>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap }} accessibilityRole="list">
              {w.beds.map((b) => {
                const tn = tone(b.status);
                return (
                  <Pressable
                    key={b.id}
                    accessibilityRole={canHousekeep ? 'button' : 'text'}
                    accessibilityLabel={`${t.dr.bedCard} ${b.label}, ${stateWord(b.status, t)}${b.patientId ? `, ${who(b.patientId)}` : ''}${canHousekeep ? `, ${t.bedStatusHint}` : ''}`}
                    disabled={!canHousekeep || busy}
                    onPress={() => {
                      if (!canHousekeep || b.status === 'occupied') return;
                      // The server has in service / out of service only (no separate cleaning state).
                      const next: 'free' | 'out_of_service' = b.status === 'out_of_service' ? 'free' : 'out_of_service';
                      const change = async () => { await setBedStatus(b.id, next, w.id); return `${t.dr.bedCard} ${b.label}: ${stateWord(next, t)}`; };
                      if (next === 'out_of_service') void takeOut(b, w, change); else void run(change);
                    }}
                    onLongPress={isAdmin ? () => { void takeOut(b, w, async () => { const r = await deleteBed(b.id, w.id); return r.note ?? `${t.dr.bedCard} ${b.label}: ${t.bedRemoved}`; }); } : undefined}
                    style={[styles.bed, { flexBasis: tablet ? '18%' : '46%', flexGrow: 1, maxWidth: cell > 0 ? undefined : '100%', backgroundColor: c.panel, borderColor: tn.border, borderStyle: b.status === 'out_of_service' ? 'dashed' : 'solid' }]}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <T size={13} weight="bold" color={c.muted}>{t.dr.bedCard} {b.label}</T>
                      <Icon d={ICON.bed} size={20} color={c.sub} />
                    </View>
                    <T size={15} weight="semibold" color={c.text} numberOfLines={2}>{who(b.patientId) || '—'}</T>
                    <T size={13} weight="semibold" color={tn.c} style={{ marginTop: 'auto' }}>{stateWord(b.status, t)}</T>
                  </Pressable>
                );
              })}
              {isAdmin ? (
                <Pressable accessibilityRole="button" accessibilityLabel={t.addBed}
                  onPress={() => { setBedFormWard({ id: w.id, name: w.name }); setBedLabel(''); }}
                  style={[styles.bed, { flexBasis: tablet ? '18%' : '46%', flexGrow: 1, maxWidth: cell > 0 ? undefined : '100%', backgroundColor: 'transparent', borderColor: c.border, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', minHeight: 120 }]}>
                  <T size={15} weight="semibold" color={c.accent}>+ {t.addBed}</T>
                </Pressable>
              ) : null}
            </View>
          </View>
        ))}
      </ScrollView>

      {/* Add ward */}
      <Modal visible={wardForm} animationType="slide" onRequestClose={() => setWardForm(false)}>
        <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: 60, paddingHorizontal: 20, gap: space(3) }}>
          <T size={26} weight="bold" accessibilityRole="header" color={c.text}>{t.addWard}</T>
          <DarkField k={c} label={t.wardName} value={wardName} onChange={setWardName} />
          <DarkField k={c} label={t.bedCount} value={wardBeds} onChange={setWardBeds} />
          <Button label={t.save} disabled={busy || !wardName.trim()} loading={busy} onPress={() => { void run(async () => { await createWard({ name: wardName.trim(), beds: Math.max(0, parseInt(wardBeds, 10) || 0) }); setWardForm(false); setWardName(''); return `${wardName.trim()}: ${t.saved}`; }); }} />
          <Button variant="secondary" label={t.cancel} onPress={() => setWardForm(false)} />
        </View>
      </Modal>

      {/* Add bed */}
      <Modal visible={!!bedFormWard} animationType="slide" onRequestClose={() => setBedFormWard(null)}>
        <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: 60, paddingHorizontal: 20, gap: space(3) }}>
          <T size={26} weight="bold" accessibilityRole="header" color={c.text}>{t.addBed} · {bedFormWard?.name}</T>
          <DarkField k={c} label={t.bedLabel} value={bedLabel} onChange={setBedLabel} />
          <Button label={t.save} disabled={busy || !bedLabel.trim()} loading={busy} onPress={() => { void run(async () => { const ward = bedFormWard!; await addBed(ward.id, bedLabel.trim()); setBedFormWard(null); return `${t.dr.bedCard} ${bedLabel.trim()}: ${t.saved}`; }); }} />
          <Button variant="secondary" label={t.cancel} onPress={() => setBedFormWard(null)} />
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1 },
  bed: { borderWidth: 1.5, borderRadius: 18, padding: 14, gap: 6, minHeight: 120 },
});
