import React, { useState } from 'react';
import { AccessibilityInfo, Image, Pressable, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Icon, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { setToken } from '../../src/api/client';
import { setPatientSession } from '../../src/shell';
import { minTarget, radius, space } from '../../src/theme';
import { requestOtp, verifyOtp } from '../patient-code/shared/api';
import { useT } from '../patient-code/shared/hooks';
import { OtpStep } from '../patient-code/shared/OtpStep';

/** PatientSignIn + PatientOtp designs: navy seal header, Glacier bottom sheet, SMS code. */
export default function PatientSignIn() {
  const router = useRouter();
  const tr = useT();
  const { palette, highContrast, language, set, textScale } = useA11y();
  const [value, setValue] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);

  // Patients sign in by SMS code only.
  const identifier = `+237${value.replace(/\D/g, '')}`;

  async function send() {
    setBusy(true);
    setError(null);
    try {
      setChallengeId(await requestOtp(identifier));
      setSent(true);
      AccessibilityInfo.announceForAccessibility(tr.code);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.error);
    } finally {
      setBusy(false);
    }
  }

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      if (!challengeId) throw new Error(tr.error);
      await setToken(await verifyOtp(challengeId, code));
      setPatientSession();
      router.replace('/(patient)/home' as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : tr.error);
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <Screen>
        <View style={{ paddingTop: space(6), flexGrow: 1 }}>
          <OtpStep
            destination={identifier}
            code={code}
            onChangeCode={setCode}
            onVerify={verify}
            onResend={send}
            onBack={() => { setSent(false); setCode(''); setError(null); }}
            busy={busy}
            error={error}
          />
        </View>
      </Screen>
    );
  }

  const ink = highContrast ? '#000' : palette.clinicalNavy;

  return (
    <Screen dark padded={false}>
      <View style={{ alignItems: 'center', justifyContent: 'center', gap: space(4), paddingTop: space(10), paddingBottom: space(8), flexGrow: 1 }}>
        <Image
          source={require('../../assets/medicuria-seal.png')}
          accessibilityLabel="Medicuria seal"
          accessibilityRole="image"
          style={{ width: 128, height: 128 }}
          resizeMode="contain"
        />
      </View>

      <View
        style={{
          backgroundColor: palette.glacier, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet,
          paddingTop: space(7), paddingHorizontal: space(6), paddingBottom: space(8), gap: 18,
          borderWidth: highContrast ? 2 : 0, borderColor: '#000',
        }}
      >
        <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: palette.softSteel, alignSelf: 'center' }} />
        <View style={{ gap: 6 }}>
          <AppText variant="title" style={{ fontSize: 28 * textScale }} accessibilityRole="header">{tr.verifyTitle}</AppText>
          <AppText color={palette.slate}>{tr.verifySub}</AppText>
        </View>

        <View style={{ gap: 6 }}>
          <AppText variant="secondary" weight="semibold" color={ink} nativeID="phone-label">{tr.phone}</AppText>
          <View style={{ flexDirection: 'row', gap: space(2) }}>
            <View
              accessible
              accessibilityLabel="plus 2 3 7"
              style={{ minHeight: 52, paddingHorizontal: 14, borderRadius: radius.md, backgroundColor: palette.white, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist, justifyContent: 'center' }}
            >
              <AppText weight="semibold">+237</AppText>
            </View>
            <TextInput
              value={value}
              onChangeText={setValue}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              accessibilityLabel={tr.phone}
              accessibilityLabelledBy="phone-label"
              keyboardType="phone-pad"
              autoComplete="tel"
              autoCapitalize="none"
              style={{
                flex: 1, minHeight: 52, paddingHorizontal: space(4), borderRadius: radius.md, borderWidth: 2,
                borderColor: highContrast ? '#000' : focused ? palette.techBlue : palette.silverMist,
                backgroundColor: palette.white, fontSize: 17 * textScale, color: palette.nightNavy,
              }}
            />
          </View>
        </View>

        {error && (
          <AppText color={palette.danger} accessibilityRole="alert" accessibilityLiveRegion="assertive">{`! ${error}`}</AppText>
        )}

        <Button
          size="large"
          label={tr.sendCode}
          onPress={send}
          loading={busy}
          disabled={value.trim().length < 6}
          iconRight
          icon={<Icon name="arrowRight" size={20} strokeWidth={2} color={palette.white} />}
        />

        <Button variant="secondary" label={tr.startCheckIn} accessibilityHint={tr.noTicketHint} onPress={() => router.replace('/(patient)/check-in' as never)} />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: space(1) }}>
          <AppText variant="secondary" style={{ fontSize: 15 * textScale }}>{tr.newPatient}</AppText>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={tr.registerLink}
            onPress={() => router.push('/(patient)/register' as never)}
            style={{ minHeight: minTarget, justifyContent: 'center' }}
          >
            <AppText weight="semibold" color={palette.techBlue} style={{ fontSize: 15 * textScale, textDecorationLine: 'underline' }}>{tr.registerLink}</AppText>
          </Pressable>
        </View>

        <View style={{ flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: space(1) }} accessibilityRole="radiogroup" accessibilityLabel={tr.language}>
          {(['en', 'fr'] as const).map((l, i) => (
            <React.Fragment key={l}>
              {i > 0 && <AppText variant="secondary" accessibilityElementsHidden importantForAccessibility="no">·</AppText>}
              <Pressable
                onPress={() => set({ language: l })}
                accessibilityRole="radio"
                accessibilityState={{ checked: language === l }}
                accessibilityLabel={l === 'en' ? 'English' : 'Français'}
                style={{ minHeight: minTarget, minWidth: minTarget, paddingHorizontal: space(2), alignItems: 'center', justifyContent: 'center' }}
              >
                <AppText
                  variant="secondary"
                  weight={language === l ? 'semibold' : 'regular'}
                  color={language === l ? ink : palette.slate}
                  style={language === l ? { textDecorationLine: 'underline' } : undefined}
                >
                  {l === 'en' ? 'English' : 'Français'}
                </AppText>
              </Pressable>
            </React.Fragment>
          ))}
        </View>
      </View>
    </Screen>
  );
}
