import React, { useEffect } from 'react';
import { AccessibilityInfo, Pressable, Switch, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import type { TextSize } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { getAccessibility, saveAccessibility } from '../patient-code/shared/api';
import { useT } from '../patient-code/shared/hooks';

export default function AccessibilitySettings() {
  const router = useRouter();
  const tr = useT();
  const a = useA11y();
  const { palette, highContrast } = a;

  // Load server prefs once and apply locally.
  useEffect(() => {
    getAccessibility()
      .then((p) => a.set({ textSize: p.text_size, highContrast: p.high_contrast, readAloud: p.read_aloud, vibrate: p.vibrate }))
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function update(p: Partial<{ textSize: TextSize; highContrast: boolean; readAloud: boolean; vibrate: boolean }>) {
    a.set(p);
    a.haptic('tap');
    const next = {
      text_size: p.textSize ?? a.textSize,
      high_contrast: p.highContrast ?? a.highContrast,
      read_aloud: p.readAloud ?? a.readAloud,
      vibrate: p.vibrate ?? a.vibrate,
    };
    saveAccessibility(next)
      .then(() => AccessibilityInfo.announceForAccessibility(tr.saved))
      .catch(() => AccessibilityInfo.announceForAccessibility(tr.error));
  }

  const sizes: [TextSize, string][] = [['standard', tr.standard], ['large', tr.large], ['xlarge', tr.xlarge]];
  const toggles: [keyof typeof a & ('highContrast' | 'readAloud' | 'vibrate'), string][] = [
    ['highContrast', tr.highContrast],
    ['readAloud', tr.readAloudPref],
    ['vibrate', tr.vibrate],
  ];

  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">{tr.a11y}</AppText>

      <Card>
        <AppText variant="headline" accessibilityRole="header">{tr.textSize}</AppText>
        <View accessibilityRole="radiogroup" accessibilityLabel={tr.textSize} style={{ gap: space(2) }}>
          {sizes.map(([k, label]) => {
            const on = a.textSize === k;
            return (
              <Pressable
                key={k}
                onPress={() => update({ textSize: k })}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={label}
                style={{
                  minHeight: minTarget, borderRadius: 12, paddingHorizontal: space(4), flexDirection: 'row', alignItems: 'center', gap: space(3),
                  borderWidth: on ? 3 : highContrast ? 2 : 1,
                  borderColor: highContrast ? '#000' : on ? palette.techBlue : palette.silverMist,
                  backgroundColor: on && !highContrast ? palette.primaryBg : palette.white,
                }}
              >
                <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: highContrast ? '#000' : palette.techBlue, alignItems: 'center', justifyContent: 'center' }}>
                  {on && <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: highContrast ? '#000' : palette.techBlue }} />}
                </View>
                <AppText weight={on ? 'bold' : undefined} style={{ flex: 1 }}>{label}</AppText>
              </Pressable>
            );
          })}
        </View>
        <View style={{ padding: space(3), borderRadius: 12, backgroundColor: highContrast ? '#FFF' : palette.glacier, borderWidth: highContrast ? 2 : 0, borderColor: '#000' }}>
          <AppText variant="caption">Preview</AppText>
          <AppText variant="headline">{tr.preview}</AppText>
        </View>
      </Card>

      <Card>
        {toggles.map(([k, label]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', minHeight: minTarget, gap: space(3) }}>
            <AppText style={{ flex: 1 }}>{label}</AppText>
            <Switch
              value={!!a[k]}
              onValueChange={(v) => update({ [k]: v })}
              accessibilityRole="switch"
              accessibilityLabel={label}
              accessibilityState={{ checked: !!a[k] }}
              trackColor={{ true: highContrast ? '#000' : palette.techBlue, false: palette.softSteel }}
            />
          </View>
        ))}
      </Card>

      {a.readAloud && <Button variant="secondary" label={tr.readAloud} onPress={() => a.speak(tr.preview)} />}
      <Button label="OK" accessibilityLabel={tr.saved} onPress={() => (router.canGoBack() ? router.back() : router.replace('/(patient)/home' as never))} />
    </Screen>
  );
}
