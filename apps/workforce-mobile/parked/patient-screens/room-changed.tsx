import React, { useEffect } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Icon, PresencePill, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { monoFont, radius, space } from '../../src/theme';
import { wayfindingSteps } from '../patient-code/shared/api';
import { pillState, useT } from '../patient-code/shared/hooks';
import { getLastRoom } from '../patient-code/shared/store';

const initials = (n: string) => n.replace(/^(Dr\.?|Doctor)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** PatientRoomChanged design: navy alert header, "Go to" room card, numbered directions. */
export default function RoomChanged() {
  const router = useRouter();
  const tr = useT();
  const { palette, highContrast, textScale, speak, readAloud } = useA11y();
  const hc = highContrast;
  const room = getLastRoom();
  const cp = room?.consult_point;
  const dirs = wayfindingSteps(cp?.wayfinding).slice(0, 3);
  const spoken = cp
    ? `${tr.moved(cp.name, cp.door)} ${tr.block} ${cp.block}, ${tr.floor} ${cp.floor}. ${dirs.map((d, i) => `${i + 1}. ${d}.`).join(' ')}`
    : '';

  useEffect(() => {
    if (readAloud && spoken) speak(spoken);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const ink = hc ? '#000' : palette.clinicalNavy;

  return (
    <Screen padded={false}>
      <View
        accessible
        accessibilityRole="alert"
        accessibilityLiveRegion="assertive"
        style={{ backgroundColor: hc ? '#FFF' : palette.clinicalNavy, paddingTop: space(6), paddingHorizontal: space(5), paddingBottom: 22, gap: 6, borderBottomWidth: hc ? 2 : 0 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
          <Icon name="swap" size={22} strokeWidth={2} color={hc ? '#000' : palette.softSteel} />
          <AppText weight="semibold" color={hc ? '#000' : palette.softSteel} style={{ fontSize: 15 * textScale }}>{tr.keepPlaceShort}</AppText>
        </View>
        <AppText variant="title" inverse={!hc} accessibilityRole="header" style={{ fontSize: 28 * textScale, lineHeight: 34 * textScale }}>{tr.roomChanged}</AppText>
        <AppText color={hc ? '#000' : palette.silverMist}>{tr.freeNow}</AppText>
      </View>

      <View style={{ paddingHorizontal: space(5), paddingTop: 18, paddingBottom: space(6), gap: space(4), width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        {cp ? (
          <>
            <View style={{ backgroundColor: palette.white, borderWidth: hc ? 2 : 1, borderColor: hc ? '#000' : palette.silverMist, borderRadius: radius.hero, padding: 18, gap: 14 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3) }}>
                <View style={{ gap: 2, flex: 1 }}>
                  <AppText variant="secondary" weight="semibold" color={palette.slate}>{tr.goTo}</AppText>
                  <AppText variant="title" weight="bold">{cp.name}</AppText>
                </View>
                <View accessible accessibilityLabel={`${tr.door} ${cp.door.split('').join(' ')}`} style={{ paddingVertical: space(2), paddingHorizontal: space(3), borderRadius: 14, backgroundColor: hc ? '#000' : palette.clinicalNavy }}>
                  <AppText color="#FFF" style={{ fontFamily: monoFont, fontSize: 24 * textScale, lineHeight: 30 * textScale }}>{cp.door}</AppText>
                </View>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                {[[tr.door, cp.door], [tr.block, cp.block], [tr.floor, cp.floor]].map(([k, v]) => (
                  <View key={k} accessible accessibilityLabel={`${k} ${v}`} style={{ flex: 1, minWidth: 90, backgroundColor: palette.glacier, borderRadius: 14, paddingVertical: 10, paddingHorizontal: space(3), gap: 2, borderWidth: hc ? 2 : 0 }}>
                    <AppText variant="caption" color={palette.slate}>{k}</AppText>
                    <AppText weight="bold" color={ink} style={{ fontSize: 18 * textScale, lineHeight: 24 * textScale }}>{v}</AppText>
                  </View>
                ))}
              </View>
              {room?.doctor && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                  <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: hc ? '#000' : palette.techBlue, alignItems: 'center', justifyContent: 'center' }}>
                    <AppText weight="bold" color="#FFF">{initials(room.doctor.name)}</AppText>
                  </View>
                  <View style={{ flex: 1, gap: space(1), alignItems: 'flex-start' }}>
                    <AppText weight="bold" style={{ fontSize: 18 * textScale }}>{room.doctor.name}</AppText>
                    <PresencePill state={pillState(room.doctor.presence.state)} label={room.doctor.presence.label} />
                  </View>
                </View>
              )}
            </View>

            {dirs.length > 0 && (
              <View style={{ gap: 10 }} accessibilityRole="list" accessibilityLabel={tr.directions}>
                {dirs.map((d, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: space(3), alignItems: 'flex-start' }} accessible accessibilityLabel={`${i + 1}. ${d}`}>
                    <View style={{ width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: hc ? '#000' : palette.techBlue }}>
                      <AppText weight="bold" color="#FFF" style={{ fontSize: 15 * textScale }}>{String(i + 1)}</AppText>
                    </View>
                    <AppText style={{ flex: 1 }}>{d}</AppText>
                  </View>
                ))}
              </View>
            )}

            <Button size="large" label={tr.onMyWay} onPress={() => router.replace('/(patient)/home' as never)} />
            <Button variant="secondary" label={tr.readDirections} onPress={() => speak(spoken)} icon={<Icon name="speaker" size={20} strokeWidth={2} color={hc ? '#000' : palette.techBlue} />} />
          </>
        ) : (
          <Button label={tr.retry} onPress={() => router.replace('/(patient)/home' as never)} />
        )}
      </View>
    </Screen>
  );
}
