/**
 * IT administrator overview: live tiles from the Medicuria services the job is granted (HR staff count, open IT incidents, last backup,
 * report catalogue). A tile is shown only when the person holds its read permission; each tile shows its own refusal or failure.
 * Offline device counts (M38) are not shown: offline-sync-core is not served by the mobile gateway (apps/web/lib/mobile-gateway.mjs).
 */
import React, { useCallback } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { space } from '../../src/theme';
import { KScreen, useKit, type Kit } from '../../src/g7/kit';
import { P, useCan } from '../../src/medicuria/permissions';
import { backupList, incidentList, reportList, staffList } from '../../src/admin/api';
import { Heading, useLang, useLoad, when, type Lang } from '../../src/admin/ui';

const S = {
  en: {
    eyebrow: 'IT administrator', title: 'Overview', loading: 'Loading…', open: 'Open',
    staff: 'Staff records', incidents: 'Open IT incidents', backup: 'Last backup', reports: 'Reports available',
    none: 'None recorded', overdue: (n: number) => `${n} past acknowledgement time`,
    audit: 'Audit search', privacy: 'Privacy requests', verify: 'Verify a Staff ID',
  },
  fr: {
    eyebrow: 'Administrateur informatique', title: 'Vue d’ensemble', loading: 'Chargement…', open: 'Ouvrir',
    staff: 'Dossiers du personnel', incidents: 'Incidents informatiques ouverts', backup: 'Dernière sauvegarde', reports: 'Rapports disponibles',
    none: 'Aucune enregistrée', overdue: (n: number) => `${n} en retard d’acquittement`,
    audit: 'Recherche d’audit', privacy: 'Demandes de confidentialité', verify: 'Vérifier un ID du personnel',
  },
};

function Tile<T>({ k, lang, label, load, value, note, href }: {
  k: Kit; lang: Lang; label: string; load: () => Promise<T>; value: (v: T) => string; note?: (v: T) => string | null; href: string;
}) {
  const router = useRouter();
  const [state] = useLoad(load, lang, 60_000);
  const s = S[lang];
  const text = state.kind === 'ok' ? value(state.value) : state.kind === 'loading' ? s.loading : '—';
  const sub = state.kind === 'ok' ? note?.(state.value) ?? null : state.kind === 'fail' ? state.message : null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${text}${sub ? `, ${sub}` : ''}`} accessibilityHint={s.open}
      onPress={() => router.push(href as never)}
      style={({ pressed }) => ({ flexBasis: '47%', flexGrow: 1, minHeight: 96, borderRadius: 18, padding: space(4), gap: 4, backgroundColor: k.panel,
        borderWidth: k.hc ? 2 : 1, borderColor: state.kind === 'fail' ? '#D92D20' : k.border, opacity: pressed ? 0.85 : 1 })}>
      <AppText variant="secondary" weight="semibold" color={k.soft}>{label}</AppText>
      <AppText weight="bold" color={k.text} style={{ fontSize: 26 }}>{text}</AppText>
      {sub ? <AppText variant="caption" color={state.kind === 'fail' ? '#F97066' : k.muted}>{sub}</AppText> : null}
    </Pressable>
  );
}

function Link({ k, label, href }: { k: Kit; label: string; href: string }) {
  const router = useRouter();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(href as never)}
      style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(4), borderRadius: 14, borderWidth: k.hc ? 2 : 1, borderColor: k.border, backgroundColor: k.panel, opacity: pressed ? 0.85 : 1 })}>
      <AppText weight="semibold" color={k.text}>{label}</AppText>
    </Pressable>
  );
}

export default function Admin() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const canStaff = useCan(P.staffRead);
  const canIncidents = useCan(P.healthRead);
  const canBackups = useCan(P.backupRead);
  const canReports = useCan(P.reportRead);
  const canAudit = useCan(P.auditSearch);
  const canPrivacy = useCan(P.privacyRead);

  const staffCount = useCallback(() => staffList(undefined, 0, 1), []);
  const openIncidents = useCallback(async () => {
    const [o, a] = await Promise.all([incidentList('OPEN', 0, 100), incidentList('ACKNOWLEDGED', 0, 1)]);
    return { open: o.total + a.total, overdue: o.items.filter((i) => i.ackOverdue).length };
  }, []);
  const lastBackup = useCallback(() => backupList(0, 1), []);
  const reports = useCallback(() => reportList(0, 1), []);

  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2.5) }}>
        {canStaff ? <Tile k={k} lang={lang} label={s.staff} load={staffCount} value={(p) => String(p.total)} href="/(staff)/admin-staff" /> : null}
        {canIncidents ? <Tile k={k} lang={lang} label={s.incidents} load={openIncidents} value={(v) => String(v.open)} note={(v) => (v.overdue ? s.overdue(v.overdue) : null)} href="/(staff)/admin-incidents" /> : null}
        {canBackups ? <Tile k={k} lang={lang} label={s.backup} load={lastBackup} value={(p) => (p.items[0] ? when(p.items[0].finishedAt) : s.none)} note={(p) => p.items[0]?.status ?? null} href="/(staff)/admin-backups" /> : null}
        {canReports ? <Tile k={k} lang={lang} label={s.reports} load={reports} value={(p) => String(p.total)} href="/(staff)/admin-reports" /> : null}
      </View>
      <View style={{ gap: space(2) }}>
        {canAudit ? <Link k={k} label={s.audit} href="/(staff)/admin-audit" /> : null}
        {canPrivacy ? <Link k={k} label={s.privacy} href="/(staff)/admin-privacy" /> : null}
        {canStaff ? <Link k={k} label={s.verify} href="/(staff)/staff-id-verify" /> : null}
      </View>
    </KScreen>
  );
}
