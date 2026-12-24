import React, { useEffect, useRef, useState } from 'react';
import { VerifyGate } from '../patient-code/visit/VerifyGate';
import { Linking, Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, Button, ReadAloudButton, Screen } from '../../src/components';
import { DCard, Eyebrow, ICON, IconTile, PrimaryAction, RadioDot, TopBar, mono } from '../patient-code/visit/design';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { ApiError } from '../../src/api/client';
import { useAnnounce } from '../patient-code/shared/hooks';
import { useT } from '../patient-code/words/visit';
import { useBT } from '../patient-code/words/blockers';
import { Invoice, PaymentIntent, Provider, getMyInvoice, getPayment, isFinal, startMobileMoney, xaf } from '../patient-code/visit/api';

/** Stop automatic status checks after 5 minutes; the patient can check again by hand. */
export const PAY_POLL_MAX_MS = 5 * 60 * 1000;

type Method = Provider | 'cashier';

function PayInner() {
  const router = useRouter();
  const t = useT();
  const bt = useBT();
  const [stale, setStale] = useState(false);
  const announce = useAnnounce();
  const { palette, highContrast, textScale } = useA11y();
  const { width } = useWindowDimensions();
  const wide = width >= 768;

  const [invoice, setInvoice] = useState<Invoice | null | undefined>(undefined);
  const [loadError, setLoadError] = useState(false);
  const [method, setMethod] = useState<Method>('mtn');
  const [phone, setPhone] = useState('');
  const [intent, setIntent] = useState<PaymentIntent | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  async function load() {
    setLoadError(false);
    try {
      setInvoice(await getMyInvoice());
    } catch {
      setLoadError(true);
    }
  }
  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    return () => {
      if (timer.current) clearInterval(timer.current);
    };
  }, []);

  function poll(id: string) {
    if (timer.current) clearInterval(timer.current);
    setStale(false);
    const started = Date.now();
    timer.current = setInterval(async () => {
      if (Date.now() - started > PAY_POLL_MAX_MS) {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setStale(true);
        return;
      }
      try {
        const p = await getPayment(id);
        setIntent(p);
        if (isFinal(p.status)) {
          if (timer.current) clearInterval(timer.current);
          timer.current = null;
          const m = p.status === 'succeeded' ? t.succeeded(p.receipt_number) : t.failed(p.failure_reason);
          announce(m, p.status === 'succeeded' ? 'called' : 'tap');
          if (p.status === 'succeeded') load();
        }
      } catch {
        /* keep polling; transient network errors are expected on mobile */
      }
    }, 3000);
  }

  async function pay() {
    const digits = phone.replace(/[^0-9+]/g, '');
    if (method === 'cashier' || digits.length < 8) return;
    setBusy(true);
    setMessage(null);
    try {
      const p = await startMobileMoney(digits, method);
      setIntent(p);
      announce(t.waiting, 'tap');
      if (p.redirect_url) Linking.openURL(p.redirect_url).catch(() => undefined);
      if (!isFinal(p.status)) poll(p.id);
    } catch (e) {
      const m = e instanceof ApiError && e.status === 403 ? t.noScope : e instanceof ApiError && e.status === 404 ? t.nothing : e instanceof ApiError ? e.message : t.error;
      setMessage(m);
      announce(m, 'tap');
    } finally {
      setBusy(false);
    }
  }

  const due = invoice ? invoice.outstanding : 0;
  const amount = xaf(due);
  const pending = intent?.status === 'pending';
  const status = intent && isFinal(intent.status) ? intent.status : null;
  const hc = highContrast;
  const inputStyle = {
    minHeight: 52, borderWidth: hc ? 2 : 1, borderColor: hc ? '#000000' : palette.silverMist,
    borderRadius: 14, paddingHorizontal: space(3), backgroundColor: palette.white, color: palette.nightNavy, fontSize: 18,
  } as const;
  const units = (minor: number) => xaf(minor).replace(/ XAF$/, '');

  const bill = invoice ? (
    <View style={{ flex: wide ? 1 : undefined, backgroundColor: hc ? '#000' : palette.clinicalNavy, borderRadius: 24, padding: 20, gap: 14 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: space(2) }}>
        <AppText variant="secondary" color={hc ? '#FFF' : palette.softSteel}>
          {t.invoice('')}<AppText variant="secondary" color={hc ? '#FFF' : palette.softSteel} style={{ fontFamily: mono }}>{invoice.number}</AppText>
        </AppText>
        {invoice.ticket ? (
          <AppText variant="secondary" color={hc ? '#FFF' : palette.softSteel} accessibilityLabel={t.visitTicket(invoice.ticket.split('').join(' '))}>
            {t.visitTicket('')}<AppText variant="secondary" color={hc ? '#FFF' : palette.softSteel} style={{ fontFamily: mono }}>{invoice.ticket}</AppText>
          </AppText>
        ) : null}
      </View>
      <AppText accessibilityLabel={`${due !== invoice.total ? t.toPay : t.total}: ${amount}`} weight="bold" color={palette.glacier} style={{ fontSize: 40 * textScale, lineHeight: 48 * textScale, letterSpacing: -0.8 }}>
        {units(due)} <AppText weight="bold" color={hc ? '#FFF' : palette.iceCyan} style={{ fontSize: 18 * textScale }}>XAF</AppText>
      </AppText>
      <View style={{ height: 1, backgroundColor: hc ? '#FFF' : palette.imperial }} />
      {invoice.lines.map((l, i) => (
        <View key={i} accessible accessibilityLabel={`${l.description}${l.qty > 1 ? ` x${l.qty}` : ''}: ${xaf(l.amount)}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2) }}>
          <AppText color={hc ? '#FFF' : palette.silverMist} style={{ flexShrink: 1 }}>{l.qty > 1 ? `${l.description} x${l.qty}` : l.description}</AppText>
          <AppText weight="semibold" color={palette.glacier}>{units(l.amount)}</AppText>
        </View>
      ))}
      {due !== invoice.total && (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }} accessible accessibilityLabel={`${t.total}: ${xaf(invoice.total)}`}>
          <AppText color={hc ? '#FFF' : palette.silverMist}>{t.total}</AppText>
          <AppText weight="semibold" color={palette.glacier}>{units(invoice.total)}</AppText>
        </View>
      )}
      {due === 0 && <Badge tone="success" label={t.paidAlready} />}
    </View>
  ) : null;

  const methods: { id: Method; icon: string; note: string }[] = [
    { id: 'mtn', icon: ICON.phone, note: method === 'mtn' && phone ? phone : t.mobileNote },
    { id: 'orange', icon: ICON.phone, note: method === 'orange' && phone ? phone : t.mobileNote },
    { id: 'cashier', icon: ICON.cash, note: t.cashierShort },
  ];

  return (
    <Screen accessibilityLabel={t.payTitle}>
      <View style={{ gap: 20, width: '100%', maxWidth: wide ? 960 : undefined, alignSelf: 'center', flexGrow: 1 }}>
        <TopBar title={t.payBill} backLabel={t.back} onBack={() => (router.canGoBack() ? router.back() : router.replace('/(patient)/home' as never))} />

        {loadError && (
          <DCard>
            <AppText>{t.error}</AppText>
            <Button label={t.retry} variant="secondary" onPress={load} />
          </DCard>
        )}
        {invoice === undefined && !loadError && <AppText variant="secondary">{t.loading}</AppText>}
        {invoice === null && (
          <DCard>
            <AppText>{t.nothing}</AppText>
            <Button label={t.done} variant="secondary" onPress={() => router.replace('/(patient)/home' as never)} />
          </DCard>
        )}

        {invoice && (
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: 20, alignItems: wide ? 'flex-start' : 'stretch' }}>
            {bill}
            {due > 0 && (
              <View style={{ flex: wide ? 1 : undefined, gap: 10 }}>
                <Eyebrow>{t.payWith}</Eyebrow>
                <View style={{ gap: 10 }} accessibilityRole="radiogroup" accessibilityLabel={t.method}>
                  {methods.map((m) => {
                    const on = method === m.id;
                    return (
                      <Pressable
                        key={m.id}
                        accessibilityRole="radio"
                        accessibilityLabel={`${t[m.id]}. ${m.note}`}
                        accessibilityState={{ selected: on, disabled: pending }}
                        disabled={pending}
                        onPress={() => { setMethod(m.id); setMessage(null); }}
                        style={{ minHeight: 64, borderRadius: 18, borderWidth: 2, borderColor: hc ? '#000' : on ? palette.techBlue : palette.silverMist, backgroundColor: palette.white, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: space(4), paddingVertical: space(2) }}
                      >
                        <IconTile d={m.icon} size={40} />
                        <View style={{ flex: 1, gap: 2 }}>
                          <AppText weight="semibold">{t[m.id]}</AppText>
                          <AppText variant="secondary" color={palette.slate}>{m.note}</AppText>
                        </View>
                        <RadioDot on={on} />
                      </Pressable>
                    );
                  })}
                </View>

                {method === 'cashier' ? (
                  <AppText>{t.cashierNote}</AppText>
                ) : (
                  <View style={{ gap: space(1), marginTop: space(2) }}>
                    <AppText variant="secondary" weight="semibold">{t.phone}</AppText>
                    <TextInput
                      accessibilityLabel={t.phone}
                      accessibilityHint={t.phoneHint}
                      placeholder={t.phoneHint}
                      placeholderTextColor={palette.steelGrey}
                      keyboardType="phone-pad"
                      autoComplete="tel"
                      value={phone}
                      onChangeText={setPhone}
                      editable={!pending}
                      style={inputStyle}
                    />
                  </View>
                )}

                {pending && (
                  <View accessibilityLiveRegion="polite" style={{ gap: space(2) }}>
                    <Badge tone="warning" label={t.waiting} />
                    {stale && intent ? (
                      <>
                        <AppText>{bt.stillWaiting}</AppText>
                        <Button label={bt.checkAgain} variant="secondary" onPress={() => poll(intent.id)} />
                      </>
                    ) : null}
                    {intent?.redirect_url ? <Button label={t.openProvider} variant="secondary" onPress={() => Linking.openURL(intent.redirect_url!)} /> : null}
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        {status && (
          <DCard>
            <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ gap: space(3) }}>
              <Badge tone={status === 'succeeded' ? 'success' : 'danger'} label={status === 'succeeded' ? t.succeeded(intent!.receipt_number) : t.failed(intent!.failure_reason)} />
              {status === 'succeeded'
                ? <Button label={t.done} onPress={() => router.replace('/(patient)/home' as never)} />
                : <Button label={t.retry} variant="secondary" onPress={() => setIntent(null)} />}
            </View>
          </DCard>
        )}

        {message && (
          <View accessibilityRole="alert">
            <AppText weight="semibold" color={hc ? '#000000' : palette.danger}>{message}</AppText>
          </View>
        )}

        {invoice && due > 0 && method !== 'cashier' && (
          <View style={{ marginTop: 'auto', gap: 10, paddingTop: space(2) }}>
            <PrimaryAction
              label={t.payN(amount)}
              icon={ICON.lock}
              onPress={pay}
              loading={busy}
              disabled={busy || pending || phone.replace(/[^0-9]/g, '').length < 8}
            />
            <AppText variant="secondary" center color={palette.slate}>{t.payFootnote}</AppText>
          </View>
        )}
        <View style={{ alignItems: 'center' }}>
          <ReadAloudButton text={invoice ? `${t.toPay}: ${amount}` : t.payTitle} />
        </View>
      </View>
    </Screen>
  );
}

export default function Pay() {
  return <VerifyGate><PayInner /></VerifyGate>;
}
