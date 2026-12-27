/** M04: move one admitted patient to a free bed in any ward (one-step server command). Hidden without bed:read + bed:assign. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Card, ListRow, RowAction, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { idempotencyKey } from '../medicuria/gateway';
import { P, useCan } from '../medicuria/permissions';
import { errorText } from '../consult/text';
import { Pick } from '../allergy/AllergyPanel';
import { beds, freeBed, MOVE_REASONS, moveToBed, placement, wards, type Bed, type Placement, type WardSummary } from './api';
import { ApiError } from '../api/client';
import { showDateTime } from '../drawn/wire/util';
import { maybeRecorded } from '../ward/answers';
import { isolationNote } from './isolation';
import { useBedMoveText } from './text';

export function BedMovePanel({ encounterId }: { encounterId: string }) {
  const t = useBedMoveText();
  const { palette, language } = useA11y();
  const canAssign = useCan(P.bedAssign);
  const canRead = useCan(P.bedRead);
  const can = canAssign && canRead;
  const [place, setPlace] = useState<Placement | null | 'none'>(null);
  const [placeErr, setPlaceErr] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<WardSummary[] | null>(null);
  const [ward, setWard] = useState<WardSummary | null>(null);
  const [bedList, setBedList] = useState<Bed[] | null>(null);
  const [target, setTarget] = useState<Bed | null>(null);
  const [reason, setReason] = useState<string>('BED_CHANGE');
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(idempotencyKey());
  /** The isolation warning of this bed; the next press goes on. */
  const [warned, setWarned] = useState<{ bedId: string; text: string } | null>(null);

  const loadPlace = useCallback(() => { setPlaceErr(null); placement(encounterId).then(setPlace, (e) => { if (e instanceof ApiError && e.status === 404) setPlace('none'); else setPlaceErr(errorText(e, language)); }); }, [encounterId, language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (can) loadPlace(); }, [can, loadPlace]);
  if (!can) return null;

  const start = () => { setOpen(true); setMsg(null); setErr(null); setWard(null); setTarget(null); key.current = idempotencyKey(); wards().then(setList, (e) => setErr(errorText(e, language))); };
  const pickWard = (w: WardSummary) => { setWard(w); setTarget(null); setBedList(null); setReason(place !== 'none' && place?.ward === w.ward ? 'BED_CHANGE' : 'TRANSFERRED'); beds(w.wardId).then(setBedList, (e) => setErr(errorText(e, language))); };
  const move = async () => {
    if (!target) return;
    setBusy(true); setMsg(null);
    try {
      if (warned?.bedId !== target.bedId) {
        const note = await isolationNote(target.bedId, { encounterId });
        if (note) { setWarned({ bedId: target.bedId, text: note.split('|')[language === 'fr' ? 1 : 0] }); return; }
      }
      const r = await moveToBed(encounterId, target.bedId, reason as typeof MOVE_REASONS[number], key.current); setMsg({ ok: true, text: r.replay ? t.replay : t.moved }); setOpen(false); setWarned(null); loadPlace(); }
    catch (e) { if (!maybeRecorded(e)) key.current = idempotencyKey(); setMsg({ ok: false, text: errorText(e, language) }); }
    finally { setBusy(false); }
  };
  const free = bedList?.filter(freeBed) ?? [];

  return (
    <Card style={{ gap: space(3) }}>
      <AppText variant="headline" accessibilityRole="header">{t.moveTitle}</AppText>
      {placeErr ? <StateView kind="error" message={placeErr} onRetry={loadPlace} retryLabel={t.retry} /> : place === null ? <StateView kind="loading" message={t.loading} /> : place === 'none' ? <AppText>{t.notPlaced}</AppText>
        : <ListRow title={`${place.ward} · ${t.bed} ${place.bed}`} subtitle={`${t.current} · ${t.since} ${showDateTime(place.assignedAt, language)}`} />}
      {!open ? (place !== 'none' && place ? <RowAction label={t.move} icon="swap" tone="primary" onPress={start} /> : null) : (
        <View style={{ gap: space(3) }}>
          {err ? <StateView kind="error" message={err} onRetry={start} retryLabel={t.retry} /> : null}
          {!ward ? (!list && !err ? <StateView kind="loading" message={t.loading} /> : list?.length === 0 ? <StateView kind="empty" message={t.noWards} /> : (
            <>
              <AppText variant="secondary" weight="semibold">{t.chooseWard}</AppText>
              {list?.map((w) => <ListRow key={w.wardId} title={w.name || w.ward} subtitle={t.freeOf(w.free, w.bedsInService)} onPress={() => pickWard(w)}
                actions={<RowAction label={t.choose} icon="chevronRight" disabled={w.free === 0} onPress={() => pickWard(w)} accessibilityLabel={`${t.choose}, ${w.name || w.ward}`} />} />)}
            </>
          )) : (
            <>
              <ListRow title={`${t.ward}: ${ward.name || ward.ward}`} actions={<RowAction label={t.chooseWard} icon="back" onPress={() => setWard(null)} />} />
              {!bedList ? (err ? null : <StateView kind="loading" message={t.loading} />) : free.length === 0 ? <StateView kind="empty" message={t.noFree} /> : (
                <>
                  <AppText variant="secondary" weight="semibold">{t.chooseBed}</AppText>
                  <Pick label={t.bed} options={free.map((b) => b.bedId)} value={target?.bedId ?? ''} onChange={(id) => { key.current = idempotencyKey(); setWarned(null); setTarget(free.find((b) => b.bedId === id) ?? null); }}
                    names={Object.fromEntries(free.map((b) => [b.bedId, b.bed]))} />
                  <Pick label={t.reason} options={MOVE_REASONS} value={reason} onChange={(v) => { key.current = idempotencyKey(); setReason(v || reason); }} names={t.v} />
                  {warned && target?.bedId === warned.bedId ? <AppText accessibilityRole="alert" weight="semibold" color={palette.danger}>{`${warned.text} ${t.again}`}</AppText> : null}
                  {target ? <RowAction label={t.confirm(`${ward.name || ward.ward} · ${t.bed} ${target.bed}`)} icon="tick" tone="primary" disabled={busy} onPress={move} /> : null}
                </>
              )}
            </>
          )}
          <RowAction label={t.close} icon="close" disabled={busy} onPress={() => setOpen(false)} />
        </View>
      )}
      {msg ? <AppText accessibilityRole="alert" weight="semibold" color={msg.ok ? palette.success : palette.danger}>{msg.text}</AppText> : null}
    </Card>
  );
}
