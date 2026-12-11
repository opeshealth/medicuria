import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
import { AppText, Badge, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { getWitnessRequests, witnessDose, type WitnessRequest } from '../../src/ward/api';
import { useWardT, wardError } from '../../src/ward/i18n';

/**
 * "Awaiting my witness": bedside checks made by another nurse that need a second person (GET clinical/medication-witness-requests).
 * Witnessing is done under my own session (POST clinical/medication-dose-witnesses); the server refuses a witness who is the checker.
 */
export default function WitnessInbox() {
  const t = useWardT();
  const { palette, haptic, speak } = useA11y();
  const [items, setItems] = useState<WitnessRequest[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const keys = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    try { setItems((await getWitnessRequests()).items ?? []); setError(null); } catch (e) { setError(wardError(t, e)); }
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const say = (text: string) => { setMsg(text); AccessibilityInfo.announceForAccessibility(text); speak(text); };
  async function witness(r: WitnessRequest) {
    setBusy(true);
    try {
      await witnessDose(r, (keys.current[r.checkId] ??= idempotencyKey()));
      delete keys.current[r.checkId];
      haptic('tap'); say(t.witnessDone); load();
    } catch (e) { say(wardError(t, e)); } finally { setBusy(false); }
  }
  const time = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '');

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.witnessInbox}</AppText>
        {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold">{msg}</AppText> : null}
        {error ? <><AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText><Button label={t.retry} onPress={load} /></> : null}
        {!items && !error ? <AppText>{t.loading}</AppText> : null}
        {items?.length === 0 ? <AppText>{t.witnessEmpty}</AppText> : null}
        {items?.map((r) => (
          <Card key={r.checkId}>
            <AppText weight="bold">{r.medicationDisplay ?? '—'}</AppText>
            <AppText variant="secondary">{[r.doseValue, r.unit?.code, r.route?.code].filter(Boolean).join(' ')}</AppText>
            {!r.orderDescribed ? <Badge tone="warning" label={t.notDescribed} /> : null}
            <AppText variant="secondary">{t.checkedAt} {time(r.checkedAt)} · {t.validUntil} {time(r.validUntil)}</AppText>
            {r.scanUnavailableReason ? <AppText variant="secondary">{t.scanWhy}: {t.scanWords[r.scanUnavailableReason as keyof typeof t.scanWords] ?? r.scanUnavailableReason}</AppText> : null}
            <Button label={t.witness} onPress={() => witness(r)} disabled={busy} accessibilityLabel={`${t.witness}: ${r.medicationDisplay ?? ''}`} />
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
