/** M04 bed board on the phone: wards with free beds, each ward's beds, and moving an admitted patient to another bed (bed:assign). */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { AppText, Badge, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { showDateTime } from '../../src/drawn/wire/util';
import { P, useCan } from '../../src/medicuria/permissions';
import { errorText } from '../../src/consult/text';
import { beds, wards, type Bed, type WardSummary } from '../../src/bedMove/api';
import { BedMovePanel } from '../../src/bedMove/BedMovePanel';
import { useBedMoveText } from '../../src/bedMove/text';
import { usePatientLines } from '../../src/ward/names';

export default function BedBoard() {
  const t = useBedMoveText();
  const { language, haptic } = useA11y();
  const canAssign = useCan(P.bedAssign);
  const [list, setList] = useState<WardSummary[] | null>(null);
  const [ward, setWard] = useState<WardSummary | null>(null);
  const [bedList, setBedList] = useState<Bed[] | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const who = usePatientLines((bedList ?? []).map((b) => b.patientId));

  const loadWards = useCallback(() => { setErr(null); wards().then(setList, (e) => setErr(errorText(e, language))); }, [language]);
  const loadBeds = useCallback((w: WardSummary) => { setErr(null); setBedList(null); beds(w.wardId).then(setBedList, (e) => setErr(errorText(e, language))); }, [language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadWards(); }, [loadWards]);
  const open = (w: WardSummary) => { haptic('tap'); setWard(w); setMoving(null); loadBeds(w); };

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{ward ? `${t.board} · ${ward.name || ward.ward}` : t.board}</AppText>
        {err ? <StateView kind="error" message={err} onRetry={() => (ward ? loadBeds(ward) : loadWards())} retryLabel={t.retry} /> : null}
        {!ward ? (
          !list && !err ? <StateView kind="loading" message={t.loading} /> : list?.length === 0 ? <StateView kind="empty" message={t.noWards} />
            : list?.map((w) => <ListRow key={w.wardId} title={w.name || w.ward} subtitle={t.freeOf(w.free, w.bedsInService)} onPress={() => open(w)}
              values={[{ label: t.occupied, value: String(w.occupied) }, { label: t.outOfService, value: String(w.bedsOutOfService), tone: w.bedsOutOfService ? 'warning' : 'normal' }]}
              actions={<RowAction label={t.board} icon="bed" onPress={() => open(w)} accessibilityLabel={`${t.board}, ${w.name || w.ward}`} />} />)
        ) : (
          <>
            <RowAction label={t.chooseWard} icon="back" onPress={() => { setWard(null); setBedList(null); loadWards(); }} />
            {!bedList && !err ? <StateView kind="loading" message={t.loading} /> : bedList?.length === 0 ? <StateView kind="empty" message={t.noBeds} /> : bedList?.map((b) => {
              const state = b.status !== 'IN_SERVICE' ? t.outOfService : b.assignmentId ? t.occupied : t.free;
              return (
                <React.Fragment key={b.bedId}>
                  <ListRow title={`${t.bed} ${b.bed}`} subtitle={[who(b.patientId), b.assignedAt ? `${t.since} ${showDateTime(b.assignedAt, language)}` : ''].filter(Boolean).join('\n') || null}
                    leading={<Badge tone={b.status !== 'IN_SERVICE' ? 'warning' : b.assignmentId ? 'primary' : 'success'} label={state} />}
                    actions={canAssign && b.encounterId ? <RowAction label={t.move} icon="swap" onPress={() => setMoving(moving === b.encounterId ? null : b.encounterId)} accessibilityLabel={`${t.move}, ${t.bed} ${b.bed}`} /> : null} />
                  {moving && moving === b.encounterId ? <BedMovePanel encounterId={moving} /> : null}
                </React.Fragment>
              );
            })}
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
