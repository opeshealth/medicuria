/** CashierTablet design: navy header with shift KPIs, "Waiting to pay" list, invoice detail with method tiles. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { toMinor } from '../../src/money/units';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, radius, space, colors, type as typeScale } from '../../src/theme';
import { ApiError } from '../../src/api/client';
import {
  deferInvoice, getIntent, getInvoice, Invoice, listWaiting, money, PaymentIntent, recordPayment,
  requestMobileMoney, shiftReport, ShiftReport, waiveInvoice,
} from '../../src/g7/api';
import { useAnnounce } from '../../src/g7/ui';
import { amount, KButton, KField, KI, KIcon, KMessage, KPanel, KPill, KScreen, Seal, Tone, useKit , usePoll } from '../../src/g7/kit';
import { ICON } from '../../src/g8/console';
import { useT } from '../../src/i18n/g7';

import { FEATURE_READY } from '../../src/medicuria/features';
import { P, useCan } from '../../src/medicuria/permissions';
import { CoverageView, DailyReportButton, DiscountPanel, FindBill, ReceiptPanel, ShiftPanel } from '../../src/cashier/panels';
import { plain, tenderName } from '../../src/drawn/wire/money/kit';
import { useCashierT } from '../../src/cashier/i18n';

type Method = 'mobile_money' | 'cash' | 'insurance';
const statusTone: Record<string, Tone> = { unpaid: 'warning', part_paid: 'warning', paid: 'success', waived: 'neutral', deferred: 'primary', void: 'neutral' };

export default function Cashier() {
  const t = useT();
  const c = t.k7;
  const router = useRouter();
  const { haptic, language } = useA11y();
  const k = useKit(false);
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;

  const [list, setList] = useState<Invoice[] | null>(null);
  const [report, setReport] = useState<ShiftReport | null>(null);
  const [inv, setInv] = useState<Invoice | null>(null);
  const [method, setMethod] = useState<Method>('mobile_money');
  const [amountIn, setAmountIn] = useState('');
  const [phone, setPhone] = useState('');
  const [provider, setProvider] = useState<'mtn' | 'orange'>('mtn');
  const [reference, setReference] = useState('');
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState<'waive' | 'defer' | null>(null);
  const [discounting, setDiscounting] = useState(false);
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const cs = useCashierT();
  const canDiscount = useCan(P.billingCapture);
  const canDaily = useCan(P.billingPrint);
  const [intent, setIntent] = useState<PaymentIntent | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [l, r] = await Promise.all([listWaiting(), shiftReport()]);
      setList(l);
      setReport(r);
    } catch (e) {
      setMsg({ text: plain(e, cs.lang), error: true });
    }
  }, [cs.lang]);
  usePoll(load);

  const first = list?.[0]?.number;
  useEffect(() => {
    if (!tablet || inv || !first) return;
    const id = setTimeout(() => { getInvoice(first).then(setInv).catch(() => undefined); }, 0);
    return () => clearTimeout(id);
  }, [tablet, inv, first]);

  const say = (text: string, error = false) => { setMsg({ text, error }); announce(text); };
  const fail = (e: unknown, sending = false) => {
    if (pending === 'waive' && e instanceof ApiError && e.status === 403) return say(t.waiveAdmin, true);
    say(plain(e, cs.lang, sending), true);
  };

  const open = async (number: string) => {
    setBusy(true); setMsg(null); setIntent(null); setReason(''); setAmountIn(''); setReference(''); setPending(null); setDiscounting(false); setReceiptId(null);
    try { setInv(await getInvoice(number)); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const running = useRef(false);
  const run = async (fn: () => Promise<string>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    try {
      const text = await fn();
      haptic('tap');
      say(text);
      if (inv) setInv(await getInvoice(inv.number).catch(() => inv));
      load();
    } catch (e) { fail(e, true); } finally { running.current = false; setBusy(false); }
  };

  const pay = () => run(async () => {
    if (method === 'insurance' && !reference.trim()) throw new Error(t.needRef);
    const minor = amountIn.trim() ? toMinor(amountIn, false, inv!.currency) : undefined;
    // Never fall back to "full amount" when the cashier typed something unreadable (e.g. "1,500").
    if (minor === null) throw new Error(t.badAmount);
    const p = await recordPayment(inv!.number, method === 'insurance' ? 'insurance' : 'cash', minor, method === 'insurance' ? reference.trim() : undefined);
    if (FEATURE_READY.cashierReceipt && p.payment_id) setReceiptId(p.payment_id);
    return `${t.paid} ${p.receipt_number} · ${p.display}`;
  });
  const momo = () => run(async () => {
    if (!phone.trim() && !reference.trim()) throw new Error(t.needPhone);
    const i = await requestMobileMoney(inv!.number, phone.trim(), provider, reference);
    setIntent(i);
    if (i.status === 'failed') throw new Error(cs.momoFailed);
    if (i.status !== 'succeeded') return t.momoSent;
    if (FEATURE_READY.cashierReceipt) setReceiptId(String(i.id));
    return `${t.paid} ${i.receipt_number ?? ''} · ${i.display}`;
  });
  const poll = () => run(async () => {
    const i = await getIntent(intent!.id);
    setIntent(i);
    if (FEATURE_READY.cashierReceipt && i.status === 'succeeded') setReceiptId(String(i.id));
    return `${t.intentStatus}: ${cs.momoStatus[i.status] ?? i.status}${i.receipt_number ? ` · ${i.receipt_number}` : ''}`;
  });
  const settle = () => run(async () => {
    if (!reason.trim()) throw new Error(t.needReason);
    if (pending === 'waive') { await waiveInvoice(inv!.number, reason.trim()); setPending(null); return t.waivedDone; }
    await deferInvoice(inv!.number, reason.trim());
    setPending(null);
    return t.deferredDone;
  });

  // KPIs (header): from today's shift report and the waiting list.
  const tot = report?.totals[0];
  const deferredCount = list?.filter((i) => i.status === 'deferred').length ?? 0;
  const kpis = [
    { label: c.collected, value: money(tot?.total ?? 0, tot?.currency ?? 'XAF') },
    { label: c.paymentsK, value: String(tot?.count ?? 0) },
    { label: c.deferredK, value: String(deferredCount) },
  ];

  const nav = language === 'fr'
    ? { home: 'Caisse', claims: 'Réclamations', alerts: 'Alertes', me: 'Profil' }
    : { home: 'Cashier', claims: 'Claims', alerts: 'Alerts', me: 'Me' };

  const header = (
    <View style={{ backgroundColor: k.hc ? colors.white : k.p.clinicalNavy, borderWidth: k.hc ? 2 : 0, borderColor: colors.ink, borderRadius: tablet ? radius.hero : radius.card, paddingHorizontal: space(6), paddingVertical: space(5), flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(5) }}>
      <Seal />
      <View style={{ flexGrow: 1, flexShrink: 1 }}>
        <AppText variant="caption" color={k.hc ? colors.ink : k.p.iceCyan}>{c.cashierToday}</AppText>
        <AppText variant="title" accessibilityRole="header" color={k.hc ? colors.ink : k.p.glacier} style={{ fontSize: typeScale.title }}>{c.billingDesk}</AppText>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3) }}>
        {kpis.map((x) => (
          <View key={x.label} accessible accessibilityLabel={`${x.label}: ${x.value}`} style={{ backgroundColor: k.hc ? colors.white : k.p.imperial, borderWidth: k.hc ? 2 : 0, borderColor: colors.ink, borderRadius: radius.md, paddingHorizontal: space(4), paddingVertical: space(2.5), minWidth: 130, gap: 2 }}>
            <AppText variant="caption" weight="regular" color={k.hc ? colors.ink : k.p.softSteel}>{x.label}</AppText>
            <AppText variant="headline" weight="bold" color={k.hc ? colors.ink : k.p.glacier}>{x.value}</AppText>
          </View>
        ))}
      </View>
    </View>
  );

  const listPane = (
    <View style={{ width: tablet ? '36%' : undefined, maxWidth: tablet ? 400 : undefined, minWidth: tablet ? 260 : undefined, gap: space(2.5) }}>
      {FEATURE_READY.cashierShift && <ShiftPanel k={k} onChange={load} />}
      {FEATURE_READY.cashierLookup && <FindBill k={k} onPick={open} />}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) }}>
        <AppText variant="body" weight="bold" accessibilityRole="header" color={k.hc ? k.text : k.p.clinicalNavy}>{t.waitingToPay}{list ? ` · ${list.length}` : ''}</AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={t.refresh} onPress={load} hitSlop={8} style={{ minWidth: minTarget, minHeight: minTarget, alignItems: 'center', justifyContent: 'center' }}>
          <KIcon d={KI.refresh} color={k.hc ? colors.ink : k.p.slate} />
        </Pressable>
      </View>
      {list?.length === 0 && <AppText variant="secondary" color={k.muted}>{t.noneWaiting}</AppText>}
      {list?.map((i) => {
        const selected = inv?.number === i.number;
        const meta = [i.ticket, i.lines?.map((l) => l.description).join(' + '), i.department?.name].filter(Boolean).join(' · ');
        return (
          <Pressable
            key={i.number}
            accessibilityRole="button"
            accessibilityLabel={`${i.patient?.full_name ?? ''}, ${t.ticket} ${i.ticket ?? ''}, ${t.outstanding} ${i.display.outstanding}${i.priority === 'emergency' ? `, ${t.emergency}` : ''}`}
            accessibilityState={{ selected }}
            onPress={() => open(i.number)}
            style={{ minHeight: minTarget, backgroundColor: k.panel, borderWidth: selected ? 2 : k.hc ? 2 : 1.5, borderColor: selected ? k.primary : k.border, borderRadius: radius.lg, paddingHorizontal: space(4), paddingVertical: space(3.5), flexDirection: 'row', alignItems: 'center', gap: space(3) }}
          >
            <View style={{ flex: 1, gap: 3 }}>
              <AppText weight="semibold" style={{ fontSize: typeScale.body }}>{i.patient?.full_name ?? i.number}</AppText>
              <AppText variant="caption" weight="regular" color={k.muted} numberOfLines={2}>{meta}</AppText>
              {i.priority === 'emergency' || i.status === 'deferred' ? (
                <View style={{ flexDirection: 'row', gap: space(2) }}>
                  {i.priority === 'emergency' && <KPill k={k} tone="danger" label={t.emergency} />}
                  {i.status === 'deferred' && <KPill k={k} tone="primary" label={t.status.deferred} />}
                </View>
              ) : null}
            </View>
            <AppText weight="bold" color={k.hc ? k.text : k.p.clinicalNavy}>{amount(i.outstanding, i.currency)}</AppText>
          </Pressable>
        );
      })}
      {FEATURE_READY.cashierDailyReport && canDaily && <DailyReportButton k={k} />}
    </View>
  );

  const open_ = inv && (inv.status === 'unpaid' || inv.status === 'part_paid' || inv.status === 'deferred');
  const methods: { key: Method; label: string; icon: string }[] = [
    { key: 'mobile_money', label: t.mobileMoney, icon: KI.phone },
    { key: 'cash', label: t.cash, icon: KI.cash },
    // Insurance settlement ends in notYet(): offered only once FEATURE_READY.cashierInsurance is on.
    ...(FEATURE_READY.cashierInsurance ? [{ key: 'insurance' as Method, label: t.insurance, icon: KI.shield }] : []),
  ];
  const cashLabel = `${c.recordCash} ${amountIn.trim() ? money(toMinor(amountIn, false, inv?.currency) ?? 0, inv?.currency) : inv?.display.outstanding ?? ''} ${c.inCash}`;

  const detail = inv ? (
    <KPanel k={k} style={{ flex: tablet ? 1 : undefined, gap: space(4) }}>
      {!tablet && <KButton k={k} kind="ghost" icon={KI.back} label={t.back} height={48} onPress={() => setInv(null)} />}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: space(3) }}>
        <View style={{ flexShrink: 1, gap: space(1) }}>
          <AppText variant="title" accessibilityRole="header" style={{ fontSize: typeScale.title }}>{[inv.patient?.full_name, inv.ticket].filter(Boolean).join(' · ')}</AppText>
          <AppText variant="secondary" color={k.muted}>{[inv.number, inv.department?.name, inv.patient?.medical_id].filter(Boolean).join(' · ')}</AppText>
          <KPill k={k} tone={statusTone[inv.status] ?? 'neutral'} label={t.status[inv.status] ?? inv.status} />
        </View>
        <View accessible accessibilityLabel={`${c.totalDue}: ${inv.display.outstanding}`} style={{ alignItems: 'flex-end' }}>
          <AppText variant="caption" weight="regular" color={k.muted}>{c.totalDue}</AppText>
          <AppText variant="display" color={k.hc ? k.text : k.p.clinicalNavy}>{inv.display.outstanding}</AppText>
        </View>
      </View>

      <View style={{ borderTopWidth: 1, borderColor: k.border }}>
        {inv.lines?.map((l, i) => (
          <View key={i} accessible accessibilityLabel={`${l.description}, ${t.qty} ${l.qty}, ${money(l.amount, inv.currency)}`}
            style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2), paddingVertical: space(3), borderBottomWidth: 1, borderColor: k.border }}>
            <AppText style={{ flex: 1, fontSize: typeScale.body }}>{l.description}{l.qty > 1 ? ` × ${l.qty}` : ''}</AppText>
            <AppText weight="semibold" style={{ fontSize: typeScale.body }}>{amount(l.amount, inv.currency)}</AppText>
          </View>
        ))}
        {inv.payments?.filter((p) => !p.voided).map((p) => (
          <Pressable key={p.receipt_number || p.payment_id} disabled={!FEATURE_READY.cashierReceipt || !p.payment_id} onPress={() => setReceiptId(p.payment_id!)}
            accessibilityRole={FEATURE_READY.cashierReceipt && p.payment_id ? 'button' : undefined} accessibilityLabel={`${cs.viewReceipt} ${p.receipt_number}, ${p.display}`}
            style={{ minHeight: minTarget, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: space(2), borderBottomWidth: 1, borderColor: k.border }}>
            <AppText variant="secondary" color={k.muted}>{p.receipt_number} · {tenderName(p.method, cs.lang)}</AppText>
            <AppText variant="secondary" color={k.muted}>− {p.display}</AppText>
          </Pressable>
        ))}
      </View>
      {FEATURE_READY.cashierCoverage && <CoverageView k={k} inv={inv} />}
      {receiptId && <ReceiptPanel k={k} paymentId={receiptId} onClose={() => setReceiptId(null)} />}

      {open_ && (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel={c.method} style={{ flexDirection: 'row', gap: space(2.5) }}>
            {methods.map((m) => {
              const sel = method === m.key;
              return (
                <Pressable key={m.key} accessibilityRole="radio" accessibilityLabel={m.label} accessibilityState={{ checked: sel, selected: sel }} onPress={() => setMethod(m.key)}
                  style={{ flex: 1, minWidth: 0, minHeight: 72, borderRadius: radius.lg, borderWidth: sel ? (k.hc ? 4 : 2) : k.hc ? 2 : 2, borderColor: sel ? k.primary : k.border, backgroundColor: sel && !k.hc ? k.p.primaryBg : k.panel, alignItems: 'center', justifyContent: 'center', gap: space(1.5), padding: space(2) }}>
                  <KIcon d={m.icon} color={k.hc ? colors.ink : k.p.clinicalNavy} />
                  <AppText weight={sel ? 'bold' : 'semibold'} center color={k.hc ? k.text : k.p.clinicalNavy} style={{ fontSize: typeScale.body }}>{m.label}</AppText>
                </Pressable>
              );
            })}
          </View>

          {method === 'mobile_money' && (
            <View style={{ gap: space(3) }}>
              <View accessibilityRole="radiogroup" accessibilityLabel={t.provider} style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
                {(['mtn', 'orange'] as const).map((pv) => {
                  const sel = provider === pv;
                  const label = pv === 'mtn' ? t.mtn : t.orange;
                  return (
                    <Pressable key={pv} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: sel }} onPress={() => setProvider(pv)}
                      style={{ minHeight: minTarget, paddingHorizontal: space(4), borderRadius: radius.pill, justifyContent: 'center', borderWidth: sel ? 2 : 1, borderColor: sel ? k.primary : k.border, backgroundColor: sel && !k.hc ? k.p.primaryBg : k.panel }}>
                      <AppText variant="secondary" weight={sel ? 'bold' : 'medium'} color={sel && !k.hc ? k.p.techBlue : k.text}>{sel ? `✓ ${label}` : label}</AppText>
                    </Pressable>
                  );
                })}
              </View>
              <KField k={k} label={t.phone} keyboardType="phone-pad" value={phone} onChangeText={setPhone} autoComplete="tel" />
              <KField k={k} label={cs.momoNumber} value={reference} onChangeText={setReference} autoCapitalize="characters" />
              {intent && (
                <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space(3) }}>
                  <AppText weight="semibold">{t.intentStatus}: {cs.momoStatus[intent.status] ?? intent.status}{intent.msisdn_last4 ? ` · ****${intent.msisdn_last4}` : ''}</AppText>
                  <KButton k={k} kind="ghost" label={t.checkStatus} height={48} onPress={poll} disabled={busy} />
                </View>
              )}
            </View>
          )}
          {method === 'cash' && <KField k={k} label={t.amountXaf} keyboardType="number-pad" value={amountIn} onChangeText={setAmountIn} />}
          {method === 'insurance' && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3) }}>
              <KField k={k} label={t.insuranceRef} value={reference} onChangeText={setReference} />
              <KField k={k} label={t.amountXaf} keyboardType="number-pad" value={amountIn} onChangeText={setAmountIn} />
            </View>
          )}

          {discounting && (
            <DiscountPanel k={k} inv={inv} onCancel={() => setDiscounting(false)} onDone={(text) => { setDiscounting(false); say(text); load(); }} />
          )}
          {pending && (
            <View style={{ gap: space(2) }}>
              <KField k={k} label={t.reason} value={reason} onChangeText={setReason} autoFocus />
              <View style={{ flexDirection: 'row', gap: space(2.5), flexWrap: 'wrap' }}>
                <KButton k={k} kind="ghost" label={c.cancel} onPress={() => { setPending(null); setReason(''); }} disabled={busy} />
                <KButton k={k} label={pending === 'waive' ? c.confirmWaive : c.confirmDefer} onPress={settle} loading={busy} disabled={busy} hint={pending === 'waive' ? t.waiveAdmin : undefined} />
              </View>
            </View>
          )}

          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2.5), marginTop: 'auto' }}>
            {(inv.status === 'unpaid' || inv.status === 'part_paid') && !pending && (
              <>
                {FEATURE_READY.cashierDiscount && canDiscount && !discounting ? <KButton k={k} kind="ghost" label={cs.discount} onPress={() => setDiscounting(true)} disabled={busy} /> : null}
                {/* Waive and defer end in notYet(): hidden until FEATURE_READY turns them on. */}
                {FEATURE_READY.cashierWaive ? <KButton k={k} kind="ghost" label={c.waive} onPress={() => setPending('waive')} disabled={busy} hint={t.waiveAdmin} /> : null}
                {FEATURE_READY.cashierDefer ? <KButton k={k} kind="ghost" label={c.deferEmergency} onPress={() => setPending('defer')} disabled={busy} /> : null}
              </>
            )}
            <View style={{ flexGrow: 1 }} />
            {method === 'mobile_money' && <KButton k={k} label={reference.trim() ? `${cs.momoRecord} · ${inv.display.outstanding}` : `${c.requestBy} ${inv.display.outstanding} ${c.byMomo}`} onPress={momo} loading={busy} disabled={busy || intent?.status === 'pending'} />}
            {method === 'cash' && <KButton k={k} label={cashLabel} onPress={pay} loading={busy} disabled={busy} />}
            {method === 'insurance' && <KButton k={k} label={c.recordInsurance} onPress={pay} loading={busy} disabled={busy} />}
          </View>
        </>
      )}
    </KPanel>
  ) : tablet ? (
    <KPanel k={k} style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 320 }}>
      <AppText color={k.muted} center>{c.selectInvoice}</AppText>
    </KPanel>
  ) : null;

  return (
    <KScreen dark={false} label={t.cashierTitle}>
      {header}
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      {tablet ? (
        <View style={{ flexDirection: 'row', gap: space(5), alignItems: 'stretch' }}>
          {listPane}
          {detail}
        </View>
      ) : (detail || listPane)}
    </KScreen>
  );
}
