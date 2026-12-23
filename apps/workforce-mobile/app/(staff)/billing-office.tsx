/**
 * Billing and insurance officer: claim status and payer replies, read-only (insurance-core, m20:read).
 * Open a claim to see the payer's adjudications (outcome, approved amount, remittance), appeals, settlement and status history.
 * Recording replies, appeals and settlements stays on the web, where the service's confirmation by a second person applies.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Card, ListRow, RowAction, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { SectionTitle } from '../../src/g8/ui';
import { codeWords, pick, plain } from '../../src/drawn/wire/money/kit';
import { WORKING } from '../../src/drawn/wire/money/insurance';
import { money } from '../../src/g7/api';
import { P, useCan } from '../../src/medicuria/permissions';
import { claimHistory, getClaim, listClaims, listPayers, type ClaimDetail, type ClaimRow, type Transition } from '../../src/director/claims';
import { useDirectorText } from '../../src/director/text';

/** What the insurer answered, on a claim (PAID, PARTIAL, DENIED) and on an appeal (UPHELD: the refusal stays; OVERTURNED: it is lifted). */
const ANSWER: Record<string, string> = {
  PAID: 'Accepted|Acceptée', PARTIAL: 'Accepted in part|Acceptée en partie', DENIED: 'Refused|Refusée', UPHELD: 'Refusal kept|Refus maintenu', OVERTURNED: 'Refusal lifted|Refus levé', SUBMITTED: 'Waiting for the answer|En attente de réponse',
};

export default function BillingOffice() {
  const t = useDirectorText();
  const { palette } = useA11y();
  const canRead = useCan(P.claimsRead);
  const [claims, setClaims] = useState<ClaimRow[] | null>(null);
  const [payers, setPayers] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [open, setOpen] = useState<{ id: string; detail: ClaimDetail | null; history: Transition[]; error: string | null } | null>(null);
  const loc = t.lang === 'fr' ? 'fr-FR' : 'en-GB';
  const stage = (code?: string | null) => (code ? pick(WORKING[code]?.label ?? codeWords(code), t.lang) : '—');
  const answer = (code?: string | null) => (code ? pick(ANSWER[code] ?? codeWords(code), t.lang) : '');
  const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [c, p] = await Promise.all([listClaims(), listPayers().catch(() => [])]);
      setClaims(c); setPayers(Object.fromEntries(p.map((x) => [x.id, x.name])));
    } catch (e) { setErr(plain(e, t.lang)); }
  }, [t.lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead) void load(); }, [canRead, load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const toggle = (id: string) => {
    if (open?.id === id) { setOpen(null); return; }
    setOpen({ id, detail: null, history: [], error: null });
    Promise.all([getClaim(id), claimHistory(id)])
      .then(([detail, history]) => setOpen((o) => (o?.id === id ? { id, detail, history, error: null } : o)))
      .catch((e) => setOpen((o) => (o?.id === id ? { ...o, error: plain(e, t.lang) } : o)));
  };

  const detail = (c: ClaimRow) => {
    if (open?.id !== c.id) return null;
    if (open.error) return <StateView kind="error" message={open.error} onRetry={() => { setOpen(null); toggle(c.id); }} retryLabel={t.retry} />;
    const d = open.detail;
    if (!d) return <StateView kind="loading" />;
    return (
      <View style={{ gap: space(2) }}>
        <AppText weight="semibold">{t.payerReplies}</AppText>
        {d.adjudications.length === 0 ? <AppText variant="secondary">{t.none}</AppText> : d.adjudications.map((a) => (
          <ListRow key={a.id} title={`${answer(a.outcome)} · ${money(a.approved_minor, c.currency)}`} subtitle={`${t.remittance}: ${a.remittance_ref}`}
            values={[
              { label: t.status, value: a.status === 'CONFIRMED' ? `${t.confirmed} ${day(a.confirmed_at)}` : `${t.recorded} ${day(a.recorded_at)}`, tone: a.outcome === 'DENIED' ? 'danger' : a.outcome === 'PARTIAL' ? 'warning' : 'success' },
              { label: t.denied, value: String(a.denied_lines?.length ?? 0) },
            ]} />
        ))}
        <AppText weight="semibold">{t.appeals}</AppText>
        {d.appeals.length === 0 ? <AppText variant="secondary">{t.none}</AppText> : d.appeals.map((a) => (
          <ListRow key={a.id} title={`${t.ground}: ${a.ground_code}`} subtitle={a.status === 'DECIDED' ? `${t.decision}: ${answer(a.outcome)}${a.approved_minor != null ? ` · ${money(a.approved_minor, c.currency)}` : ''}` : answer(a.status)} />
        ))}
        <AppText weight="semibold">{t.settlement}</AppText>
        {d.settlement ? <ListRow title={money(d.settlement.amount_minor, d.settlement.currency)} subtitle={`${t.paymentRef}: ${d.settlement.payment_ref} · ${day(d.settlement.settled_at)}`} /> : <AppText variant="secondary">{t.none}</AppText>}
        <AppText weight="semibold">{t.history}</AppText>
        {open.history.map((h) => <AppText key={`${h.version}-${h.occurred_at}`} variant="secondary">{`${day(h.occurred_at)} · ${stage(h.from_status)} → ${stage(h.to_status)}`}</AppText>)}
      </View>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.claimsTitle }} />
      <ScrollView contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {!canRead ? <StateView kind="error" message={t.claimsNoRead} /> : null}
        {err ? <StateView kind="error" message={err} onRetry={() => void load()} retryLabel={t.retry} /> : null}
        {canRead ? (
          <Card>
            <SectionTitle>{claims ? `${t.claimsTitle}: ${claims.length}` : t.claimsTitle}</SectionTitle>
            {!claims && !err ? <StateView kind="loading" message={t.loading} /> : null}
            {claims && claims.length === 0 ? <StateView kind="empty" message={t.claimsNone} /> : null}
            {claims?.map((c) => {
              const payer = payers[c.payer_id] ?? '—';
              return (
                <ListRow key={c.id} title={payer} subtitle={`${t.status}: ${stage(c.status)}`} accessibilityLabel={`${payer}, ${stage(c.status)}, ${money(c.total_minor, c.currency)}`}
                  values={[
                    { label: t.total, value: money(c.total_minor, c.currency) },
                    { label: t.approved, value: c.approved_minor != null ? money(c.approved_minor, c.currency) : '—' },
                    { label: t.service, value: day(c.service_date) },
                    { label: t.submitted, value: day(c.submitted_at) },
                  ]}
                  actions={<RowAction label={open?.id === c.id ? t.hide : t.open} icon={open?.id === c.id ? 'chevronUp' : 'chevronDown'} onPress={() => toggle(c.id)} />}>
                  {detail(c)}
                </ListRow>
              );
            })}
          </Card>
        ) : null}
      </ScrollView>
    </View>
  );
}
