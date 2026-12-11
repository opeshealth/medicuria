/**
 * End-of-shift cash-up (M19, web M19-S07). The cashier hands the drawer over (submit, no count: the service accepts only expectedVersion).
 * A different person with m19:shift_approve counts the cash per drawer currency, sees the variance against expected, gives a reason for
 * any difference and closes it. CashierService.closeShift refuses the drawer's own cashier and a non-zero variance without a reason.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Button, Card, CriticalAlert, ListRow, RowAction, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Field, SectionTitle } from '../../src/g8/ui';
import { P, useCan } from '../../src/medicuria/permissions';
import { money } from '../../src/g7/api';
import { closeShiftCount, listShifts, submitShift, type ShiftRow } from '../../src/cashier/api';
import { toMinor } from '../../src/cashier/panels';
import { useCashierT } from '../../src/cashier/i18n';

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const signed = (minor: number, cur: string) => `${minor > 0 ? '+' : minor < 0 ? '−' : ''}${money(Math.abs(minor), cur)}`;

export default function CashierCashUp() {
  const t = useCashierT();
  const { palette } = useA11y();
  const canRead = useCan(P.billingRead);
  const canCashier = useCan(P.billingCashier);
  const canApprove = useCan(P.billingShiftApprove);
  const [rows, setRows] = useState<ShiftRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [counting, setCounting] = useState<string | null>(null);
  const [countIn, setCountIn] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try { setRows(await listShifts()); } catch (e) { setErr(errText(e)); }
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead) void load(); }, [canRead, load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const handOver = async (s: ShiftRow) => {
    setBusy(true); setMsg(null);
    try { const r = await submitShift(s); setMsg({ text: `${t.handedOver}: ${money(r.expectedCashMinor, s.currency)}` }); await load(); }
    catch (e) { setMsg({ text: errText(e), error: true }); }
    finally { setBusy(false); }
  };
  const close = async (s: ShiftRow) => {
    const counted = toMinor(countIn, true);
    if (counted === null) return setMsg({ text: t.badAmount, error: true });
    const variance = counted - (s.expectedCashMinor ?? 0);
    if (variance !== 0 && !reason.trim()) return setMsg({ text: t.needVarianceReason, error: true });
    setBusy(true); setMsg(null);
    try {
      const r = await closeShiftCount(s, counted, variance !== 0 ? reason : undefined);
      setCounting(null); setMsg({ text: `${t.drawerClosed}: ${signed(r.varianceMinor, s.currency)}` }); await load();
    } catch (e) { setMsg({ text: errText(e), error: true }); }
    finally { setBusy(false); }
  };

  const mine = (rows ?? []).filter((s) => s.mine && s.status !== 'CLOSED');
  const toCount = (rows ?? []).filter((s) => s.canClose);
  const closed = (rows ?? []).filter((s) => s.status === 'CLOSED').slice(0, 20);

  const countForm = (s: ShiftRow) => {
    const counted = toMinor(countIn, true);
    const variance = counted === null ? null : counted - (s.expectedCashMinor ?? 0);
    return (
      <View style={{ gap: space(2) }}>
        <Field label={`${t.countedIn} · ${s.currency}`} keyboardType="number-pad" value={countIn} onChangeText={setCountIn} />
        {variance !== null ? (
          <AppText weight="semibold" accessibilityLiveRegion="polite" color={variance === 0 ? palette.success : palette.danger}>
            {t.variance}: {signed(variance, s.currency)}
          </AppText>
        ) : null}
        {variance !== null && variance !== 0 ? <Field label={t.varianceReason} value={reason} onChangeText={setReason} maxLength={240} multiline /> : null}
        <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
          <Button label={t.closeDrawer} loading={busy} disabled={busy} onPress={() => void close(s)} />
          <Button label={t.cancel} variant="ghost" onPress={() => setCounting(null)} />
        </View>
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.cashUpTitle }} />
      <Watermark size={360} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {!canRead ? <StateView kind="error" message={t.noPermission} /> : (
          <>
            <AppText variant="secondary" color={palette.slate}>{t.cashUpHint}</AppText>
            {msg ? (msg.error ? <CriticalAlert headline={msg.text} /> : <AppText accessibilityLiveRegion="polite" weight="semibold" color={palette.success}>{msg.text}</AppText>) : null}
            {rows === null && !err ? <StateView kind="loading" message={t.loading} /> : null}
            {err ? <StateView kind="error" message={err} onRetry={() => void load()} retryLabel={t.retry} /> : null}
            {rows && canCashier ? (
              <Card>
                <SectionTitle>{t.myDrawer}</SectionTitle>
                {mine.length === 0 ? <StateView kind="empty" message={t.noDrawer} /> : mine.map((s) => (
                  <ListRow key={s.shiftId} title={`${t.drawer} · ${s.currency}`} subtitle={`${t.openedAt} ${when(s.openedAt)}`}
                    values={[{ label: t.status, value: t.shiftStatus[s.status] ?? s.status }, { label: t.expectedCash, value: money(s.expectedCashMinor ?? 0, s.currency) }]}
                    actions={s.canSubmit ? <RowAction label={t.handOver} icon="send" tone="primary" disabled={busy} onPress={() => void handOver(s)} /> : undefined}>
                    {s.status === 'OPEN' ? <AppText variant="secondary" color={palette.slate}>{t.handOverHint}</AppText> : null}
                  </ListRow>
                ))}
              </Card>
            ) : null}
            {rows && canApprove ? (
              <Card>
                <SectionTitle>{t.toCount}</SectionTitle>
                {toCount.length === 0 ? <StateView kind="empty" message={t.noToCount} /> : toCount.map((s) => (
                  <ListRow key={s.shiftId} title={`${t.drawer} · ${s.currency}`} subtitle={`${t.cashier} ${s.cashierId.slice(0, 8).toUpperCase()} · ${t.openedAt} ${when(s.openedAt)}`}
                    values={[{ label: t.status, value: t.shiftStatus[s.status] ?? s.status }, { label: t.openingFloat, value: money(s.openingFloatMinor, s.currency) }, { label: t.expectedCash, value: money(s.expectedCashMinor ?? 0, s.currency) }]}
                    actions={counting !== s.shiftId ? <RowAction label={t.countDrawer} icon="cash" tone="primary" onPress={() => { setCounting(s.shiftId); setCountIn(''); setReason(''); setMsg(null); }} /> : undefined}>
                    {counting === s.shiftId ? countForm(s) : null}
                  </ListRow>
                ))}
              </Card>
            ) : null}
            {rows ? (
              <Card>
                <SectionTitle>{t.closedDrawers}</SectionTitle>
                {closed.length === 0 ? <StateView kind="empty" message={t.noClosed} /> : closed.map((s) => (
                  <ListRow key={s.shiftId} title={`${t.drawer} · ${s.currency}${s.mine ? ` · ${t.you}` : ''}`} subtitle={when(s.closedAt)}
                    values={[
                      { label: t.expectedCash, value: money(s.expectedCashMinor ?? 0, s.currency) },
                      { label: t.counted, value: money(s.countedCashMinor ?? 0, s.currency) },
                      { label: t.variance, value: signed(s.varianceMinor ?? 0, s.currency), tone: (s.varianceMinor ?? 0) === 0 ? 'success' : 'danger' },
                      ...(s.varianceReason ? [{ label: t.varianceReason, value: s.varianceReason }] : []),
                    ]} />
                ))}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
