/** The nursing tasks given to the person signed in. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView } from 'react-native';
import { AppText, Badge, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Choices, Field } from '../../src/triage/ui';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { getMyTasks, NURSING_REASONS, performTask, taskNotDone, type NursingTask } from '../../src/ward/api';
import { maybeRecorded } from '../../src/ward/answers';
import { useWardT, wardError } from '../../src/ward/i18n';
import { showDateTime } from '../../src/drawn/wire/util';
import { PRIORITY } from '../../src/drawn/wire/shared/care';
import { tr } from '../../src/drawn/spec';


/** Nursing tasks assigned to me (GET clinical/nursing/my-tasks): record done or not done with a reason. */
export default function MyTasks() {
  const t = useWardT();
  const { haptic, speak, language } = useA11y();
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
    try { await fn(keyFor(k)); delete keys.current[k]; haptic('tap'); say(done); load(); } catch (e) { if (!maybeRecorded(e)) delete keys.current[k]; say(wardError(t, e)); } finally { setBusy(false); }
  }

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{t.myTasks}</AppText>
        {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold">{msg}</AppText> : null}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!tasks && !error ? <StateView kind="loading" message={t.loading} /> : null}
        {tasks?.length === 0 ? <StateView kind="empty" message={t.tasksEmpty} /> : null}
        {tasks?.map((k) => (
          <ListRow key={k.taskId} title={`${k.categoryDisplay ? `${k.categoryDisplay}: ` : ''}${k.description}`} subtitle={k.instructions || null}
            actions={<>
              <RowAction label={t.notDone} icon="close" disabled={busy || !reasons[k.taskId]?.[0]}
                onPress={() => act(`nd-${k.taskId}`, (key) => taskNotDone(k, reasons[k.taskId][0], notes[k.taskId], key), t.taskNotDone)} />
              <RowAction label={t.perform} icon="tick" tone="primary" disabled={busy} onPress={() => act(`do-${k.taskId}`, (key) => performTask(k, notes[k.taskId], key), t.taskDone)} />
            </>}>
            <Badge tone={k.overdue ? 'danger' : k.critical ? 'warning' : 'neutral'} label={`${t.due} ${showDateTime(k.dueAt, language)}${PRIORITY[k.priority] ? ` · ${tr(PRIORITY[k.priority], language)}` : ''}${k.overdue ? ` · ${t.overdue}` : ''}`} />
            <Field label={t.note} value={notes[k.taskId] ?? ''} onChange={(v) => setNotes({ ...notes, [k.taskId]: v })} />
            <Choices<string> label={t.reason} value={reasons[k.taskId] ?? []} onChange={(v) => setReasons({ ...reasons, [k.taskId]: v })}
              options={NURSING_REASONS.task.map((r) => ({ value: r.code, label: language === 'fr' ? r.fr : r.en }))} />
          </ListRow>
        ))}
      </ScrollView>
    </Screen>
  );
}
