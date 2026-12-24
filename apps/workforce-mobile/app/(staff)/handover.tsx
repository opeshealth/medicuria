/**
 * Handovers addressed to me (GET clinical/nursing/my-handovers): read the SBAR, accept or reject with a reason.
 * A new handover is written per patient from the ward patient screen (SBAR to a named receiving nurse).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { AppText, Badge, Button, Card, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Choices } from '../../src/triage/ui';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { maybeRecorded } from '../../src/ward/answers';
import { acknowledgeHandover, getHandovers, NURSING_REASONS, rejectHandover, type Handover } from '../../src/ward/api';
import { useWardT, wardError } from '../../src/ward/i18n';
import { showDateTime } from '../../src/drawn/wire/util';

export default function HandoverScreen() {
  const t = useWardT();
  const { haptic, speak, language } = useA11y();
  const [notes, setNotes] = useState<Handover[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string[]>>({});
  const [busy, setBusy] = useState(false);
  const keys = useRef<Record<string, string>>({});
  const keyFor = (k: string) => (keys.current[k] ??= idempotencyKey());

  const load = useCallback(async () => {
    try { setNotes(await getHandovers()); setError(null); } catch (e) { setError(wardError(t, e)); }
  }, [t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const say = (text: string) => { setMsg(text); AccessibilityInfo.announceForAccessibility(text); speak(text); };
  async function act(k: string, fn: (key: string) => Promise<void>, done: string) {
    setBusy(true);
    try { await fn(keyFor(k)); delete keys.current[k]; haptic('tap'); say(done); load(); } catch (e) { if (!maybeRecorded(e)) delete keys.current[k]; say(wardError(t, e)); } finally { setBusy(false); }
  }

  return (
    <Screen scroll={false} avoidKeyboard>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{t.handover}</AppText>
        {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold">{msg}</AppText> : null}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!notes && !error ? <StateView kind="loading" message={t.loading} /> : null}
        {notes?.length === 0 ? <StateView kind="empty" message={t.handoverEmpty} /> : null}
        {notes?.map((n) => {
          const open = n.status !== 'ACKNOWLEDGED' && n.status !== 'REJECTED' && n.status !== 'WITHDRAWN';
          return (
            <Card key={n.id}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                <Badge tone={open ? 'warning' : 'success'} label={t.states[n.status] ?? n.status} />
                <AppText variant="secondary">{showDateTime(n.submittedAt, language)}</AppText>
              </View>
              <AppText><AppText weight="bold">{t.situation}: </AppText>{n.situation}</AppText>
              <AppText><AppText weight="bold">{t.background}: </AppText>{n.background}</AppText>
              <AppText><AppText weight="bold">{t.assessment}: </AppText>{n.assessment}</AppText>
              <AppText><AppText weight="bold">{t.recommendation}: </AppText>{n.recommendation}</AppText>
              {open ? <>
                <Button label={t.acknowledge} onPress={() => act(`ack-${n.id}`, (k) => acknowledgeHandover(n.id, k), t.acknowledged)} disabled={busy} />
                <Choices<string> label={t.reason} value={reasons[n.id] ?? []} onChange={(v) => setReasons({ ...reasons, [n.id]: v })}
                  options={NURSING_REASONS.handover.map((r) => ({ value: r.code, label: language === 'fr' ? r.fr : r.en }))} />
                <Button label={t.reject} variant="secondary" disabled={busy || !reasons[n.id]?.[0]}
                  onPress={() => act(`rej-${n.id}`, (k) => rejectHandover(n.id, reasons[n.id][0], k), t.rejected)} />
              </> : null}
            </Card>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
