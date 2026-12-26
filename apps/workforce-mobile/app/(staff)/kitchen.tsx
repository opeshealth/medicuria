/**
 * Meal trays on the way (GET nutrition/trays?status=IN_TRANSIT) per ward, with diet and allergy flags from GET nutrition/worklist.
 * "Mark delivered" is POST nutrition/trays/{id}/deliver with the scanned wristband; the server checks the identity and holds the meal on a mismatch.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';
import { deliverTray, getTrays, getWorklist, IDENTITY_METHODS, type Tray, type WorkRow } from '../../src/nutrition/api';
import { maybeRecorded } from '../../src/ward/answers';
import { codeList, nutError, useNutT, word } from '../../src/nutrition/i18n';
import { ScanField } from '../../src/transfusion/ScanField';
import { readWristband } from '../../src/transfusion/api';

export default function Kitchen() {
  const t = useNutT();
  const { palette } = useA11y();
  const canDeliver = useCan(P.nutritionDeliveryRecord);
  const [trays, setTrays] = useState<Tray[] | null>(null);
  const [work, setWork] = useState<WorkRow[] | null>(null);
  const [workFailed, setWorkFailed] = useState(false);
  const [ward, setWard] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [scan, setScan] = useState('');
  const [method, setMethod] = useState<string>(IDENTITY_METHODS[0]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const key = useRef(idempotencyKey());

  const load = useCallback(async () => {
    try { const p = await getTrays('IN_TRANSIT'); setTrays(p.items); setError(null); } catch (e) { setError(nutError(t, e)); }
    getWorklist().then((p) => { setWork(p.items); setWorkFailed(false); }, () => { setWork(null); setWorkFailed(true); });
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const byPatient = useMemo(() => new Map((work ?? []).map((w) => [w.patientRef, w])), [work]);
  const wards = useMemo(() => [...new Set((trays ?? []).map((x) => x.wardCode).filter((w): w is string => !!w))].sort(), [trays]);
  const shown = (trays ?? []).filter((x) => !ward || x.wardCode === ward);

  const choose = (id: string) => { setOpen(open === id ? null : id); setScan(''); setMsg(null); key.current = idempotencyKey(); };
  const deliver = async (tray: Tray) => {
    if (busy) return;
    const band = readWristband(scan);
    if (band.kind !== 'patient') { setMsg({ ok: false, text: t.scanRequired }); return; }
    setBusy(true); setMsg(null);
    try {
      await deliverTray(tray, band.patientId, method, key.current);
      setMsg({ ok: true, text: t.delivered }); setOpen(null); setScan(''); key.current = idempotencyKey();
    } catch (e) { if (!maybeRecorded(e)) key.current = idempotencyKey(); setMsg({ ok: false, text: nutError(t, e) }); }
    setBusy(false);
    load();
  };

  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.kitchenTitle}</AppText>
        {wards.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <RowAction label={t.allWards} icon="filter" tone={ward === null ? 'primary' : 'secondary'} onPress={() => setWard(null)} />
            {wards.map((w) => <RowAction key={w} label={`${t.ward} ${w}`} icon="filter" tone={ward === w ? 'primary' : 'secondary'} onPress={() => setWard(w)} />)}
          </View>
        ) : null}
        {workFailed ? <CriticalAlert headline={t.allergyAlert} detail={t.allergyUnavailable} /> : null}
        {msg && !open ? <AppText color={msg.ok ? palette.success : palette.danger} accessibilityLiveRegion="polite">{msg.text}</AppText> : null}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !trays ? <StateView kind="loading" message={t.loading} /> : null}
        {trays && shown.length === 0 ? <StateView kind="empty" message={t.noTrays} /> : null}
        {shown.map((x) => {
          const w = byPatient.get(x.patientRef);
          const allergies = [...(w?.allergyWords ?? []), ...(w?.allergenCodes ?? []).map((c) => codeList(t, [c]))];
          return (
            <View key={x.id} style={{ gap: space(2) }}>
              {allergies.length ? <CriticalAlert headline={`${t.allergyFor} ${x.patientLabel ?? t.patient}: ${allergies.join(', ')}`} detail={t.allergyDetail} /> : null}
              <ListRow title={x.patientLabel ?? t.patient} subtitle={`${t.ward} ${x.wardCode ?? '—'} · ${t.bed} ${x.bedCode ?? '—'} · ${t.tray} ${x.trayCode}`}
                leading={<Badge tone="primary" label={word(t, x.mealType)} />}
                values={[
                  { label: t.diet, value: `${word(t, x.dietCategory)} · ${word(t, x.texture)}` },
                  ...(w && (w.restrictions ?? []).length ? [{ label: t.instructions, value: codeList(t, w.restrictions ?? []) }] : []),
                  ...(w?.specialInstructions ? [{ label: t.instructions, value: w.specialInstructions }] : []),
                  { label: t.allergies, value: allergies.length ? allergies.join(', ') : w?.noKnownAllergies ? t.nka : t.allergyUnknown, tone: allergies.length ? 'danger' : w?.noKnownAllergies ? 'normal' : 'warning' },
                ]}
                actions={canDeliver ? <RowAction label={t.deliver} icon="tick" tone={open === x.id ? 'primary' : 'secondary'} onPress={() => choose(x.id)} /> : null} />
              {open === x.id ? (
                <View style={{ gap: space(2) }}>
                  <ScanField label={t.scanLabel} value={scan} onChange={setScan} />
                  <AppText weight="medium">{t.method}</AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                    {IDENTITY_METHODS.map((m) => <RowAction key={m} label={word(t, m)} icon={method === m ? 'tick' : 'shieldCheck'} tone={method === m ? 'primary' : 'secondary'} onPress={() => setMethod(m)} />)}
                  </View>
                  {msg ? <AppText color={msg.ok ? palette.success : palette.danger} accessibilityLiveRegion="polite">{msg.text}</AppText> : null}
                  <Button label={t.deliver} onPress={() => deliver(x)} loading={busy} disabled={busy} />
                </View>
              ) : null}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
