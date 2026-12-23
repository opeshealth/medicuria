/**
 * Staff records (HR, M24): search the staff register and open one record read-only. Badge issue/revoke is offered only when the HR
 * service answers canManageBadge (m24:staff_manage); otherwise the record stays read-only. Account, role and password changes live in
 * Medicuria identity/HR approval flows and are not offered here.
 */
import React, { useCallback, useState } from 'react';
import { Alert, View } from 'react-native';
import { AppText } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit } from '../../src/g7/kit';
import { codeWord, issueBadge, oneSend, revokeBadge, staffGet, staffList, type StaffDetail, type StaffRow } from '../../src/admin/api';
import { showDate } from '../../src/drawn/wire/util';
import { failText, Heading, LoadView, Row, useLang, useLoad, when } from '../../src/admin/ui';

const S = {
  en: {
    eyebrow: 'HR', title: 'Staff records', search: 'Search by name or staff ID', go: 'Search', loading: 'Loading…', empty: 'No staff match.',
    total: (n: number) => `${n} staff`, back: 'Back to list', open: 'Opens the staff record',
    staffId: 'Staff ID', status: 'Status', dept: 'Department', position: 'Position', hired: 'Hired', changes: 'Changes', history: 'History',
    issue: 'Issue badge', revoke: 'Revoke badge', issued: 'Badge issued.', revoked: 'Badge revoked.', readOnly: 'Read only: badge changes need HR staff management.',
    confirmTitle: 'Revoke badge?', confirmBody: (n: string) => `${n}'s badge will stop opening doors and gates.`, cancel: 'Cancel',
  },
  fr: {
    eyebrow: 'RH', title: 'Dossiers du personnel', search: 'Rechercher par nom ou ID', go: 'Rechercher', loading: 'Chargement…', empty: 'Aucun membre trouvé.',
    total: (n: number) => `${n} membres`, back: 'Retour à la liste', open: 'Ouvre le dossier',
    staffId: 'ID du personnel', status: 'Statut', dept: 'Service', position: 'Poste', hired: 'Embauche', changes: 'Changements', history: 'Historique',
    issue: 'Émettre le badge', revoke: 'Révoquer le badge', issued: 'Badge émis.', revoked: 'Badge révoqué.', readOnly: 'Lecture seule : les badges relèvent de la gestion RH.',
    confirmTitle: 'Révoquer le badge ?', confirmBody: (n: string) => `Le badge de ${n} n’ouvrira plus les portes ni les accès.`, cancel: 'Annuler',
  },
};

const nameOf = (r: StaffRow) => `${r.givenName} ${r.familyName}`.trim();

function Detail({ id, onBack }: { id: string; onBack: () => void }) {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const load = useCallback(() => staffGet(id), [id]);
  const [state, reload] = useLoad<StaffDetail>(load, lang);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [send] = useState(oneSend);

  async function badge(kind: 'issue' | 'revoke') {
    setBusy(true); setMsg(null);
    try {
      if (!(await send(kind, (key) => (kind === 'issue' ? issueBadge(id, key) : revokeBadge(id, key))))) return;
      setMsg({ ok: true, text: kind === 'issue' ? s.issued : s.revoked }); reload();
    } catch (e) {
      setMsg({ ok: false, text: failText(e, lang) });
    } finally { setBusy(false); }
  }

  const confirmRevoke = (who: string) => Alert.alert(s.confirmTitle, s.confirmBody(who), [
    { text: s.cancel, style: 'cancel' },
    { text: s.revoke, style: 'destructive', onPress: () => void badge('revoke') },
  ]);

  return (
    <View style={{ gap: space(3) }}>
      <KButton k={k} kind="ghost" label={s.back} onPress={onBack} height={48} />
      <LoadView k={k} state={state} loading={s.loading} onRetry={reload}>
        {(d) => (
          <View style={{ gap: space(2) }}>
            <AppText variant="headline" weight="bold" color={k.text}>{nameOf(d)}</AppText>
            <Row k={k} title={`${s.staffId}: ${d.staffId ?? d.staffNumber ?? '—'}`} lines={[`${s.status}: ${codeWord(d.status, lang)}`, `${s.dept}: ${d.departmentCode ?? '—'}`, `${s.position}: ${d.positionTitle ?? '—'}`, `${s.hired}: ${(d.hireDateKnown !== false && showDate(d.hireDate, lang)) || '—'}`]} />
            {d.canManageBadge ? (
              <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
                {d.badgeActive !== true ? <KButton k={k} label={s.issue} onPress={() => void badge('issue')} loading={busy} disabled={busy} height={48} /> : null}
                {d.badgeActive !== false ? <KButton k={k} kind="alarm" label={s.revoke} onPress={() => confirmRevoke(nameOf(d))} disabled={busy} height={48} /> : null}
              </View>
            ) : <AppText variant="secondary" color={k.muted}>{s.readOnly}</AppText>}
            {msg ? <KMessage k={k} text={msg.text} error={!msg.ok} /> : null}
            {d.changes?.length ? <AppText weight="semibold" color={k.soft}>{s.changes}</AppText> : null}
            {(d.changes ?? []).map((c) => <Row key={c.id} k={k} title={`${codeWord(c.kind, lang)} · ${codeWord(c.status, lang)}`} lines={[showDate(c.effectiveDate, lang), c.reason]} />)}
            {d.history?.length ? <AppText weight="semibold" color={k.soft}>{s.history}</AppText> : null}
            {(d.history ?? []).map((h) => <Row key={h.eventId} k={k} title={codeWord(h.action, lang)} lines={[`${codeWord(h.fromStatus, lang)} → ${codeWord(h.toStatus, lang)}`, when(h.occurredAt)]} />)}
          </View>
        )}
      </LoadView>
    </View>
  );
}

export default function AdminStaff() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(() => staffList(q, 0, 50), [q]);
  const [state, reload] = useLoad(load, lang);

  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      {open ? <Detail id={open} onBack={() => setOpen(null)} /> : (
        <>
          <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <KField k={k} label={s.search} value={text} onChangeText={setText} maxLength={80} returnKeyType="search" onSubmitEditing={() => setQ(text.trim())} autoCapitalize="none" />
            <KButton k={k} label={s.go} onPress={() => setQ(text.trim())} height={48} />
          </View>
          <LoadView k={k} state={state} loading={s.loading} empty={s.empty} isEmpty={(p) => p.items.length === 0} onRetry={reload}>
            {(p) => (
              <View style={{ gap: space(2) }}>
                <AppText variant="secondary" color={k.muted}>{s.total(p.total)}</AppText>
                {p.items.map((r) => (
                  <Row key={r.id} k={k} title={nameOf(r)} badge={codeWord(r.status, lang)} hint={s.open} onPress={() => setOpen(r.id)}
                    lines={[[r.staffId ?? r.staffNumber, r.positionTitle, r.departmentCode].filter(Boolean).join(' · ')]} />
                ))}
              </View>
            )}
          </LoadView>
        </>
      )}
    </KScreen>
  );
}
