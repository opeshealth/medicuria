/**
 * My leave (every staff member): balances, a request form and the last 50 requests, from hr-payroll-core GET me/leave and
 * POST me/leave-requests (staff:self_profile; the service resolves the caller's own staff record). Withdrawing a
 * waiting request is on the drawn page w-my-leave.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Badge, Button, Icon, ListRow, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Chip, Field, SectionTitle, useAnnounce } from '../../src/doctor/ui';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { myLeave, requestMyLeave, type MyLeave } from '../../src/self/api';
import { selfError, useSelfText } from '../../src/self/text';
import { leaveName } from '../../src/drawn/wire/shared/work';
import { dayHint, isoDate, showDate, typedDate } from '../../src/drawn/wire/util';

/** A day typed as 24/12/2026, as on every other form (2026-12-24 is still understood); empty when it is not a date. */
const dayOf = (v: string) => isoDate(v) ?? isoDate(v.trim().split('-').reverse().join('/')) ?? '';
/** The label of a day with the hospital's own order in it. */
const dayLabel = (label: string, lang: 'en' | 'fr') => label.replace(/(DD|JJ)\/MM\/(YYYY|AAAA)/, dayHint(lang));
type Load = { kind: 'loading' } | { kind: 'ok'; data: MyLeave } | { kind: 'fail'; message: string };

export default function MyLeaveScreen() {
  const t = useSelfText();
  const { palette, language } = useA11y();
  const announce = useAnnounce();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const key = useRef(idempotencyKey());

  const refresh = useCallback(async () => {
    try { setLoad({ kind: 'ok', data: await myLeave() }); } catch (e) { setLoad({ kind: 'fail', message: selfError(e, t, t.loadError) }); }
  }, [t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void refresh(); }, [refresh]);

  const edit = (set: (v: string) => void) => (v: string) => { set(v); key.current = idempotencyKey(); };
  const ready = !!type && !!dayOf(from) && !!dayOf(to) && dayOf(to) >= dayOf(from);

  async function send() {
    if (!ready) { setNote({ ok: false, text: t.needs }); announce(t.needs); return; }
    setBusy(true); setNote(null);
    try {
      await requestMyLeave({ leaveTypeId: type, fromDate: dayOf(from), toDate: dayOf(to) }, key.current);
      key.current = idempotencyKey();
      setType(''); setFrom(''); setTo('');
      setNote({ ok: true, text: t.sent }); announce(t.sent);
      void refresh();
    } catch (e) {
      const m = selfError(e, t, t.failed); setNote({ ok: false, text: m }); announce(m);
    } finally { setBusy(false); }
  }

  return (
    <Screen accessibilityLabel={t.leaveTitle} avoidKeyboard>
      <Stack.Screen options={{ title: t.leaveTitle }} />
      {load.kind === 'loading' ? <StateView kind="loading" message={t.loading} /> : null}
      {load.kind === 'fail' ? <StateView kind="error" message={load.message} onRetry={() => { setLoad({ kind: 'loading' }); void refresh(); }} /> : null}
      {load.kind === 'ok' && !load.data.linked ? <StateView kind="empty" message={t.unlinked} /> : null}
      {load.kind === 'ok' && load.data.linked ? (
        <View style={{ gap: space(3) }}>
          {(load.data.balances ?? []).length ? <SectionTitle>{t.balances}</SectionTitle> : null}
          {(load.data.balances ?? []).map((b) => (
            <ListRow key={b.leaveType} title={leaveName(b.leaveType, language)} values={[{ label: t.days, value: b.paid ? b.balance ?? t.hireDateToConfirm : t.unpaid }]} />
          ))}

          <SectionTitle>{t.requestTitle}</SectionTitle>
          <AppText variant="secondary" weight="semibold">{t.type}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }} accessibilityRole="radiogroup" accessibilityLabel={t.type}>
            {(load.data.leaveTypes ?? []).map((lt) => (
              <Chip key={lt.id} label={leaveName(lt.code, language)} selected={type === lt.id} onPress={() => edit(setType)(type === lt.id ? '' : lt.id)} />
            ))}
          </View>
          <Field label={dayLabel(t.from, language)} value={from} onChangeText={edit(setFrom)} placeholder={typedDate('2026-12-24')} autoCapitalize="none" maxLength={10} />
          <Field label={dayLabel(t.to, language)} value={to} onChangeText={edit(setTo)} placeholder={typedDate('2026-12-31')} autoCapitalize="none" maxLength={10} />
          {note ? <AppText accessibilityRole={note.ok ? undefined : 'alert'} weight="semibold" color={note.ok ? palette.success : palette.danger}>{note.text}</AppText> : null}
          <Button label={t.send} onPress={() => void send()} loading={busy} disabled={busy} icon={<Icon name="send" size={18} color={palette.white} />} />

          <SectionTitle>{t.history}</SectionTitle>
          {(load.data.requests ?? []).length === 0 ? <StateView kind="empty" message={t.none} /> : null}
          {(load.data.requests ?? []).map((r) => (
            <ListRow key={r.id} title={leaveName(r.leaveType, language)} subtitle={`${showDate(r.fromDate, language)} – ${showDate(r.toDate, language)}`}
              leading={<Badge tone={r.status === 'APPROVED' ? 'success' : r.status === 'REJECTED' ? 'danger' : 'primary'} label={t.status[r.status] ?? r.status} />}
              values={[{ label: t.days, value: String(r.days) }, ...(r.decisionNote ? [{ label: t.note, value: r.decisionNote }] : [])]} />
          ))}
          {(load.data.requests ?? []).some((r) => r.status === 'SUBMITTED') ? <AppText variant="secondary">{t.noCancel}</AppText> : null}
        </View>
      ) : null}
    </Screen>
  );
}
