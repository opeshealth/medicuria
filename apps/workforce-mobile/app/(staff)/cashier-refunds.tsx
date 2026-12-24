/**
 * Cashier refunds (M19, web M19-S06): request a refund on a confirmed payment, follow its status, and pay out an approved one.
 * The decision is taken by a different person (m19:refund_approve, enforced by CashierService.decideRefund); this screen never decides.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Button, Card, CriticalAlert, ListRow, RowAction, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Field, SectionTitle } from '../../src/doctor/ui';
import { P, useCan } from '../../src/medicuria/permissions';
import { money } from '../../src/console/api';
import { confirmedPayments, listRefunds, refundableMinor, requestRefund, settleRefund, type MxPaymentRow, type Refund } from '../../src/cashier/api';
import { toMinor } from '../../src/cashier/panels';
import { plain, tenderName } from '../../src/drawn/wire/money/kit';
import { showDateTime } from '../../src/drawn/wire/util';
import { useCashierT } from '../../src/cashier/i18n';

const tone = (s: string) => (s === 'REJECTED' ? 'danger' as const : s === 'SETTLED' ? 'success' as const : s === 'APPROVED' ? 'warning' as const : 'normal' as const);

export default function CashierRefunds() {
  const t = useCashierT();
  const { palette } = useA11y();
  const canRead = useCan(P.billingRead);
  const canRequest = useCan(P.billingRefundRequest);
  const canPayOut = useCan(P.billingCashier);
  const [payments, setPayments] = useState<MxPaymentRow[] | null>(null);
  const [refunds, setRefunds] = useState<Refund[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [form, setForm] = useState<{ kind: 'request'; id: string } | { kind: 'payout'; id: string } | null>(null);
  const [amountIn, setAmountIn] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try { const [p, r] = await Promise.all([confirmedPayments(), listRefunds()]); setPayments(p); setRefunds(r); }
    catch (e) { setErr(plain(e, t.lang)); }
  }, [t.lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead) void load(); }, [canRead, load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };
  const open = (f: typeof form) => { setForm(f); setAmountIn(''); setText(''); setMsg(null); };

  const sendRequest = async (p: MxPaymentRow) => {
    const left = refundableMinor(p, refunds ?? []);
    const m = toMinor(amountIn, false, p.currency);
    if (m === null) return setMsg({ text: t.badAmount, error: true });
    if (m > left) return setMsg({ text: `${t.refundTooMuch}: ${money(left, p.currency)}`, error: true });
    if (!text.trim()) return setMsg({ text: t.needReason, error: true });
    setBusy(true);
    try { await requestRefund(p.paymentId, m, text); setForm(null); setMsg({ text: t.refundSent }); await load(); }
    catch (e) { setMsg({ text: plain(e, t.lang, true), error: true }); }
    finally { setBusy(false); }
  };
  const sendPayOut = async (r: Refund) => {
    if (!text.trim()) return setMsg({ text: t.needRef, error: true });
    setBusy(true);
    try { await settleRefund(r.refundId, text); setForm(null); setMsg({ text: t.paidOut }); await load(); }
    catch (e) { setMsg({ text: plain(e, t.lang, true), error: true }); }
    finally { setBusy(false); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.refundsTitle }} />
      <Watermark size={360} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {!canRead ? <StateView kind="error" message={t.noPermission} /> : (
          <>
            <AppText variant="secondary" color={palette.slate}>{t.refundsHint}</AppText>
            {msg ? (msg.error ? <CriticalAlert headline={msg.text} /> : <AppText accessibilityLiveRegion="polite" weight="semibold" color={palette.success}>{msg.text}</AppText>) : null}
            {refunds === null && !err ? <StateView kind="loading" message={t.loading} /> : null}
            {err ? <StateView kind="error" message={err} onRetry={() => void load()} retryLabel={t.retry} /> : null}
            {refunds ? (
              <Card>
                <SectionTitle>{t.refundRequests}</SectionTitle>
                {refunds.length === 0 ? <StateView kind="empty" message={t.noRefunds} /> : refunds.map((r) => (
                  <ListRow key={r.refundId} title={`${money(r.amountMinor, r.currency)} · ${t.refundStatus[r.kind === 'NOT_RECEIVED' ? r.kind : r.status] ?? r.status}`} subtitle={r.reason}
                    values={[
                      { label: t.status, value: t.refundStatus[r.kind === 'NOT_RECEIVED' ? r.kind : r.status] ?? r.status, tone: tone(r.status) },
                      { label: t.requestedAt, value: showDateTime(r.requestedAt, t.lang) },
                      ...(r.decisionNote ? [{ label: t.decisionNote, value: r.decisionNote }] : []),
                    ]}
                    actions={canPayOut && r.status === 'APPROVED' ? <RowAction label={t.payOut} icon="cash" tone="primary" onPress={() => open({ kind: 'payout', id: r.refundId })} /> : undefined}>
                    {form?.kind === 'payout' && form.id === r.refundId ? (
                      <View style={{ gap: space(2) }}>
                        <Field label={t.settlementRef} value={text} onChangeText={setText} maxLength={160} />
                        <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
                          <Button label={t.confirmPayOut} loading={busy} disabled={busy} onPress={() => void sendPayOut(r)} />
                          <Button label={t.cancel} variant="ghost" onPress={() => setForm(null)} />
                        </View>
                      </View>
                    ) : null}
                  </ListRow>
                ))}
              </Card>
            ) : null}
            {payments && refunds && canRequest ? (
              <Card>
                <SectionTitle>{t.payments}</SectionTitle>
                {payments.length === 0 ? <StateView kind="empty" message={t.noPayments} /> : payments.slice(0, 50).map((p) => {
                  const left = refundableMinor(p, refunds);
                  return (
                    <ListRow key={p.paymentId} title={p.receiptNumber ?? p.paymentId.slice(0, 8).toUpperCase()} subtitle={showDateTime(p.createdAt, t.lang)}
                      values={[{ label: t.paid, value: money(p.amountMinor, p.currency) }, { label: t.refundable, value: money(left, p.currency) }, { label: t.method, value: tenderName(p.tenderCode, t.lang) }]}
                      actions={left > 0 ? <RowAction label={t.requestRefund} icon="refresh" onPress={() => open({ kind: 'request', id: p.paymentId })} /> : undefined}>
                      {form?.kind === 'request' && form.id === p.paymentId ? (
                        <View style={{ gap: space(2) }}>
                          <Field label={t.refundAmount} keyboardType="number-pad" value={amountIn} onChangeText={setAmountIn} />
                          <Field label={t.refundReason} value={text} onChangeText={setText} maxLength={240} multiline />
                          <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
                            <Button label={t.sendRefund} loading={busy} disabled={busy} onPress={() => void sendRequest(p)} />
                            <Button label={t.cancel} variant="ghost" onPress={() => setForm(null)} />
                          </View>
                        </View>
                      ) : null}
                    </ListRow>
                  );
                })}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
