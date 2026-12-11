import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
import { AppText, Badge, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Choices, Field } from '../../src/g5/ui';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { getMyTasks, NURSING_REASONS, performTask, taskNotDone, type NursingTask } from '../../src/ward/api';
import { useWardT, wardError } from '../../src/ward/i18n';

/** Nursing tasks assigned to me (GET clinical/nursing/my-tasks): record done or not done with a reason. */
export default function MyTasks() {
  const t = useWardT();
  const { palette, haptic, speak, language } = useA11y();
  const [tasks, setTasks] = useState<NursingTask[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string[]>>({});
  const keys = useRef<Record<string, string>>({});
  const keyFor = (k: string) => (keys.current[k] ??= idempotencyKey());

  const load = useCallback(async () => {
    try { setTasks(await getMyTasks()); setError(null); } catch (e) { setError(wardError(t, e)); }
  }, [t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const say = (text: string) => { setMsg(text); AccessibilityInfo.announceForAccessibility(text); speak(text); };
  async function act(k: string, fn: (key: string) => Promise<void>, done: string) {
    setBusy(true);
    try { await fn(keyFor(k)); delete keys.current[k]; haptic('tap'); say(done); load(); } catch (e) { say(wardError(t, e)); } finally { setBusy(false); }
  }

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{t.myTasks}</AppText>
        {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold">{msg}</AppText> : null}
        {error ? <><AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText><Button label={t.retry} onPress={load} /></> : null}
        {!tasks && !error ? <AppText>{t.loading}</AppText> : null}
        {tasks?.length === 0 ? <AppText>{t.tasksEmpty}</AppText> : null}
        {tasks?.map((k) => (
          <Card key={k.taskId}>
            <AppText weight="bold">{k.categoryDisplay ? `${k.categoryDisplay}: ` : ''}{k.description}</AppText>
            {k.instructions ? <AppText variant="secondary">{k.instructions}</AppText> : null}
            <Badge tone={k.overdue ? 'danger' : k.critical ? 'warning' : 'neutral'} label={`${t.due} ${new Date(k.dueAt).toLocaleString()} · ${k.priority}${k.overdue ? ` · ${t.overdue}` : ''}`} />
            <Field label={t.note} value={notes[k.taskId] ?? ''} onChange={(v) => setNotes({ ...notes, [k.taskId]: v })} />
            <Button label={t.perform} disabled={busy} onPress={() => act(`do-${k.taskId}`, (key) => performTask(k, notes[k.taskId], key), t.taskDone)} />
            <Choices<string> label={t.reason} value={reasons[k.taskId] ?? []} onChange={(v) => setReasons({ ...reasons, [k.taskId]: v })}
              options={NURSING_REASONS.task.map((r) => ({ value: r.code, label: language === 'fr' ? r.fr : r.en }))} />
            <Button label={t.notDone} variant="secondary" disabled={busy || !reasons[k.taskId]?.[0]}
              onPress={() => act(`nd-${k.taskId}`, (key) => taskNotDone(k, reasons[k.taskId][0], notes[k.taskId], key), t.taskNotDone)} />
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
