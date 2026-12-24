/**
 * Reports (analytics, M28): the governed report catalogue and the runs the person may read (the service filters runs by each report's
 * required permission). Open a run to read its stored, disclosure-controlled result. Read only here: running and exporting stay on the web.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { AppText, StateView } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KMessage, KScreen, KTabs, useKit } from '../../src/console/kit';
import { codeWord, reportList, runGet, runList, type ReportRun } from '../../src/admin/api';
import { Heading, LoadView, Row, useLang, useLoad, when } from '../../src/admin/ui';
import { P, useCan } from '../../src/medicuria/permissions';
import { showDate } from '../../src/drawn/wire/util';

const S = {
  en: { eyebrow: 'Analytics', title: 'Reports', catalogue: 'Catalogue', runs: 'Results', loading: 'Loading…', empty: 'Nothing here yet.', back: 'Back to results', open: 'Opens the result', period: 'Period', version: 'Version', figures: 'figure(s)', noResult: 'No stored result for this run.', error: 'This report could not be made. Ask for it again on the hospital computer.', yes: 'Yes', no: 'No', noRights: 'You do not have permission to read reports.' },
  fr: { eyebrow: 'Analytique', title: 'Rapports', catalogue: 'Catalogue', runs: 'Résultats', loading: 'Chargement…', empty: 'Rien pour le moment.', back: 'Retour aux résultats', open: 'Ouvre le résultat', period: 'Période', version: 'Version', figures: 'chiffre(s)', noResult: 'Aucun résultat enregistré.', error: 'Ce rapport n’a pas pu être produit. Redemandez-le sur l’ordinateur de l’hôpital.', yes: 'Oui', no: 'Non', noRights: 'Vous n’avez pas le droit de consulter les rapports.' },
};

const day = (v: string | undefined, lang: 'en' | 'fr') => showDate(v, lang) || '—';
/** Plain words for a stored value: lists joined, nested records as "label: value" pairs, yes/no for flags. */
function cell(v: unknown, s: { yes: string; no: string }): string {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return v ? s.yes : s.no;
  if (Array.isArray(v)) return v.length ? v.map((x) => cell(x, s)).join(', ') : '—';
  if (typeof v === 'object') return Object.entries(v as Record<string, unknown>).map(([kk, x]) => `${label(kk)}: ${cell(x, s)}`).join(' · ') || '—';
  return String(v);
}
/** "patient_count" / "patientCount" → "Patient count". */
const label = (key: string) => { const w = key.replace(/[_-]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').trim().toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };

function RunView({ id, onBack }: { id: string; onBack: () => void }) {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const load = useCallback(() => runGet(id), [id]);
  const [state] = useLoad<ReportRun>(load, lang);
  return (
    <View style={{ gap: space(3) }}>
      <KButton k={k} kind="ghost" label={s.back} onPress={onBack} height={48} />
      <LoadView k={k} state={state} loading={s.loading}>
        {(r) => (
          <View style={{ gap: space(2) }}>
            <AppText variant="headline" weight="bold" color={k.text}>{(lang === 'fr' ? r.nameFr : null) ?? r.nameEn ?? r.reportKey}</AppText>
            <AppText color={k.soft}>{`${s.period}: ${day(r.periodStart, lang)} → ${day(r.periodEnd, lang)} · ${codeWord(r.status, lang)}`}</AppText>
            {r.errorCode ? <KMessage k={k} text={s.error} error /> : null}
            {!r.result?.sections?.length ? <AppText color={k.muted}>{s.noResult}</AppText> : null}
            {(r.result?.sections ?? []).map((sec, i) => (
              <View key={i} style={{ gap: space(1.5) }}>
                <AppText weight="semibold" color={k.soft}>{(lang === 'fr' ? sec.titleFr : sec.titleEn) ?? sec.title ?? `#${i + 1}`}</AppText>
                {(sec.rows ?? []).map((row, j) => (
                  <Row key={j} k={k} title={Object.entries(row).slice(0, 1).map(([, v]) => cell(v, s)).join('')} lines={Object.entries(row).slice(1).map(([kk, v]) => `${label(kk)}: ${cell(v, s)}`)} />
                ))}
              </View>
            ))}
          </View>
        )}
      </LoadView>
    </View>
  );
}

export default function AdminReports() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const canRead = useCan(P.reportRead);
  if (!canRead) {
    return (
      <KScreen dark label={s.title}>
        <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
        <StateView kind="error" message={s.noRights} />
      </KScreen>
    );
  }
  return <Reports />;
}

function Reports() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const [tab, setTab] = useState<'runs' | 'catalogue'>('runs');
  const [open, setOpen] = useState<string | null>(null);
  const loadDefs = useCallback(() => reportList(0, 100), []);
  const loadRuns = useCallback(() => runList(0, 50), []);
  const [defs] = useLoad(loadDefs, lang);
  const [runs] = useLoad(loadRuns, lang, 60_000);

  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      {open ? <RunView id={open} onBack={() => setOpen(null)} /> : (
        <>
          <KTabs k={k} tabs={[{ key: 'runs', label: s.runs }, { key: 'catalogue', label: s.catalogue }]} value={tab} onChange={setTab} />
          {tab === 'runs' ? (
            <LoadView k={k} state={runs} loading={s.loading} empty={s.empty} isEmpty={(p) => p.items.length === 0}>
              {(p) => <View style={{ gap: space(2) }}>{p.items.map((r) => (
                <Row key={r.id} k={k} title={(lang === 'fr' ? r.nameFr : null) ?? r.nameEn ?? r.reportKey ?? r.id} badge={codeWord(r.status, lang)} hint={s.open} onPress={() => setOpen(r.id)}
                  lines={[`${s.period}: ${day(r.periodStart, lang)} → ${day(r.periodEnd, lang)}`, when(r.finishedAt ?? r.createdAt)]} />
              ))}</View>}
            </LoadView>
          ) : (
            <LoadView k={k} state={defs} loading={s.loading} empty={s.empty} isEmpty={(p) => p.items.length === 0}>
              {(p) => <View style={{ gap: space(2) }}>{p.items.map((d) => (
                <Row key={d.id} k={k} title={(lang === 'fr' ? d.nameFr : null) ?? d.nameEn} badge={codeWord(d.status, lang)} lines={[`${s.version} ${d.versionNo}`, d.metricKeys?.length ? `${d.metricKeys.length} ${s.figures}` : null]} />
              ))}</View>}
            </LoadView>
          )}
        </>
      )}
    </KScreen>
  );
}
