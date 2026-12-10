/** Compliance console (admin): the audit trail feed with the hash-chain status on top,
 *  plus patients' personal-data requests (DSAR) to approve or reject. */
import React, { useCallback, useState } from 'react';
import { Modal, Pressable, TextInput, useWindowDimensions, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { KMessage, KScreen, useKit, usePoll } from '../../src/g7/kit';
import { getAuditChainStatus, getAuditFeed, getDataRequests, reviewDsar, type AuditEventRow, type DsarRow } from '../../src/g8/adminApi';
import { mono } from '../../src/g2/design';

const S = {
  en: {
    eyebrow: 'Compliance', title: 'Audit & compliance', chainOk: 'Audit chain intact', chainBroken: 'Audit chain broken',
    events: 'events verified', feed: 'Recent activity', empty: 'No audit events yet.', error: 'Could not load the audit trail.',
    loading: 'Loading…', more: 'Load more', actor: 'Actor', when: 'When', action: 'Action',
    dsarTitle: 'Personal-data requests', dsarEmpty: 'No requests pending.',
    dsarApprove: 'Approve', dsarReject: 'Reject', dsarNote: 'Write the resolution — what was done for the patient…',
    dsarDone: 'Decision recorded.', dsarCorrection: 'Correction', dsarDeletion: 'Deletion', dsarErase: 'Erasure',
    dsarPatientLabel: 'patient', close: 'Close', decide: 'Decide',
  },
  fr: {
    eyebrow: 'Conformité', title: 'Audit et conformité', chainOk: 'Chaîne d’audit intacte', chainBroken: 'Chaîne d’audit rompue',
    events: 'événements vérifiés', feed: 'Activité récente', empty: 'Aucun événement d’audit.', error: 'Impossible de charger le journal d’audit.',
    loading: 'Chargement…', more: 'Charger plus', actor: 'Acteur', when: 'Quand', action: 'Action',
    dsarTitle: 'Demandes sur les données', dsarEmpty: 'Aucune demande en attente.',
    dsarApprove: 'Approuver', dsarReject: 'Refuser', dsarNote: 'Écrivez la décision — ce qui a été fait pour le patient…',
    dsarDone: 'Décision enregistrée.', dsarCorrection: 'Rectification', dsarDeletion: 'Suppression', dsarErase: 'Effacement',
    dsarPatientLabel: 'patient', close: 'Fermer', decide: 'Décider',
  },
};

const hhmm = (iso: string) => new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function AdminAudit() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(true);
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [events, setEvents] = useState<AuditEventRow[] | null>(null);
  const [page, setPage] = useState(1);
  const [lastPage, setLastPage] = useState(1);
  const [chain, setChain] = useState<{ ok: boolean; checked: number; broken_id: number | null } | null>(null);
  const [error, setError] = useState(false);
  const [dsars, setDsars] = useState<DsarRow[] | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [decide, setDecide] = useState<{ row: DsarRow; want: 'approved' | 'rejected' } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [feed, verify, requests] = await Promise.all([getAuditFeed(1), getAuditChainStatus(), getDataRequests('pending')]);
      setEvents(feed.data);
      setPage(1);
      setLastPage(feed.last_page);
      setChain(verify);
      setDsars((requests ?? []).filter((r) => r.status === 'pending').slice(0, 10));
      setError(false);
    } catch { setError(true); }
  }, []);
  usePoll(load, 60_000);

  async function sendDecision() {
    if (!decide || !note.trim()) return;
    setBusy(true);
    try {
      await reviewDsar(decide.row.id, decide.want, note.trim());
      setDecide(null);
      setNote('');
      setFlash(s.dsarDone);
      await load();
    } finally { setBusy(false); }
  }

  const more = useCallback(async () => {
    if (page >= lastPage) return;
    try {
      const next = await getAuditFeed(page + 1);
      setEvents((cur) => [...(cur ?? []), ...next.data]);
      setPage(next.current_page);
      setLastPage(next.last_page);
    } catch { setError(true); }
  }, [page, lastPage]);

  return (
    <KScreen dark label={s.title}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 14 }}>
        <View style={{ flexGrow: 1, flexShrink: 1, minWidth: 200 }}>
          <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: 13 }}>{s.eyebrow}</AppText>
          <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: 26 }}>{s.title}</AppText>
        </View>
      </View>

      {error ? <KMessage k={k} text={s.error} error /> : null}

      {chain ? (
        <View accessible accessibilityLabel={`${chain.ok ? s.chainOk : s.chainBroken}, ${chain.checked} ${s.events}`}
          style={{ borderRadius: 16, padding: space(3.5), gap: 4, backgroundColor: k.hc ? '#FFFFFF' : k.p.clinicalNavy, borderWidth: k.hc ? 2 : 1.5, borderColor: k.hc ? '#000000' : chain.ok ? '#2E7D32' : k.p.danger }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: k.hc ? '#000000' : chain.ok ? '#A6F4C5' : k.p.danger }} />
            <AppText weight="bold" color={k.text}>{chain.ok ? s.chainOk : `${s.chainBroken} #${chain.broken_id}`}</AppText>
          </View>
          <AppText variant="secondary" color={k.soft}>{chain.checked} {s.events}</AppText>
        </View>
      ) : null}

      {flash ? <KMessage k={k} text={flash} /> : null}

      {/* Personal-data requests (GDPR / Cameroon law 2010/012): approve or reject */}
      <AppText variant="headline" accessibilityRole="header" color={k.text}>{s.dsarTitle}</AppText>
      <View style={{ backgroundColor: k.hc ? '#FFFFFF' : k.p.clinicalNavy, borderRadius: 20, overflow: 'hidden', borderWidth: k.hc ? 2 : 0, borderColor: '#000000' }}>
        {dsars?.length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.dsarEmpty}</AppText> : null}
        {(dsars ?? []).map((r, i) => (
          <View key={r.id} style={{ paddingVertical: 12, paddingHorizontal: 18, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: k.hc ? '#000000' : k.p.imperial, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
              <View style={{ width: 30, height: 30, borderRadius: 9, backgroundColor: k.hc ? '#000000' : k.p.imperial, alignItems: 'center', justifyContent: 'center' }}>
                <AppText variant="caption" weight="bold" color={k.hc ? '#000000' : k.p.glacier}>{r.type === 'deletion' ? '×' : '✎'}</AppText>
              </View>
              <View style={{ flex: 1, flexShrink: 1 }}>
                <AppText weight="semibold" color={k.text} numberOfLines={1} style={{ fontSize: 15 }}>{r.patient?.full_name ?? '#' + r.patient_id}</AppText>
                <AppText variant="caption" color={k.soft}>{r.type === 'deletion' ? s.dsarDeletion : s.dsarCorrection} · {r.patient?.medical_id ?? ''}</AppText>
              </View>
              <View style={{ flexDirection: 'row', gap: space(1.5) }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`${s.dsarApprove} #${r.id}`} onPress={() => { setDecide({ row: r, want: 'approved' }); setNote(''); }}
                  style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, borderColor: k.hc ? '#000000' : '#2E7D32', backgroundColor: k.hc ? '#FFFFFF' : 'transparent' }}>
                  <AppText variant="caption" weight="bold" color={k.text}>{s.dsarApprove}</AppText>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`${s.dsarReject} #${r.id}`} onPress={() => { setDecide({ row: r, want: 'rejected' }); setNote(''); }}
                  style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, borderColor: k.hc ? '#000000' : k.p.danger, backgroundColor: k.hc ? '#FFFFFF' : 'transparent' }}>
                  <AppText variant="caption" weight="bold" color={k.text}>{s.dsarReject}</AppText>
                </Pressable>
              </View>
            </View>
            {r.submitted_at ? <AppText variant="caption" color={k.muted} style={{ fontFamily: mono }}>{hhmm(r.submitted_at)}</AppText> : null}
          </View>
        ))}
      </View>

      {/* Decision modal: a written resolution is required either way */}
      <Modal visible={!!decide} animationType="slide" onRequestClose={() => setDecide(null)}>
        <View style={{ flex: 1, backgroundColor: k.hc ? '#FFFFFF' : k.p.nightNavy, paddingTop: space(6), paddingHorizontal: space(4), gap: space(3) }}>
          <AppText variant="title" accessibilityRole="header" color={k.text}>{decide?.want === 'approved' ? s.dsarApprove : s.dsarReject}</AppText>
          <AppText variant="secondary" color={k.soft} numberOfLines={1}>
            {decide?.row.patient?.full_name} · {decide?.row.type === 'deletion' ? s.dsarDeletion : s.dsarCorrection}
          </AppText>
          <TextInput value={note} onChangeText={setNote} multiline accessibilityLabel={s.dsarNote}
            placeholder={s.dsarNote} placeholderTextColor={k.muted}
            style={{ minHeight: 110, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: k.hc ? '#000000' : k.p.slate, color: k.text, textAlignVertical: 'top', backgroundColor: k.hc ? '#FFFFFF' : k.p.nightNavy }} />
          <View style={{ flex: 1 }} />
          <Pressable accessibilityRole="button" accessibilityLabel={(decide?.want === 'approved' ? s.dsarApprove : s.dsarReject) + ' confirmation'} onPress={sendDecision} disabled={busy || !note.trim()}
            style={({ pressed }) => [{ minHeight: minTarget, borderRadius: 14, borderWidth: k.hc ? 2 : 1.5, borderColor: k.hc ? '#000000' : k.p.iceCyan, backgroundColor: k.hc && pressed ? '#000000' : 'transparent', justifyContent: 'center', alignItems: 'center', opacity: busy || !note.trim() ? 0.5 : 1 }]}>
            <AppText weight="bold" color={k.text}>{decide?.want === 'approved' ? s.dsarApprove : s.dsarReject}</AppText>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={s.close} onPress={() => setDecide(null)} disabled={busy}
            style={{ minHeight: minTarget, justifyContent: 'center', alignItems: 'center', borderRadius: 14 }}>
            <AppText weight="semibold" color={k.muted}>{s.close}</AppText>
          </Pressable>
        </View>
      </Modal>

      <AppText variant="headline" accessibilityRole="header" color={k.text}>{s.feed}</AppText>
      <View style={{ backgroundColor: k.hc ? '#FFFFFF' : k.p.clinicalNavy, borderRadius: 20, overflow: 'hidden', borderWidth: k.hc ? 2 : 0, borderColor: '#000000' }}>
        {!events && !error ? <AppText color={k.muted} style={{ padding: 18 }}>{s.loading}</AppText> : null}
        {events?.length === 0 ? <AppText color={k.muted} style={{ padding: 18 }}>{s.empty}</AppText> : null}
        {(events ?? []).map((e, i) => (
          <View key={e.id} accessible accessibilityLabel={`${hhmm(e.occurred_at)}, ${e.action}, ${e.actor.type}`}
            style={{ paddingVertical: 10, paddingHorizontal: 18, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: k.hc ? '#000000' : k.p.imperial, flexDirection: tablet ? 'row' : 'column', gap: tablet ? space(3) : 2, alignItems: tablet ? 'center' : 'flex-start' }}>
            <AppText variant="caption" color={k.muted} style={{ fontFamily: mono, flexShrink: 0, minWidth: tablet ? 130 : undefined }}>{hhmm(e.occurred_at)}</AppText>
            <AppText weight="semibold" color={k.text} style={{ flex: tablet ? 1 : undefined, flexShrink: 1, fontSize: 14 }} numberOfLines={1}>{e.action}</AppText>
            <AppText variant="caption" color={k.soft} numberOfLines={1}>{e.actor.type}{e.actor.role ? ` · ${e.actor.role}` : ''}</AppText>
          </View>
        ))}
      </View>
      {events && page < lastPage ? (
        <View style={{ alignSelf: 'flex-start' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={s.more} onPress={more}
            style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(4), borderRadius: 999, borderWidth: 1.5, borderColor: k.hc ? '#000000' : k.p.slate }}>
            <AppText weight="semibold" color={k.text}>{s.more}</AppText>
          </Pressable>
        </View>
      ) : null}
    </KScreen>
  );
}
