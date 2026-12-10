import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { AppText, Badge, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Choices, Field } from '../../src/g5/ui';
import { newIdempotencyKey } from '../../src/g5/api';
import { acknowledgeHandover, addHandover, getHandovers, type Handover } from '../../src/ward/api';
import { useWardT } from '../../src/ward/i18n';

type Priority = Handover['priority'];

/** Shift handover for nurses: read and acknowledge notes (patient-linked or general), leave a note. */
export default function HandoverScreen() {
  const t = useWardT();
  const { palette, haptic, speak } = useA11y();
  const [unread, setUnread] = useState(true);
  const [notes, setNotes] = useState<Handover[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<Priority[]>(['normal']);
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());

  const load = useCallback(async () => {
    try { setNotes(await getHandovers(unread)); setError(null); } catch { setError(t.loadError); }
  }, [unread, t.loadError]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const say = (text: string) => { AccessibilityInfo.announceForAccessibility(text); speak(text); };

  async function ack(n: Handover) {
    try { await acknowledgeHandover(n.id); haptic('tap'); say(t.acknowledged); load(); } catch (e) { say(e instanceof Error ? e.message : t.loadError); }
  }

  async function send() {
    if (!body.trim()) return;
    setBusy(true);
    try {
      await addHandover({ body: body.trim(), priority: priority[0] ?? 'normal' }, key.current);
      key.current = newIdempotencyKey();
      setBody('');
      haptic('tap');
      load();
    } catch (e) { say(e instanceof Error ? e.message : t.loadError); } finally { setBusy(false); }
  }

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{t.handover}</AppText>
        <View style={{ flexDirection: 'row', gap: space(2) }}>
          <Button label={t.unreadOnly} variant={unread ? 'primary' : 'secondary'} accessibilityState={{ selected: unread }} onPress={() => setUnread(true)} />
          <Button label={t.all} variant={unread ? 'secondary' : 'primary'} accessibilityState={{ selected: !unread }} onPress={() => setUnread(false)} />
        </View>
        {error ? <><AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText><Button label={t.retry} onPress={load} /></> : null}
        {!notes && !error ? <AppText>{t.loading}</AppText> : null}
        {notes?.length === 0 ? <AppText>{t.handoverEmpty}</AppText> : null}
        {notes?.map((n) => (
          <Card key={n.id}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              <Badge tone={n.priority === 'urgent' ? 'danger' : n.priority === 'high' ? 'warning' : 'neutral'} label={t.priorities[n.priority]} />
              {n.acknowledged_by_me ? <Badge tone="success" label={t.acknowledged} /> : null}
            </View>
            {n.patient ? <AppText weight="bold">{n.patient.full_name}</AppText> : null}
            <AppText>{n.body}</AppText>
            <AppText variant="secondary">{n.author} · {n.created_at ? new Date(n.created_at).toLocaleString() : ''}</AppText>
            {!n.acknowledged_by_me ? <Button label={t.acknowledge} onPress={() => ack(n)} /> : null}
          </Card>
        ))}
        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.newNote}</AppText>
          <Field label={t.newNote} value={body} onChange={setBody} multiline />
          <Choices<Priority> label={t.priority} value={priority} onChange={setPriority}
            options={(['normal', 'high', 'urgent'] as Priority[]).map((p) => ({ value: p, label: t.priorities[p] }))} />
          <Button label={t.send} onPress={send} loading={busy} disabled={busy || !body.trim()} />
        </Card>
      </ScrollView>
    </Screen>
  );
}
