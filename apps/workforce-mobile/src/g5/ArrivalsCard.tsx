/** Today's consultation arrivals (gate, triage and self check-in) from GET triage/consultation-arrivals, with "Link record" for unidentified ones. */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { getArrivals, refusal, type ArrivalDay } from './triageFlow';

const TX = {
  en: { title: 'Arrivals today', empty: 'No arrivals yet today.', link: 'Link record', channel: { SELF: 'Self check-in', GATE: 'Gate', TRIAGE: 'Triage' } as Record<string, string>, unnamed: 'Name not given', more: 'List shortened: only the first 500 are shown.' },
  fr: { title: 'Arrivées du jour', empty: 'Aucune arrivée aujourd’hui.', link: 'Lier le dossier', channel: { SELF: 'Auto-enregistrement', GATE: 'Entrée', TRIAGE: 'Triage' } as Record<string, string>, unnamed: 'Nom non donné', more: 'Liste raccourcie : seules les 500 premières sont affichées.' },
} as const;

export function ArrivalsCard() {
  const { palette, language, highContrast } = useA11y();
  const x = TX[language] ?? TX.en;
  const [day, setDay] = useState<ArrivalDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    getArrivals().then((d) => { setDay(d); setError(null); }).catch((e) => setError(refusal(e, language)));
  }, [language]);
  useFocusEffect(load);
  useEffect(() => { const h = setInterval(load, 30_000); return () => clearInterval(h); }, [load]);

  const open = (day?.arrivals ?? []).filter((a) => a.state !== 'CANCELLED');
  const line = highContrast ? '#000000' : palette.silverMist;
  return (
    <View style={{ borderWidth: 1, borderColor: line, borderRadius: 16, backgroundColor: palette.white, padding: space(3), gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{x.title}{day ? ` · ${open.length}` : ''}</AppText>
      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
      {day && !open.length ? <AppText color={palette.slate}>{x.empty}</AppText> : null}
      {open.map((a) => {
        const meta = [x.channel[a.channel] ?? a.channel, language === 'fr' ? a.pointNameFr : a.pointNameEn, a.queueState ?? a.state].filter(Boolean).join(' · ');
        return (
          <View key={a.arrivalId} style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), borderTopWidth: 1, borderTopColor: line, paddingTop: space(2) }}
            accessible={!(day?.canIdentify && !a.identified)} accessibilityLabel={`${a.queueNumber}, ${a.declaredName ?? x.unnamed}, ${meta}`}>
            <AppText weight="bold" style={{ minWidth: 40 }}>{a.queueNumber}</AppText>
            <View style={{ flex: 1 }}>
              <AppText weight="semibold">{a.declaredName ?? x.unnamed}</AppText>
              <AppText variant="caption" color={palette.slate}>{meta}</AppText>
            </View>
            {day?.canIdentify && !a.identified ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`${x.link}: ${a.queueNumber}`}
                onPress={() => router.push({ pathname: '/(staff)/walk-in', params: { arrivalId: a.arrivalId, revision: String(a.revision), number: String(a.queueNumber) } } as never)}
                style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 10, borderWidth: 1.5, borderColor: palette.techBlue }}>
                <AppText weight="semibold" color={palette.techBlue}>{x.link}</AppText>
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {day?.truncated ? <AppText variant="caption" color={palette.slate}>{x.more}</AppText> : null}
    </View>
  );
}
