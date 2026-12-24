/**
 * Cashier desk panels wired to Medicuria M19 billing (see ./api.ts): own cash drawer, receipt view/print, discount request,
 * bill lookup, read-only insurance cover split and the daily cashier report. Every refusal is shown with the service's message.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../components';
import { minTarget, radius, space } from '../theme';
import { money } from '../console/api';
import type { Invoice } from '../console/api';
import { KButton, KField, KI, KMessage, KPanel, KPill, type Kit } from '../console/kit';
import { useAnnounce } from '../console/ui';
import {
  findInvoices, getReceipt, htmlText, InvoiceHit, myShift, openShift, printDailyReport, PrintedDocument, printReceipt, Receipt,
  requestDiscount, shareDocument, Shift, submitShift,
} from './api';
import { useCashierT } from './i18n';
import { codeWords, plain, refusalCode, startOfDay, tenderName } from '../drawn/wire/money/kit';
import { hospitalToday, showDateTime, typedDate } from '../drawn/wire/util';
import { toMinor } from '../money/units';

type Msg = { text: string; error?: boolean } | null;
export { toMinor };

function useMsg() {
  const announce = useAnnounce();
  const [msg, setMsg] = useState<Msg>(null);
  const say = (text: string, error = false) => { setMsg({ text, error }); announce(text); };
  return { msg, say, clear: () => setMsg(null) };
}

// ---------------------------------------------------------------- shift drawer
export function ShiftPanel({ k, onChange }: { k: Kit; onChange?: () => void }) {
  const s = useCashierT();
  const { msg, say } = useMsg();
  const [shift, setShift] = useState<Shift | null | undefined>(undefined);
  const [float, setFloat] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    try { setShift(await myShift()); } catch (e) { say(plain(e, s.lang), true); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    myShift().then((x) => { if (live) setShift(x); }).catch((e) => { if (live) say(plain(e, s.lang), true); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = async (fn: () => Promise<string>) => {
    setBusy(true);
    try { say(await fn()); await load(); onChange?.(); } catch (e) { say(plain(e, s.lang, true), true); } finally { setBusy(false); }
  };
  const open = () => act(async () => {
    const m = toMinor(float, true);
    if (m === null) throw new Error(s.badAmount);
    await openShift('XAF', m);
    setFloat('');
    return s.drawerOpened;
  });
  const handOver = () => act(async () => {
    const r = await submitShift(shift!);
    return `${s.handedOver}: ${money(r.expectedCashMinor, shift!.currency)}`;
  });

  return (
    <KPanel k={k} label={s.drawer}>
      <AppText variant="body" weight="bold" accessibilityRole="header">{s.drawer}</AppText>
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      {shift === null && (
        <>
          <AppText variant="secondary" color={k.muted}>{s.noDrawer}</AppText>
          <KField k={k} label={`${s.openingFloat} (XAF)`} keyboardType="number-pad" value={float} onChangeText={setFloat} />
          <KButton k={k} label={s.openDrawer} icon={KI.cash} onPress={open} loading={busy} disabled={busy} height={48} />
        </>
      )}
      {shift && (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) }}>
            <KPill k={k} tone={shift.status === 'OPEN' ? 'success' : 'warning'} label={shift.status === 'OPEN' ? s.drawerOpen : s.drawerSubmitted} />
            <AppText variant="caption" color={k.muted}>{s.openedAt} {showDateTime(shift.openedAt, s.lang)} · {s.openingFloat} {money(shift.openingFloatMinor, shift.currency)}</AppText>
          </View>
          {shift.expectedCashMinor != null && (
            <AppText weight="semibold" accessibilityLabel={`${s.expectedCash}: ${money(shift.expectedCashMinor, shift.currency)}`}>
              {s.expectedCash}: {money(shift.expectedCashMinor, shift.currency)}
            </AppText>
          )}
          {shift.canSubmit && (
            <>
              <AppText variant="caption" color={k.muted}>{s.handOverHint}</AppText>
              <KButton k={k} kind="ghost" label={s.handOver} onPress={handOver} loading={busy} disabled={busy} height={48} />
            </>
          )}
        </>
      )}
    </KPanel>
  );
}

// ---------------------------------------------------------------- receipt
export function ReceiptPanel({ k, paymentId, onClose }: { k: Kit; paymentId: string; onClose: () => void }) {
  const s = useCashierT();
  const { msg, say } = useMsg();
  const [r, setR] = useState<Receipt | null>(null);
  const [doc, setDoc] = useState<PrintedDocument | null>(null);
  const [shown, setShown] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    getReceipt(paymentId).then((x) => { if (live) setR(x); }).catch((e) => { if (live) say(plain(e, s.lang), true); });
    return () => { live = false; };
  }, [paymentId]); // eslint-disable-line react-hooks/exhaustive-deps

  const print = async () => {
    setBusy(true);
    try {
      const d = await printReceipt(paymentId, s.lang);
      setDoc(d);
      const shared = await shareDocument(d);
      if (!shared) { setShown(htmlText(d.html)); say(s.shareUnavailable); }
    } catch (e) { say(plain(e, s.lang), true); } finally { setBusy(false); }
  };
  const row = (label: string, value?: number | null) => value == null || !r ? null : (
    <View key={label} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2) }}>
      <AppText variant="secondary" color={k.muted}>{label}</AppText>
      <AppText variant="secondary" weight="semibold">{money(value, r.currency)}</AppText>
    </View>
  );
  return (
    <KPanel k={k} label={s.receipt}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <AppText variant="body" weight="bold" accessibilityRole="header">{s.receipt}{r ? ` ${r.receiptNumber}` : ''}</AppText>
        <KButton k={k} kind="ghost" label={s.close} onPress={onClose} height={minTarget} />
      </View>
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      {r && (
        <View style={{ gap: space(1.5) }}>
          <AppText variant="caption" color={k.muted}>{[r.invoiceNumber, `${s.method}: ${tenderName(r.tenderCode, s.lang)}`, showDateTime(r.issuedAt, s.lang)].filter(Boolean).join(' · ')}</AppText>
          <AppText variant="headline" weight="bold">{money(r.amountMinor, r.currency)}</AppText>
          {row(s.received, r.receivedMinor)}
          {row(s.change, r.changeMinor)}
          {row(s.balanceAfter, r.balanceAfterMinor)}
        </View>
      )}
      {doc && (
        <AppText variant="caption" color={k.muted}>{s.copy} {doc.copyNo}{doc.official ? '' : ` · ${s.notOfficial}`}</AppText>
      )}
      <KButton k={k} label={s.printReceipt} icon={KI.check} onPress={print} loading={busy} disabled={busy || !r} height={48} />
      {shown && <AppText variant="secondary" selectable>{shown}</AppText>}
    </KPanel>
  );
}

// ---------------------------------------------------------------- discount request
export function DiscountPanel({ k, inv, onDone, onCancel }: { k: Kit; inv: Invoice; onDone: (text: string) => void; onCancel: () => void }) {
  const s = useCashierT();
  const { msg, say } = useMsg();
  const lines = (inv.lines ?? []).filter((l) => !!l.charge_id);
  const [charge, setCharge] = useState<string | null>(lines[0]?.charge_id ?? null);
  const [amountIn, setAmountIn] = useState('');
  const [basis, setBasis] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    const m = toMinor(amountIn, false, inv.currency);
    if (m === null) return say(s.badAmount, true);
    if (!basis.trim()) return say(s.needBasis, true);
    setBusy(true);
    try { await requestDiscount(charge!, m, basis.trim()); onDone(s.discountSent); } catch (e) { say(refusalCode(e) === 'invalid_state' ? s.discountTooLate : plain(e, s.lang, true), true); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space(2.5) }}>
      <AppText weight="bold" accessibilityRole="header">{s.discount}</AppText>
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      {lines.length === 0 ? <AppText variant="secondary" color={k.muted}>{s.discountNoLines}</AppText> : (
        <>
          <View accessibilityRole="radiogroup" accessibilityLabel={s.discountLine} style={{ gap: space(1.5) }}>
            {lines.map((l) => {
              const sel = charge === l.charge_id;
              return (
                <Pressable key={l.charge_id!} accessibilityRole="radio" accessibilityState={{ checked: sel }} accessibilityLabel={`${l.description}, ${money(l.amount, inv.currency)}`} onPress={() => setCharge(l.charge_id!)}
                  style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: radius.md, borderWidth: sel ? 2 : 1, borderColor: sel ? k.primary : k.border }}>
                  <AppText variant="secondary" weight={sel ? 'bold' : 'regular'}>{l.description} · {money(l.amount, inv.currency)}</AppText>
                </Pressable>
              );
            })}
          </View>
          <KField k={k} label={s.discountAmount} keyboardType="number-pad" value={amountIn} onChangeText={setAmountIn} />
          <KField k={k} label={s.discountBasis} value={basis} onChangeText={setBasis} maxLength={160} />
        </>
      )}
      <View style={{ flexDirection: 'row', gap: space(2.5), flexWrap: 'wrap' }}>
        <KButton k={k} kind="ghost" label={s.cancel} onPress={onCancel} disabled={busy} height={48} />
        {lines.length > 0 && <KButton k={k} label={s.discountSend} onPress={send} loading={busy} disabled={busy || !charge} height={48} />}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- bill lookup
export function FindBill({ k, onPick }: { k: Kit; onPick: (number: string) => void }) {
  const s = useCashierT();
  const { msg, say, clear } = useMsg();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<InvoiceHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true); clear();
    try { const h = await findInvoices(q); setHits(h); if (h.length === 0) say(s.noMatch); } catch (e) { say(plain(e, s.lang), true); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space(2) }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), alignItems: 'flex-end' }}>
        <KField k={k} label={s.find} placeholder={s.findHint} value={q} onChangeText={setQ} onSubmitEditing={go} returnKeyType="search" autoCapitalize="none" />
        <KButton k={k} kind="ghost" label={s.search} onPress={go} loading={busy} disabled={busy || !q.trim()} height={48} />
      </View>
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      {hits?.map((h) => (
        <Pressable key={h.invoiceId} accessibilityRole="button" onPress={() => onPick(h.invoiceNumber || h.invoiceId)}
          accessibilityLabel={`${h.invoiceNumber ?? h.invoiceId}, ${h.patientRef ?? ''}, ${money(h.patientDueMinor, h.currency.trim())}`}
          style={{ minHeight: minTarget, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2), paddingHorizontal: space(3), borderWidth: 1, borderColor: k.border, borderRadius: radius.md }}>
          <AppText variant="secondary" style={{ flex: 1 }}>{h.invoiceNumber ?? h.invoiceId} · {h.patientRef ?? ''} · {s.invoiceStatus[h.status] ?? codeWords(h.status)}</AppText>
          <AppText variant="secondary" weight="bold">{money(h.patientDueMinor, h.currency.trim())}</AppText>
        </Pressable>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------- insurance cover (read-only)
export function CoverageView({ k, inv }: { k: Kit; inv: Invoice }) {
  const s = useCashierT();
  const c = inv.coverage;
  if (!c) return null;
  return (
    <View accessible accessibilityLabel={`${s.coverage}: ${s.insurerShare} ${money(c.payer_minor, inv.currency)}, ${s.patientShare} ${money(c.patient_minor, inv.currency)}`}
      style={{ gap: space(1.5), padding: space(3), borderRadius: radius.md, borderWidth: 1, borderColor: k.border }}>
      <AppText variant="secondary" weight="bold">{s.coverage}</AppText>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="secondary" color={k.muted}>{s.insurerShare}</AppText>
        <AppText variant="secondary" weight="semibold">{money(c.payer_minor, inv.currency)}</AppText>
      </View>
      {c.allocations.map((a, i) => (
        <AppText key={i} variant="caption" color={k.muted}>{a.payer} · {money(a.amount, inv.currency)} · {s.shareStatus[a.status] ?? codeWords(a.status)}</AppText>
      ))}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="secondary" color={k.muted}>{s.patientShare}</AppText>
        <AppText variant="secondary" weight="semibold">{money(c.patient_minor, inv.currency)}</AppText>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------- daily report (m19:print)
export function DailyReportButton({ k }: { k: Kit }) {
  const s = useCashierT();
  const { msg, say } = useMsg();
  const [busy, setBusy] = useState(false);
  const [shown, setShown] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    try {
      // The day begins at midnight in the hospital, whatever the phone's own clock zone.
      const d = await printDailyReport(s.lang, new Date(startOfDay(typedDate(hospitalToday()))!), new Date());
      if (await shareDocument(d)) say(s.dailyReportSent); else { setShown(htmlText(d.html)); say(s.shareUnavailable); }
    } catch (e) { say(plain(e, s.lang), true); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: space(2) }}>
      <KButton k={k} kind="ghost" label={s.dailyReport} icon={KI.cash} onPress={run} loading={busy} disabled={busy} height={48} />
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      {shown && <AppText variant="secondary" selectable>{shown}</AppText>}
    </View>
  );
}
