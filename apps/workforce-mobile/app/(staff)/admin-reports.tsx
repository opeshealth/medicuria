/**
 * Reports (analytics, M28): the governed report catalogue and the runs the person may read (the service filters runs by each report's
 * required permission). Open a run to read its stored, disclosure-controlled result. Read only here: running and exporting stay on the web.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { AppText } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KScreen, KTabs, useKit } from '../../src/g7/kit';
import { reportList, runGet, runList, type ReportRun } from '../../src/admin/api';
import { Heading, LoadView, Row, useLang, useLoad, when } from '../../src/admin/ui';

const S = {
  en: { eyebrow: 'Analytics', title: 'Reports', catalogue: 'Catalogue', runs: 'Results', loading: 'Loading…', empty: 'Nothing here yet.', back: 'Back to results', open: 'Opens the result', period: 'Period', noResult: 'No stored result for this run.', error: 'Error' },
  fr: { eyebrow: 'Analytique', title: 'Rapports', catalogue: 'Catalogue', runs: 'Résultats', loading: 'Chargement…', empty: 'Rien pour le moment.', back: 'Retour aux résultats', open: 'Ouvre le résultat', period: 'Période', noResult: 'Aucun résultat enregistré.', error: 'Erreur' },
};

const cell = (v: unknown) => (v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v));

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
            <AppText color={k.soft}>{`${s.period}: ${r.periodStart ?? '—'} → ${r.periodEnd ?? '—'} · ${r.status}`}</AppText>
            {r.errorCode ? <AppText color="#F97066">{`${s.error}: ${r.errorCode}`}</AppText> : null}
            {!r.result?.sections?.length ? <AppText color={k.muted}>{s.noResult}</AppText> : null}
            {(r.result?.sections ?? []).map((sec, i) => (
              <View key={i} style={{ gap: space(1.5) }}>
                <AppText weight="semibold" color={k.soft}>{(lang === 'fr' ? sec.titleFr : sec.titleEn) ?? sec.title ?? `#${i + 1}`}</AppText>
                {(sec.rows ?? []).map((row, j) => (
                  <Row key={j} k={k} title={Object.entries(row).slice(0, 1).map(([, v]) => cell(v)).join('')} lines={Object.entries(row).slice(1).map(([kk, v]) => `${kk}: ${cell(v)}`)} />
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
                <Row key={r.id} k={k} title={(lang === 'fr' ? r.nameFr : null) ?? r.nameEn ?? r.reportKey ?? r.id} badge={r.status} hint={s.open} onPress={() => setOpen(r.id)}
                  lines={[`${s.period}: ${r.periodStart ?? '—'} → ${r.periodEnd ?? '—'}`, when(r.finishedAt ?? r.createdAt)]} />
              ))}</View>}
            </LoadView>
          ) : (
            <LoadView k={k} state={defs} loading={s.loading} empty={s.empty} isEmpty={(p) => p.items.length === 0}>
              {(p) => <View style={{ gap: space(2) }}>{p.items.map((d) => (
                <Row key={d.id} k={k} title={(lang === 'fr' ? d.nameFr : null) ?? d.nameEn} badge={d.status} lines={[`${d.reportKey} v${d.versionNo}`, (d.metricKeys ?? []).join(', ')]} />
              ))}</View>}
            </LoadView>
          )}
        </>
      )}
    </KScreen>
  );
}
