/**
 * One operation in progress: the anaesthetic record (M14-S04) and the swab / needle / instrument counts (M14-S05).
 * Fields and count items come only from the facility's approved configuration; the server and database decide every gate
 * (a discrepancy needs a note; the outcome cannot be recorded until every configured item is counted).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, radius, space, type } from '../../src/theme';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { showTime } from '../../src/drawn/wire/util';
import { P, useCan } from '../../src/medicuria/permissions';
import { people, words, type People } from '../../src/drawn/wire/doctor/common';
import { patientLine } from '../../src/ward/i18n';
import { activeOf, getConfig, type ConfigRow } from '../../src/theatre/api';
import { theatreError, theatreErrorCode, useTheatreT } from '../../src/theatre/i18n';
import { getPeriopCase, latestCounts, recordAnaesthesia, recordCount, type PeriopDetails } from '../../src/periop/api';
import { usePeriopT } from '../../src/periop/i18n';

export default function PeriopCase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheatreT();
  const p = usePeriopT();
  const { palette, highContrast, textScale, language } = useA11y();
  const canRead = useCan(P.theatreRead);
  const canAnaes = useCan(P.theatreAnaesthesia);
  const canCount = useCan(P.theatreIntraop);

  const [d, setD] = useState<PeriopDetails | null>(null);
  const [config, setConfig] = useState<ConfigRow[]>([]);
  const [who, setWho] = useState<People | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<'RECORD' | 'ASSESSMENT'>('RECORD');
  const [fieldCode, setFieldCode] = useState('');
  const [value, setValue] = useState('');
  const [item, setItem] = useState('');
  const [before, setBefore] = useState('');
  const [after, setAfter] = useState('');
  const [note, setNote] = useState('');
  const keys = useRef(new Map<string, string>());
  const times = useRef(new Map<string, string>());
  const keyFor = (sig: string) => { let k = keys.current.get(sig); if (!k) { k = idempotencyKey(); keys.current.set(sig, k); } return k; };

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [c, cfg] = await Promise.all([getPeriopCase(id), getConfig()]);
      const names = await people([c.case.patientRef], { desk: 'theatre', lang: language, userId: '' }).catch(() => null);
      setWho(() => names); setD(c); setConfig(cfg); setError(null);
    } catch (e) { setError(theatreError(t, e)); }
  }, [id, t, language]);
  useEffect(() => {
    if (!canRead) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load, canRead]);

  const errText = (e: unknown) => { const c = theatreErrorCode(e); return c && p.codes[c] ? p.codes[c] : theatreError(t, e); };
  const label = (k: string, code: string | null) => {
    const c = config.find((x) => x.kind === k && x.code === code);
    return c ? (language === 'fr' ? c.labelFr : c.labelEn) : words(code) || '—';
  };
  const when = (iso: string | null | undefined) => showTime(iso, language) || '—';
  const ask = (title: string, message: string) => new Promise<boolean>((resolve) => {
    Alert.alert(title, message, [
      { text: t.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: t.confirm, style: 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
  const run = async (sig: string, fn: (key: string) => Promise<unknown>, after2: () => void) => {
    setBusy(true); setNotice(null);
    try { await fn(keyFor(sig)); keys.current.delete(sig); setNotice({ ok: true, text: t.done }); after2(); }
    catch (e) { setNotice({ ok: false, text: errText(e) }); }
    finally { await load(); setBusy(false); }
  };

  if (!canRead) return <Screen><StateView kind="error" message={t.codes.capability_denied} /></Screen>;
  if (error) return <Screen><StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /></Screen>;
  if (!d) return <Screen><StateView kind="loading" message={t.loading} /></Screen>;

  const c = d.case;
  const open = !['COMPLETED', 'CANCELLED'].includes(c.state);
  const patient = patientLine(who, c.patientRef, { desk: 'theatre', lang: language, userId: '' });
  const subject = `${patient} · ${label('PROCEDURE', c.procedureCode)}`;
  const input = {
    minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, borderRadius: radius.sm,
    paddingHorizontal: space(3), color: palette.nightNavy, backgroundColor: palette.white, fontSize: type.body * textScale,
  } as const;
  const chips = (words: Record<string, string>, v: string, set: (x: string) => void) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {Object.entries(words).map(([code, w]) => (
        <RowAction key={code} label={w} icon={v === code ? 'tick' : 'plus'} tone={v === code ? 'primary' : 'secondary'} disabled={busy}
          accessibilityLabel={`${w}${v === code ? ' ✓' : ''}`} onPress={() => set(code)} />
      ))}
    </View>
  );
  const field = (name: string, node: React.ReactNode) => (
    <View style={{ gap: space(1) }}><AppText variant="secondary" weight="medium">{name}</AppText>{node}</View>
  );
  const section = (title: string, children: React.ReactNode) => (
    <View style={{ gap: space(3), padding: space(4), borderRadius: radius.md, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, backgroundColor: palette.white }}>
      <AppText variant="headline" accessibilityRole="header">{title}</AppText>
      {children}
    </View>
  );

  const fields = activeOf(config, 'MONITORING_FIELD');
  const items = activeOf(config, 'COUNT_ITEM');
  const latest = latestCounts(d.intraop);
  const bad = [...latest.values()].filter((e) => e.countBefore !== e.countAfter);

  const submitEntry = async () => {
    if (!fieldCode || !value.trim()) { setNotice({ ok: false, text: t.fillAll }); return; }
    if (!(await ask(p.confirmEntry, `${subject}. ${label('MONITORING_FIELD', fieldCode)}: ${value.trim()}`))) return;
    const body = { entryKind: kind, fieldCode, value: value.trim() };
    // observedAt is taken when the nurse confirms; the same command content keeps the same commandId on retry.
    const sig = `anaes|${c.caseId}|${JSON.stringify(body)}`;
    // The server hashes observedAt into the command, so a retry must resend the same time with the same commandId.
    let observedAt = times.current.get(sig);
    if (!observedAt) { observedAt = new Date().toISOString(); times.current.set(sig, observedAt); }
    const at = observedAt;
    await run(sig, (k) => recordAnaesthesia(c.caseId, { ...body, observedAt: at }, k), () => { times.current.delete(sig); setValue(''); });
  };
  const submitCount = async () => {
    const b = Number(before), a = Number(after);
    if (!item || before.trim() === '' || after.trim() === '') { setNotice({ ok: false, text: t.fillAll }); return; }
    if (!Number.isInteger(b) || !Number.isInteger(a) || b < 0 || a < 0) { setNotice({ ok: false, text: p.wholeNumbers }); return; }
    if (b !== a && !note.trim()) { setNotice({ ok: false, text: p.codes.count_discrepancy_note_required }); return; }
    if (!(await ask(p.confirmCount, `${subject}. ${label('COUNT_ITEM', item)}: ${b} / ${a}`))) return;
    const body = { itemCode: item, countBefore: b, countAfter: a, note: note.trim() || undefined };
    await run(`count|${c.caseId}|${JSON.stringify(body)}`, (k) => recordCount(c.caseId, body, k), () => { setItem(''); setBefore(''); setAfter(''); setNote(''); });
  };

  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{p.caseTitle}</AppText>
        <ListRow title={patient} subtitle={label('PROCEDURE', c.procedureCode)}
          values={[{ label: t.state, value: t.states[c.state] ?? c.state }, { label: t.laterality, value: t.lateralities[c.laterality] ?? c.laterality }, { label: t.room, value: c.roomCode ? label('ROOM', c.roomCode) : '—' }]}
          actions={<RowAction label={t.retry} icon="refresh" disabled={busy} onPress={load} />} />
        {bad.length > 0 ? <CriticalAlert headline={p.countBad} detail={`${bad.map((e) => `${label('COUNT_ITEM', e.itemCode)}: ${e.countBefore} / ${e.countAfter}`).join('\n')}\n${p.countBadBody}`} /> : null}
        {notice ? (notice.ok ? <AppText variant="secondary" accessibilityLiveRegion="polite">{notice.text}</AppText> : <StateView kind="error" message={notice.text} />) : null}
        {!open ? <AppText variant="secondary">{p.onlyInProcedure}</AppText> : null}

        {section(p.anaesthesia, <>
          {d.anaesthesia.length === 0 ? <AppText variant="secondary">{p.noEntries}</AppText> : null}
          {d.anaesthesia.map((e) => (
            <ListRow key={e.entryId} title={`${label('MONITORING_FIELD', e.fieldCode)}: ${e.value}`}
              subtitle={e.correctsEntryId ? p.correction : undefined}
              values={[{ label: t.time, value: when(e.observedAt) }, { label: p.entryKind, value: p.kinds[e.entryKind] ?? e.entryKind }]} />
          ))}
          {canAnaes && open ? (fields.length === 0 ? <StateView kind="empty" message={p.noFields} /> : (<>
            {field(p.entryKind, chips(p.kinds, kind, (v) => setKind(v as 'RECORD' | 'ASSESSMENT')))}
            {field(p.field, chips(Object.fromEntries(fields.map((f) => [f.code, language === 'fr' ? f.labelFr : f.labelEn])), fieldCode, setFieldCode))}
            {field(p.value, <TextInput value={value} onChangeText={setValue} maxLength={500} accessibilityLabel={p.value} style={input} />)}
            <RowAction label={p.recordEntry} icon="clipboard" tone="primary" disabled={busy || !fieldCode || !value.trim()} onPress={submitEntry} />
          </>)) : null}
        </>)}

        {section(p.counts, <>
          {items.length === 0 ? <StateView kind="empty" message={p.noItems} /> : null}
          {items.map((i) => {
            const e = latest.get(i.code);
            const ok = e ? e.countBefore === e.countAfter : null;
            return (
              <ListRow key={i.code} title={language === 'fr' ? i.labelFr : i.labelEn} subtitle={e?.note ?? undefined}
                values={e ? [{ label: p.before, value: String(e.countBefore) }, { label: p.after, value: String(e.countAfter) },
                  { label: t.state, value: ok ? p.matches : p.differs, tone: ok ? 'success' : 'danger' }, { label: t.time, value: when(e.recordedAt) }]
                  : [{ label: t.state, value: p.notCounted, tone: 'warning' }]} />
            );
          })}
          {canCount && open && items.length > 0 ? (<>
            {field(p.item, chips(Object.fromEntries(items.map((i) => [i.code, language === 'fr' ? i.labelFr : i.labelEn])), item, setItem))}
            <View style={{ flexDirection: 'row', gap: space(3) }}>
              <View style={{ flex: 1 }}>{field(p.before, <TextInput value={before} onChangeText={setBefore} keyboardType="number-pad" maxLength={5} accessibilityLabel={p.before} style={input} />)}</View>
              <View style={{ flex: 1 }}>{field(p.after, <TextInput value={after} onChangeText={setAfter} keyboardType="number-pad" maxLength={5} accessibilityLabel={p.after} style={input} />)}</View>
            </View>
            {field(p.note, <TextInput value={note} onChangeText={setNote} multiline maxLength={500} accessibilityLabel={p.note} style={input} />)}
            <RowAction label={p.recordCount} icon="clipboard" tone="primary" disabled={busy || !item || !before || !after} onPress={submitCount} />
          </>) : null}
        </>)}
      </View>
    </Screen>
  );
}
