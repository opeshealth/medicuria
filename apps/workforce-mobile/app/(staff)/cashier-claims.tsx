/** CashierClaims design: insurance claims list + navy shift report panel with method split and shift close. */
import React, { useCallback, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { radius, space, colors, type as typeScale } from '../../src/theme';
import { Claim, closeShift, listClaims, listWaiting, money, shiftReport, ShiftReport } from '../../src/g7/api';
import { useAnnounce } from '../../src/g7/ui';
import { amount, KBar, KButton, KI, KIcon, KMessage, KPanel, KPill, KScreen, Tone, useKit , usePoll } from '../../src/g7/kit';
import { useT } from '../../src/i18n/g7';
import { useCashierT } from '../../src/cashier/i18n';
import { useA11y } from '../../src/a11y/A11yProvider';
import { errorText } from '../../src/consult/text';
import { P, useCan } from '../../src/medicuria/permissions';

const claimTone: Record<string, Tone> = { draft: 'neutral', submitted: 'primary', partially_paid: 'warning', paid: 'success', rejected: 'danger' };
const dmy = (d: string, lang: string) => { const x = new Date(d); return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString(lang, { day: 'numeric', month: 'short' }); };

export default function CashierClaims() {
  const t = useT();
  const c = t.k7;
  const router = useRouter();
  const k = useKit(false);
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { language } = useA11y();
  const canHandOver = useCan(P.billingCashier);

  const [claims, setClaims] = useState<Claim[] | null>(null);
  const [report, setReport] = useState<ShiftReport | null>(null);
  const [deferred, setDeferred] = useState(0);
  const cs = useCashierT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [cl, r, w] = await Promise.all([listClaims(), shiftReport(), listWaiting()]);
      setClaims(cl); setReport(r); setDeferred(w.filter((i) => i.status === 'deferred').length);
    } catch (e) { setMsg({ text: errorText(e, language), error: true }); }
  }, [language]);
  usePoll(load);

  // Hand-over only: the cashier cannot send a count or close their own drawer (CashierService.submitShift / closeShift maker-checker).
  const close = async () => {
    setBusy(true);
    try { const r = await closeShift(); const m = `${cs.handedOver}: ${money(r.expectedCashMinor, report?.totals[0]?.currency ?? 'XAF')}`; setMsg({ text: m }); announce(m); load(); }
    catch (e) { const m = errorText(e, language); setMsg({ text: m, error: true }); announce(m); }
    finally { setBusy(false); }
  };

  const tot = report?.totals[0];
  const methodLabel = (m: string) => (m === 'cash' ? t.cash : m === 'mobile_money' ? t.mobileMoney : m === 'insurance' ? t.insurance : m === 'card' ? c.card : m);
  const splitColor: Record<string, string> = { mobile_money: k.p.iceCyan, cash: k.p.signalBlue, insurance: k.p.softSteel, card: k.p.softSteel };
  const split = tot ? Object.entries(tot.by_method).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) : [];
  const navy = !k.hc;
  const fg = navy ? k.p.glacier : colors.ink;

  const claimsPane = (
    <KPanel k={k} style={{ flex: tablet ? 1.6 : undefined }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2), flexWrap: 'wrap' }}>
        <AppText variant="title" accessibilityRole="header" style={{ fontSize: typeScale.title }}>{c.claimsTitle}</AppText>
        <KButton k={k} kind="ghost" icon={KI.back} label={t.cashierTitle} height={48} onPress={() => router.back()} />
      </View>
      {claims?.length === 0 && <AppText color={k.muted}>{c.noClaims}</AppText>}
      {claims?.map((cl) => {
        const st = c.claimStatus[cl.status] ?? cl.status;
        return (
          <View key={cl.number} accessible accessibilityLabel={`${cl.payer?.name ?? ''}, ${cl.number}, ${c.period} ${dmy(cl.period_from, language)} – ${dmy(cl.period_to, language)}, ${money(cl.total_claimed, cl.currency)}, ${st}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: space(3.5), paddingHorizontal: space(3.5), paddingVertical: space(3), borderWidth: k.hc ? 2 : 1, borderColor: k.border, borderRadius: radius.lg, flexWrap: tablet ? 'nowrap' : 'wrap' }}>
            <KIcon d={KI.shield} size={24} color={k.hc ? colors.ink : k.p.slate} />
            <View style={{ flex: 1, minWidth: 140, gap: 2 }}>
              <AppText weight="semibold" style={{ fontSize: typeScale.body }}>{cl.payer?.name ?? cl.payer?.code ?? '—'}</AppText>
              <AppText variant="caption" weight="regular" color={k.muted}>{cl.number} · {dmy(cl.period_from, language)} – {dmy(cl.period_to, language)}</AppText>
            </View>
            <AppText weight="bold" style={{ fontSize: typeScale.body }}>{amount(cl.total_claimed)}</AppText>
            <KPill k={k} tone={claimTone[cl.status] ?? 'neutral'} label={st} width={108} />
          </View>
        );
      })}
    </KPanel>
  );

  const reportPane = (
    <View accessibilityLabel={c.shiftReportTitle} style={{ flex: tablet ? 1 : undefined, backgroundColor: navy ? k.p.clinicalNavy : colors.white, borderWidth: navy ? 0 : 2, borderColor: colors.ink, borderRadius: radius.hero, padding: space(5.5), gap: space(3.5) }}>
      <AppText variant="caption" accessibilityRole="header" color={navy ? k.p.iceCyan : fg}>
        {c.shiftReportTitle} · {c.today}{report?.from ? ` · ${new Date(report.from).toLocaleDateString(language)}` : ''}
      </AppText>
      <AppText accessibilityLabel={money(tot?.total ?? 0, tot?.currency ?? 'XAF')} variant="display" color={fg} style={{ fontSize: typeScale.display, letterSpacing: -0.8 }}>
        {amount(tot?.total ?? 0)} <AppText variant="headline" weight="bold" color={navy ? k.p.iceCyan : fg} style={{ fontSize: typeScale.headline }}>{tot?.currency ?? 'XAF'}</AppText>
      </AppText>
      {split.map(([m, v]) => (
        <View key={m} style={{ gap: space(1.5) }} accessible accessibilityLabel={`${methodLabel(m)}: ${money(v, tot!.currency)}`}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <AppText variant="secondary" color={navy ? k.p.silverMist : fg}>{methodLabel(m)}</AppText>
            <AppText variant="secondary" weight="bold" color={fg}>{amount(v)} · {Math.round((100 * v) / Math.max(1, tot!.total))}%</AppText>
          </View>
          <KBar k={{ ...k, dark: true }} pct={(100 * v) / Math.max(1, tot!.total)} color={splitColor[m] ?? k.p.signalBlue} height={8} />
        </View>
      ))}
      <AppText variant="caption" weight="regular" color={navy ? k.p.softSteel : fg}>{tot?.count ?? 0} {c.paymentsLower} · {deferred} {c.deferredLower}</AppText>
      {canHandOver ? (
        <View style={{ marginTop: 'auto', gap: space(3) }}>
          <AppText variant="caption" weight="regular" color={navy ? k.p.softSteel : fg}>{cs.handOverHint}</AppText>
          <KButton k={k} kind="light" label={cs.handOver} onPress={close} loading={busy} disabled={busy} />
        </View>
      ) : null}
    </View>
  );

  return (
    <KScreen dark={false} label={c.claimsTitle}>
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
      <View style={{ flexDirection: tablet ? 'row' : 'column', gap: space(4.5), alignItems: 'stretch' }}>
        {claimsPane}
        {reportPane}
      </View>
    </KScreen>
  );
}
