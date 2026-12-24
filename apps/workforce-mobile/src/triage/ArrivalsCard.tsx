/** Today's consultation arrivals (gate, triage and self check-in) from GET triage/consultation-arrivals, with "Link record" for unidentified ones. */
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AppText, ListRow, RowAction, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { getArrivals, refusal, type ArrivalDay } from './triageFlow';

const TX = {
  en: { title: 'Arrivals today', empty: 'No arrivals yet today.', link: 'Link record', channel: { SELF: 'Self check-in', GATE: 'Gate', TRIAGE: 'Triage', APPOINTMENT: 'Appointment' } as Record<string, string>, unnamed: 'Name not given', more: 'List shortened: only the first 500 are shown.', state: { WAITING: 'Waiting', CALLED: 'Called', IN_CONSULTATION: 'With the doctor', COMPLETED: 'Finished', REMOVED: 'Taken off the queue', REGISTERED: 'Registered', AWAITING_IDENTITY: 'Record to link' } as Record<string, string> },
  fr: { title: 'Arrivées du jour', empty: 'Aucune arrivée aujourd’hui.', link: 'Lier le dossier', channel: { SELF: 'Auto-enregistrement', GATE: 'Entrée', TRIAGE: 'Triage', APPOINTMENT: 'Rendez-vous' } as Record<string, string>, unnamed: 'Nom non donné', more: 'Liste raccourcie : seules les 500 premières sont affichées.', state: { WAITING: 'En attente', CALLED: 'Appelé', IN_CONSULTATION: 'Avec le médecin', COMPLETED: 'Terminé', REMOVED: 'Retiré de la file', REGISTERED: 'Enregistré', AWAITING_IDENTITY: 'Dossier à lier' } as Record<string, string> },
} as const;

export function ArrivalsCard() {
  const { language } = useA11y();
  const x = TX[language] ?? TX.en;
  const [day, setDay] = useState<ArrivalDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    getArrivals().then((d) => { setDay(d); setError(null); }).catch((e) => setError(refusal(e, language)));
  }, [language]);
  useFocusEffect(load);
  useEffect(() => { const h = setInterval(load, 30_000); return () => clearInterval(h); }, [load]);

  const open = (day?.arrivals ?? []).filter((a) => a.state !== 'CANCELLED');
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{x.title}{day ? ` · ${open.length}` : ''}</AppText>
      {error ? <StateView kind="error" message={error} onRetry={load} /> : null}
      {!day && !error ? <StateView kind="loading" /> : null}
      {day && !open.length ? <StateView kind="empty" message={x.empty} /> : null}
      {open.map((a) => {
        const meta = [x.channel[a.channel] ?? a.channel, language === 'fr' ? a.pointNameFr : a.pointNameEn, x.state[a.queueState ?? a.state]].filter(Boolean).join(' · ');
        return (
          <ListRow key={a.arrivalId} title={a.declaredName ?? x.unnamed} subtitle={meta}
            accessibilityLabel={`${a.queueNumber}, ${a.declaredName ?? x.unnamed}, ${meta}`}
            leading={<AppText weight="bold" style={{ minWidth: 40, fontVariant: ['tabular-nums'] }}>{a.queueNumber}</AppText>}
            actions={day?.canIdentify && !a.identified ? (
              <RowAction label={x.link} icon="plus" accessibilityLabel={`${x.link}: ${a.queueNumber}`}
                onPress={() => router.push({ pathname: '/(staff)/walk-in', params: { arrivalId: a.arrivalId, revision: String(a.revision), number: String(a.queueNumber) } } as never)} />
            ) : undefined} />
        );
      })}
      {day?.truncated ? <AppText variant="caption">{x.more}</AppText> : null}
    </View>
  );
}
