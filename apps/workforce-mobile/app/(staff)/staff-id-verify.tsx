/**
 * Verify a Staff ID: look up the code on a badge in the HR staff register (hr-payroll-core GET /hr/staff?q=, m24:staff_read; the search
 * matches staff ID, staff number and names) and show who holds it and whether the record is active. Read only. The earlier
 * "stamp verification" action had no Medicuria server function and is not offered.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { AppText } from '../../src/components';
import { space, colors, type as typeScale } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit } from '../../src/console/kit';
import { staffList, type StaffRow } from '../../src/admin/api';
import { words } from '../../src/drawn/wire/reception/common';
import { failText, Heading, useLang } from '../../src/admin/ui';

const S = {
  en: {
    eyebrow: 'Identity', title: 'Verify a Staff ID', hint: 'Type the code from the badge. The HR register shows who holds it and whether the record is active.',
    input: 'Staff ID', look: 'Look up', notFound: 'No staff record carries that ID.', active: 'Active record', inactive: 'Not active',
    status: 'Status', position: 'Position', dept: 'Department', partial: 'Closest matches (no exact ID match):',
  },
  fr: {
    eyebrow: 'Identité', title: 'Vérifier un ID du personnel', hint: 'Saisissez le code du badge. Le registre RH indique son titulaire et si le dossier est actif.',
    input: 'ID du personnel', look: 'Rechercher', notFound: 'Aucun dossier ne porte cet ID.', active: 'Dossier actif', inactive: 'Non actif',
    status: 'Statut', position: 'Poste', dept: 'Service', partial: 'Correspondances proches (aucun ID exact) :',
  },
};

const STATUS: Record<string, [string, string]> = { ONBOARDING: ['joining, not active yet', 'en cours d’arrivée, pas encore actif'], SUSPENDED: ['suspended', 'suspendu'], TERMINATED: ['has left the hospital', 'a quitté l’hôpital'] };
const norm = (v?: string | null) => (v ?? '').replace(/\s+/g, '').toUpperCase();

export default function StaffIdVerify() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const [input, setInput] = useState('');
  const [rows, setRows] = useState<StaffRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function look() {
    if (busy || input.trim().length < 2) return;
    setBusy(true); setError(null); setRows(null);
    try { setRows((await staffList(input.trim(), 0, 10)).items); } catch (e) { setError(failText(e, lang)); } finally { setBusy(false); }
  }

  const code = norm(input);
  const exact = (rows ?? []).filter((r) => norm(r.staffId) === code || norm(r.staffNumber) === code);
  const shown = exact.length ? exact : rows ?? [];

  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      <AppText color={k.soft}>{s.hint}</AppText>
      <KField k={k} label={s.input} value={input} onChangeText={(v) => setInput(v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={80} onSubmitEditing={() => void look()} />
      <KButton k={k} label={s.look} loading={busy} disabled={busy || input.trim().length < 2} onPress={() => void look()} />
      {error ? <KMessage k={k} text={error} error /> : null}
      {rows && rows.length === 0 ? <KMessage k={k} text={s.notFound} error /> : null}
      {rows && rows.length > 0 && !exact.length ? <AppText color={k.muted}>{s.partial}</AppText> : null}
      {shown.map((r) => {
        const active = r.status === 'ACTIVE';
        return (
          <View key={r.id} accessible style={{ backgroundColor: k.panel, borderRadius: 18, borderWidth: k.hc ? 2 : 1, borderColor: active ? k.border : colors.danger, padding: space(4), gap: space(1) }}>
            <AppText weight="bold" color={k.text} style={{ fontSize: typeScale.headline }}>{`${r.givenName} ${r.familyName}`}</AppText>
            <AppText weight="bold" color={k.accent}>{r.staffId ?? r.staffNumber ?? '—'}</AppText>
            <AppText weight="semibold" color={active ? k.text : colors.dangerBg}>{active ? s.active : `${s.inactive} (${STATUS[r.status]?.[lang === 'fr' ? 1 : 0] ?? words(r.status)})`}</AppText>
            <AppText variant="secondary" color={k.soft}>{`${s.position}: ${r.positionTitle ?? '—'} · ${s.dept}: ${words(r.departmentCode) || '—'}`}</AppText>
          </View>
        );
      })}
    </KScreen>
  );
}
