/** M08 on the phone: the patient's active medicine orders with hold, stop and cancel (reason required). Hidden without medication:lifecycle. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Card, ListRow, RowAction, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { P, useCan } from '../medicuria/permissions';
import { errorText } from '../consult/text';
import { Pick } from '../allergy/AllergyPanel';
import { allowed, patientOrders, REASONS, transition, type Action, type MedOrder } from './api';
import { useMedOrdersText } from './text';
import { showDateTime } from '../drawn/wire/util';

export function MedOrdersPanel({ patientId }: { patientId: string }) {
  const t = useMedOrdersText();
  const { palette, language } = useA11y();
  const canRead = useCan(P.medicationRead);
  const canChange = useCan(P.medicationLifecycle);
  const [orders, setOrders] = useState<MedOrder[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<{ o: MedOrder; a: Action } | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const working = useRef(false);

  const load = useCallback(() => { setErr(null); patientOrders(patientId).then(setOrders, (e) => setErr(errorText(e, language))); }, [patientId, language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead && canChange) load(); }, [load, canRead, canChange]);
  if (!canRead || !canChange) return null;

  const choose = (o: MedOrder, a: Action) => { setPending({ o, a }); setReason(''); setMsg(null); };
  const apply = async () => {
    if (!pending || working.current) return;
    if (!reason) { setMsg({ ok: false, text: t.reasonNeeded }); return; }
    working.current = true; setBusy(true);
    try { await transition(pending.o, pending.a, reason); setMsg({ ok: true, text: t.saved }); setPending(null); }
    catch (e) { setMsg({ ok: false, text: errorText(e, language) }); }
    finally { working.current = false; setBusy(false); load(); }
  };

  return (
    <Card style={{ gap: space(3) }}>
      <AppText variant="headline" accessibilityRole="header">{t.title}</AppText>
      {err ? <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} /> : !orders ? <StateView kind="loading" message={t.loading} />
        : orders.length === 0 ? <StateView kind="empty" message={t.none} /> : orders.map((o) => (
          <View key={o.orderId} style={{ gap: space(2) }}>
            <ListRow title={o.medication ?? '—'} subtitle={showDateTime(o.updatedAt, language)}
              values={[{ label: t.status, value: t.v[o.status] ?? o.status, tone: o.status === 'HELD' ? 'warning' : 'normal' }]}
              actions={<>{allowed(o).map((a) => <RowAction key={a} label={t.v[a]} icon={a === 'HOLD' ? 'clock' : a === 'DISCONTINUE' ? 'noEntry' : 'close'} tone={a === 'HOLD' ? 'secondary' : 'danger'}
                disabled={busy} onPress={() => choose(o, a)} accessibilityLabel={`${t.v[a]}, ${o.medication ?? ''}`} />)}</>}>
              {o.reviewRequired ? <Badge tone="warning" label={t.review} /> : null}
              {o.openStop ? <Badge tone="danger" label={t.stop} /> : null}
            </ListRow>
            {pending?.o.orderId === o.orderId ? (
              <View style={{ gap: space(2) }}>
                <AppText weight="bold">{t.confirm(t.v[pending.a], o.medication ?? '')}</AppText>
                <Pick label={t.reason} options={REASONS} value={reason} onChange={setReason} names={t.v} />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  <RowAction label={t.v[pending.a]} icon="tick" tone="danger" disabled={busy || !reason} onPress={apply} />
                  <RowAction label={t.close} icon="close" disabled={busy} onPress={() => setPending(null)} />
                </View>
              </View>
            ) : null}
          </View>
        ))}
      {orders?.some((o) => o.status === 'HELD') ? <AppText variant="secondary">{t.noResume}</AppText> : null}
      {msg ? <AppText accessibilityRole="alert" weight="semibold" color={msg.ok ? palette.success : palette.danger}>{msg.text}</AppText> : null}
    </Card>
  );
}
