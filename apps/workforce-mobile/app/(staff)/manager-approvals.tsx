/**
 * Ward manager approvals (M24): submitted leave requests and submitted rosters. Approve, or refuse with a reason. Each decision carries the
 * row's version and one Idempotency-Key per attempt; the service refuses deciding your own request or reviewing a roster you prepared.
 * hr-payroll-core has no shift-swap route, so none is offered here.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Card, ListRow, RowAction, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Field, SectionTitle, useAnnounce } from '../../src/g8/ui';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';
import { serviceCode } from '../../src/referrals/text';
import { decideLeave, reviewRoster, submittedLeave, submittedRosters, type LeaveRow, type Page, type RosterRow } from '../../src/manager/api';
import { managerError, useManagerText } from '../../src/manager/text';
import { bi, own } from '../../src/drawn/wire/office/base';
import { LEAVE } from '../../src/drawn/wire/office/decisions';

type Kind = 'leave' | 'roster';
const day = (iso: string, lang: string) => new Date(`${iso.slice(0, 10)}T12:00:00`).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function ManagerApprovals() {
  const t = useManagerText();
  const { palette } = useA11y();
  const announce = useAnnounce();
  const canLeave = useCan(P.leaveRead);
  const canDecide = useCan(P.leaveDecide);
  const canRoster = useCan(P.rosterRead);
  const canReview = useCan(P.rosterReview);
  const [leave, setLeave] = useState<Page<LeaveRow> | null>(null);
  const [rosters, setRosters] = useState<Page<RosterRow> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [rowErr, setRowErr] = useState<{ id: string; message: string } | null>(null);
  const [refuseFor, setRefuseFor] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const attempt = useRef<{ sig: string; key: string } | null>(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [l, r] = await Promise.all([canLeave ? submittedLeave() : Promise.resolve(null), canRoster ? submittedRosters() : Promise.resolve(null)]);
      setLeave(l); setRosters(r);
    } catch (e) { setErr(managerError(e, t.lang)); }
  }, [canLeave, canRoster, t.lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canLeave || canRoster) void load(); }, [canLeave, canRoster, load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const decide = (kind: Kind, id: string, version: number, approve: boolean, summary: string) => {
    const n = approve ? '' : note.trim();
    if (!approve && !n) { setRowErr({ id, message: t.noteNeeded }); return; }
    const sig = JSON.stringify([kind, id, version, approve, n]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: idempotencyKey() };
    const key = attempt.current.key;
    const label = approve ? (kind === 'roster' ? t.publish : t.approve) : t.refuse;
    Alert.alert(label, summary, [
      { text: t.back, style: 'cancel' },
      {
        text: t.confirm, style: approve ? 'default' : 'destructive', onPress: () => {
          setBusy(id); setRowErr(null);
          const d = { expectedVersion: version, approve, note: n || undefined };
          (kind === 'leave' ? decideLeave(id, d, key) : reviewRoster(id, d, key))
            .then(() => { attempt.current = null; setRefuseFor(null); setNote(''); announce(t.done); return load(); })
            .catch((e) => {
              const m = managerError(e, t.lang); setRowErr({ id, message: m }); announce(m);
              const c = serviceCode(e);
              if (c === 'stale_version' || c === 'invalid_transition') { attempt.current = null; void load(); }
            })
            .finally(() => setBusy(null));
        },
      },
    ]);
  };

  const actions = (kind: Kind, id: string, version: number, allowed: boolean, summary: string) => allowed ? (
    <>
      <RowAction label={kind === 'roster' ? t.publish : t.approve} icon="tick" disabled={!!busy} onPress={() => decide(kind, id, version, true, summary)} />
      <RowAction label={t.refuse} icon="noEntry" tone="danger" disabled={!!busy}
        onPress={() => (refuseFor === id ? decide(kind, id, version, false, summary) : (setRefuseFor(id), setNote(''), setRowErr(null)))} />
    </>
  ) : undefined;

  const extra = (id: string) => (
    <>
      {refuseFor === id ? (
        <View style={{ gap: space(2) }}>
          <Field label={t.note} value={note} maxLength={300} multiline onChangeText={setNote} />
          <RowAction label={t.cancel} icon="close" onPress={() => { setRefuseFor(null); setNote(''); }} />
        </View>
      ) : null}
      {rowErr?.id === id ? <AppText accessibilityRole="alert" weight="semibold" color={palette.danger}>{rowErr.message}</AppText> : null}
    </>
  );

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.title }} />
      <ScrollView contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {!canLeave && !canRoster ? <StateView kind="error" message={t.noRead} /> : null}
        {err ? <StateView kind="error" message={err} onRetry={() => void load()} retryLabel={t.retry} /> : null}
        {canLeave ? (
          <Card>
            <SectionTitle>{leave ? `${t.leave}: ${leave.total}` : t.leave}</SectionTitle>
            {!leave && !err ? <StateView kind="loading" message={t.loading} /> : null}
            {leave && leave.items.length === 0 ? <StateView kind="empty" message={t.noLeave} /> : null}
            {leave?.items.map((x) => {
              const summary = `${x.familyName} · ${day(x.fromDate, t.lang)} – ${day(x.toDate, t.lang)}`;
              return (
                <ListRow key={x.id} title={x.familyName} accessibilityLabel={`${x.familyName}, ${bi(own(LEAVE, x.leaveType), t.lang)}, ${summary}`}
                  values={[
                    { label: t.staff, value: x.staffNumber },
                    { label: t.type, value: `${bi(own(LEAVE, x.leaveType), t.lang)} (${x.paid ? t.paid : t.unpaid})` },
                    { label: t.dates, value: `${day(x.fromDate, t.lang)} – ${day(x.toDate, t.lang)}` },
                    { label: t.days, value: String(x.days) },
                  ]}
                  actions={actions('leave', x.id, x.version, canDecide, summary)}>
                  {extra(x.id)}
                </ListRow>
              );
            })}
            {leave && leave.total > leave.items.length ? <AppText variant="secondary" color={palette.slate}>{t.more}</AppText> : null}
          </Card>
        ) : null}
        {canRoster ? (
          <Card>
            <SectionTitle>{rosters ? `${t.rosters}: ${rosters.total}` : t.rosters}</SectionTitle>
            {!rosters && !err ? <StateView kind="loading" message={t.loading} /> : null}
            {rosters && rosters.items.length === 0 ? <StateView kind="empty" message={t.noRosters} /> : null}
            {rosters?.items.map((x) => {
              const summary = `${x.departmentCode} · ${day(x.periodStart, t.lang)} – ${day(x.periodEnd, t.lang)}`;
              return (
                <ListRow key={x.id} title={x.departmentCode} accessibilityLabel={summary}
                  values={[
                    { label: t.period, value: `${day(x.periodStart, t.lang)} – ${day(x.periodEnd, t.lang)}` },
                    { label: t.revision, value: String(x.revision) },
                  ]}
                  actions={actions('roster', x.id, x.version, canReview, summary)}>
                  {extra(x.id)}
                </ListRow>
              );
            })}
            {rosters && rosters.total > rosters.items.length ? <AppText variant="secondary" color={palette.slate}>{t.more}</AppText> : null}
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}
