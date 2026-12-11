/** AdminPatients design: find duplicate patient records by phone and merge the
 *  doubled one into the true record. Tap the record to KEEP when exactly two
 *  are listed; a preview shows what follows before the final merge button. */
import React, { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space, colors, type as typeScale } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit } from '../../src/g7/kit';
import { ApiError } from '../../src/api/client';
import { mergePatients, previewMerge, searchPatientsByPhone, type MergePreview, type PatientRow } from '../../src/g8/adminApi';

const S = {
  en: {
    eyebrow: 'Records', title: 'Duplicate patient records',
    hint: 'Search by phone number. One person may have been registered twice — tap the record to keep and everything from the other one moves across.',
    search: 'Phone number', searchBtn: 'Search', keep: 'Keep', drop: 'Merge away',
    pair: 'When exactly two records list here, tap the one to keep.',
    two: 'Now tap the record to keep.', empty: 'No patients found with that number.',
    error: 'That did not work. Try again.', loading: 'Loading…',
    preview: 'Preview of the merge', moves: 'This history follows the kept record: visits, tickets, bills, lab results, insurance.',
    fillsLabel: 'Blanks filled from the other record', healthIdLabel: 'OpesCare identity moves to this record',
    confirm: 'Merge records', cancel: 'Cancel', merged: 'Records merged.',
  },
  fr: {
    eyebrow: 'Dossiers', title: 'Dossiers patients en double',
    hint: 'Recherchez par numéro de téléphone. Une personne a pu être enregistrée deux fois — touchez le dossier à conserver et tout l’autre le suit.',
    search: 'Numéro de téléphone', searchBtn: 'Rechercher', keep: 'Conserver', drop: 'Fusionner',
    pair: 'Quand deux dossiers s’affichent, touchez celui à conserver.',
    two: 'Touchez maintenant le dossier à conserver.', empty: 'Aucun patient avec ce numéro.',
    error: 'Cela n’a pas abouti. Réessayez.', loading: 'Chargement…',
    preview: 'Aperçu de la fusion', moves: 'Cet historique suivra le dossier conservé : visites, tickets, factures, examens, assurance.',
    fillsLabel: 'Champs vides complétés depuis l’autre dossier', healthIdLabel: 'L’identité OpesCare suit ce dossier',
    confirm: 'Fusionner les dossiers', cancel: 'Annuler', merged: 'Dossiers fusionnés.',
  },
};

export default function AdminPatients() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(true);
  const [phone, setPhone] = useState('');
  const [rows, setRows] = useState<PatientRow[] | null>(null);
  const [keeperId, setKeeperId] = useState<string | null>(null);
  const [preview, setPreview] = useState<MergePreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function search() {
    setBusy(true); setError(null); setFlash(null); setPreview(null); setKeeperId(null);
    try { setRows(await searchPatientsByPhone(phone)); } catch (e) { setError(e instanceof ApiError ? e.message : s.error); } finally { setBusy(false); }
  }

  // Tap the keeper; the other listed record is the one that gets merged away.
  const pickKeeper = useCallback(async (keeper: PatientRow) => {
    const loser = rows?.find((r) => r.id !== keeper.id);
    setKeeperId(keeper.id); setPreview(null);
    if (loser) {
      setBusy(true); setError(null);
      try { setPreview(await previewMerge(loser.id, keeper.id)); } catch (e) { setError(e instanceof ApiError ? e.message : s.error); } finally { setBusy(false); }
    }
  }, [rows, s.error]);

  async function confirm() {
    if (!preview) return;
    setBusy(true); setError(null);
    try {
      await mergePatients(preview.loser.id, preview.keeper.id);
      setPreview(null); setRows(null); setKeeperId(null); setFlash(s.merged);
    } catch (e) { setError(e instanceof ApiError ? e.message : s.error); } finally { setBusy(false); }
  }

  const line = k.hc ? colors.ink : k.p.imperial;

  return (
    <KScreen dark label={s.title}>
      <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: typeScale.caption }}>{s.eyebrow}</AppText>
      <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: typeScale.title }}>{s.title}</AppText>
      <KMessage k={k} text={s.hint} />

      <KField k={k} label={s.search} value={phone} onChangeText={(v) => setPhone(v.replace(/[^\d+]/g, ''))} />
      <KButton k={k} label={s.searchBtn} loading={busy} disabled={busy || phone.trim().length < 4} onPress={search} />

      {flash ? <KMessage k={k} text={flash} /> : null}
      {error ? <KMessage k={k} text={error} error /> : null}
      {rows?.length === 0 ? <AppText color={k.muted}>{s.empty}</AppText> : null}
      {rows && rows.length !== 2 ? <AppText color={k.muted}>{s.pair}</AppText> : null}
      {rows && rows.length === 2 && !preview ? <AppText color={k.muted}>{s.two}</AppText> : null}

      {(rows ?? []).length > 0 ? (
        <View style={{ backgroundColor: k.hc ? colors.white : k.p.clinicalNavy, borderRadius: 20, overflow: 'hidden', borderWidth: k.hc ? 2 : 0, borderColor: colors.ink }}>
          {rows!.map((row, i) => (
            <Pressable key={row.id} accessibilityRole="radio" accessibilityState={{ selected: keeperId === row.id }}
              accessibilityLabel={`${row.full_name}, ${row.medical_id}`} disabled={busy} onPress={() => pickKeeper(row)}
              style={({ pressed }) => [{ paddingVertical: 12, paddingHorizontal: 18, borderTopWidth: i === 0 ? 0 : 1, borderTopColor: line, opacity: pressed || busy ? 0.7 : 1 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
                <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: k.hc ? colors.ink : k.p.techBlue, alignItems: 'center', justifyContent: 'center' }}>
                  <AppText variant="caption" weight="bold" color={k.hc ? colors.white : k.p.glacier}>{row.full_name.split(' ').map((w) => w[0]).slice(0, 2).join('')}</AppText>
                </View>
                <View style={{ flex: 1, flexShrink: 1 }}>
                  <AppText weight="semibold" color={k.text} numberOfLines={1} style={{ fontSize: typeScale.body }}>{row.full_name}</AppText>
                  <AppText variant="caption" color={k.soft}>{row.medical_id} · {row.phone ?? ''}{row.external_health_id ? ` · ${row.external_health_id}` : ''}</AppText>
                </View>
                {keeperId === row.id ? <AppText variant="caption" weight="bold" color={k.hc ? colors.ink : k.p.iceCyan}>✓ {s.keep}</AppText> : null}
              </View>
            </Pressable>
          ))}
        </View>
      ) : null}

      {preview ? (
        <View style={{ backgroundColor: k.hc ? colors.white : k.p.clinicalNavy, borderRadius: 20, borderWidth: k.hc ? 2 : 1.5, borderColor: k.hc ? colors.ink : k.p.slate, padding: 16, gap: space(2) }}>
          <AppText variant="headline" accessibilityRole="header" color={k.text}>{s.preview}</AppText>
          <AppText variant="secondary" color={k.soft}>{s.moves}</AppText>
          <View style={{ gap: 4 }}>
            <AppText weight="semibold" color={k.text}>{s.keep}: {preview.keeper.full_name} ({preview.keeper.medical_id})</AppText>
            <AppText variant="secondary" color={k.soft}>{s.drop}: {preview.loser.full_name} ({preview.loser.medical_id})</AppText>
          </View>
          {Object.entries(preview.fills ?? {}).length > 0 ? (
            <AppText variant="caption" color={k.soft}>{s.fillsLabel}: {Object.entries(preview.fills).map(([field, value]) => `${field}: ${value}`).join(' · ')}</AppText>
          ) : null}
          {preview.health_id_transfer ? <AppText variant="caption" color={k.soft}>{s.healthIdLabel}: {preview.health_id_transfer.health_id}</AppText> : null}
          <View style={{ flexDirection: 'row', gap: space(2), paddingTop: space(1) }}>
            <KButton k={k} label={`${s.confirm} · ${preview.loser.full_name}`} loading={busy} disabled={busy} onPress={confirm} />
            <KButton k={k} kind="ghost" label={s.cancel} onPress={() => setPreview(null)} />
          </View>
        </View>
      ) : null}
    </KScreen>
  );
}
