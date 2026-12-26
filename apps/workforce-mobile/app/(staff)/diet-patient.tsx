/**
 * One patient's diet orders, allergies, fasting and recent meals (GET nutrition/worklist/{patient}); an approved order can be changed with
 * POST nutrition/orders/{id}/amend, which creates a PRESCRIBED replacement that an independent person approves. Nutrition assessments have
 * no server function in nutrition-core, so none is offered.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Button, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, radius, space, type } from '../../src/theme';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';
import { amendOrder, DIETS, getOrder, getPatientDetail, MEALS, nowIso, TEXTURES, type Order, type PatientDetail } from '../../src/nutrition/api';
import { maybeRecorded } from '../../src/ward/answers';
import { codeList, nutError, useNutT, word } from '../../src/nutrition/i18n';
import { showDate } from '../../src/drawn/wire/util';

export default function DietPatient() {
  const t = useNutT();
  const { patient } = useLocalSearchParams<{ patient: string }>();
  const { palette, highContrast, textScale, language } = useA11y();
  const canAmend = useCan(P.nutritionOrderAmend);
  const [d, setD] = useState<PatientDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Order | null>(null);
  const [form, setForm] = useState({ diet: '', texture: '', mealTiming: [] as string[], specialInstructions: '', reason: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  /** The entry's key and its start time: a resend after a lost reply must be the same entry, time included. */
  const entry = useRef({ key: idempotencyKey(), from: '' });

  const load = useCallback(async () => {
    if (!patient) return;
    try { setD(await getPatientDetail(patient)); setError(null); } catch (e) { setError(nutError(t, e)); }
  }, [patient, t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const startEdit = async (id: string) => {
    setMsg(null);
    try {
      const o = await getOrder(id);
      entry.current = { key: idempotencyKey(), from: '' };
      setForm({ diet: o.dietCategory, texture: o.texture, mealTiming: o.mealTiming ?? [], specialInstructions: o.specialInstructions ?? '', reason: '' });
      setEditing(o);
    } catch (e) { setMsg({ ok: false, text: nutError(t, e) }); }
  };
  const submit = async () => {
    if (!editing || busy) return;
    if (!form.reason.trim()) { setMsg({ ok: false, text: t.codes.reason_required }); return; }
    setBusy(true); setMsg(null);
    try {
      await amendOrder(editing, form.reason.trim(), form, (entry.current.from ||= nowIso()), entry.current.key);
      entry.current = { key: idempotencyKey(), from: '' };
      setEditing(null); setMsg({ ok: true, text: t.submitted });
      load();
    } catch (e) { if (!maybeRecorded(e)) entry.current = { key: idempotencyKey(), from: '' }; setMsg({ ok: false, text: nutError(t, e) }); }
    setBusy(false);
  };
  const toggleMeal = (m: string) => setForm((f) => ({ ...f, mealTiming: f.mealTiming.includes(m) ? f.mealTiming.filter((x) => x !== m) : [...f.mealTiming, m] }));
  const input = { minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, borderRadius: radius.sm,
    paddingHorizontal: space(3), color: palette.nightNavy, backgroundColor: palette.white, fontSize: type.body * textScale };

  const allergy = d?.allergies[0];
  // Words of the record for allergies without a code, then the coded ones.
  const codes = [...(d?.allergiesInWords?.[0]?.allergyWords ?? []), ...(allergy?.allergenCodes ?? []).map((c) => codeList(t, [c]))];
  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.orders}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !d ? <StateView kind="loading" message={t.loading} /> : null}
        {d ? (
          <>
            {codes.length ? <CriticalAlert headline={`${t.allergyAlert}: ${codes.join(', ')}`} detail={t.allergyDetail} />
              : <AppText variant="secondary">{allergy?.noKnownAllergies ? t.nka : t.allergyUnknown}</AppText>}
            {msg ? <AppText color={msg.ok ? palette.success : palette.danger} accessibilityLiveRegion="polite">{msg.text}</AppText> : null}
            {d.orders.length === 0 ? <StateView kind="empty" message={t.noOrder} /> : null}
            {d.orders.map((o) => (
              <ListRow key={o.id} title={`${word(t, o.dietCategory)} · ${word(t, o.texture)}`} subtitle={word(t, o.status)}
                values={[{ label: t.timing, value: (o.mealTiming ?? []).map((m) => word(t, m)).join(', ') || '—' },
                  ...(o.specialInstructions ? [{ label: t.instructions, value: o.specialInstructions }] : [])]}
                actions={canAmend && o.status === 'APPROVED' && !editing ? <RowAction label={t.change} icon="edit" onPress={() => startEdit(o.id)} /> : null} />
            ))}
            {editing ? (
              <View style={{ gap: space(2) }}>
                <AppText variant="headline" accessibilityRole="header">{t.change}</AppText>
                <AppText weight="medium">{t.diet}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {DIETS.map((v) => <RowAction key={v} label={word(t, v)} icon={form.diet === v ? 'tick' : 'plus'} tone={form.diet === v ? 'primary' : 'secondary'} onPress={() => setForm((f) => ({ ...f, diet: v }))} />)}
                </View>
                <AppText weight="medium">{t.texture}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {TEXTURES.map((v) => <RowAction key={v} label={word(t, v)} icon={form.texture === v ? 'tick' : 'plus'} tone={form.texture === v ? 'primary' : 'secondary'} onPress={() => setForm((f) => ({ ...f, texture: v }))} />)}
                </View>
                {form.diet !== 'NIL_BY_MOUTH' ? (
                  <>
                    <AppText weight="medium">{t.timing}</AppText>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                      {MEALS.map((v) => <RowAction key={v} label={word(t, v)} icon={form.mealTiming.includes(v) ? 'tick' : 'plus'} tone={form.mealTiming.includes(v) ? 'primary' : 'secondary'} onPress={() => toggleMeal(v)} />)}
                    </View>
                  </>
                ) : null}
                <AppText weight="medium">{t.instructions}</AppText>
                <TextInput value={form.specialInstructions} onChangeText={(v) => setForm((f) => ({ ...f, specialInstructions: v }))} maxLength={500} multiline accessibilityLabel={t.instructions} style={input} />
                <AppText weight="medium">{t.reason}</AppText>
                <TextInput value={form.reason} onChangeText={(v) => setForm((f) => ({ ...f, reason: v }))} maxLength={300} accessibilityLabel={t.reason} style={input} />
                <Button label={t.submit} onPress={submit} loading={busy} disabled={busy} />
                <Button label={t.cancel} variant="secondary" onPress={() => setEditing(null)} disabled={busy} />
              </View>
            ) : null}
            <AppText variant="headline" accessibilityRole="header">{t.meals}</AppText>
            {d.meals.slice(0, 10).map((m) => (
              <ListRow key={m.id} title={`${showDate(m.mealDate, language)} · ${word(t, m.mealType)}`} subtitle={word(t, m.status)}
                values={m.holdReason ? [{ label: t.exceptions, value: word(t, m.holdReason), tone: 'warning' }] : undefined} />
            ))}
          </>
        ) : null}
      </View>
    </Screen>
  );
}
