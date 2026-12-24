/** The locked app: the person opens it again with the PIN of their own account. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, BackHandler, Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { StatusBar } from 'expo-status-bar';
import { AppText, Icon } from '../src/components';
import { useA11y } from '../src/a11y/A11yProvider';
import { minTarget, space } from '../src/theme';
import { useT as useProfileT } from '../src/i18n/profile';
import { useT } from '../src/i18n/shell';
import { askSignOut, getSession, setLocked, useSession } from '../src/shell';
import { HospitalSeal } from '../src/hospital/HospitalSeal';
import { UnlockPage } from '../src/signin/UnlockPage';
import { useFrame } from '../src/signin/SignInFrame';
import { showAs, showTime } from '../src/drawn/wire/util';

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return now;
}

/**
 * Staff screen saver (ScreenSaverPhone / ScreenSaverTablet designs). It opens with the person's own account PIN or password, checked by the
 * hospital, or with the device's fingerprint or face. ?next=/... is the page that was asked for while the app was locked.
 */
export default function LockScreen() {
  const router = useRouter();
  const t = useT();
  const g = useProfileT();
  const { next } = useLocalSearchParams<{ next?: string }>();
  const { language, speak, palette, textScale } = useA11y();
  const { expired, signInFirst } = useSession();
  const { tablet, height, short } = useFrame();
  const [awake, setAwake] = useState(false);
  const [bio, setBio] = useState(false);
  const asking = useRef(false);
  const now = useClock();
  const time = showTime(now.toISOString(), language);
  const date = showAs(now, tablet ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'long' }, language);

  const unlock = useCallback(() => {
    setLocked(false);
    AccessibilityInfo.announceForAccessibility(t.unlocked);
    if (next) router.replace(next as never);
    else if (router.canGoBack()) router.back();
    else router.replace('/' as never);
  }, [router, t.unlocked, next]);

  const tryBio = useCallback(async () => {
    if (asking.current) return;
    asking.current = true;
    try {
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: t.bioPrompt, disableDeviceFallback: false });
      // A session that ran out needs the PIN: a fingerprint cannot renew it.
      const s = getSession();
      if (res.success && s.kind === 'staff' && !s.expired && !s.signInFirst) unlock();
    } catch { /* the PIN stays */ } finally { asking.current = false; }
  }, [t.bioPrompt, unlock]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    // Nobody is signed in: there is nothing to open here.
    if (getSession().kind !== 'staff') { setLocked(false); router.replace('/' as never); return () => back.remove(); }
    setLocked(true);
    AccessibilityInfo.announceForAccessibility(t.screenLocked);
    speak(t.screenLocked);
    void (async () => {
      try {
        const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
        setBio(ok);
        if (ok && !getSession().expired && !getSession().signInFirst) void tryBio();
      } catch { setBio(false); }
    })();
    return () => back.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canBio = bio && !expired && !signInFirst;
  const clock = (size: number) => (
    <View accessible accessibilityLabel={`${time}, ${date}`} style={{ alignItems: 'center' }}>
      <AppText color={palette.white} center style={{ fontSize: size * textScale, lineHeight: size * 1.1 * textScale }}>{time}</AppText>
      <AppText color={palette.white} center variant="secondary">{date}</AppText>
    </View>
  );

  if (tablet && !awake) return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${time}, ${date}. ${g.lockedProtect}, ${g.tapUnlock}`} onPress={() => { setAwake(true); if (canBio) void tryBio(); }}
      style={{ flex: 1, backgroundColor: palette.clinicalNavy, alignItems: 'center', justifyContent: 'center', gap: space(4), padding: space(5) }}>
      <StatusBar style="light" />
      <HospitalSeal size={Math.min(360, Math.round(height * 0.4))} white />
      {clock(88)}
      <View style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor: palette.white }}>
        <Icon name="lock" size={18} color={palette.white} />
        <AppText variant="secondary" color={palette.white} style={{ flexShrink: 1 }}>{g.lockedProtect} · {g.tapUnlock}</AppText>
      </View>
    </Pressable>
  );
  return (
    <UnlockPage head={short ? undefined : clock(40)} headHeight={short ? 0 : 68} askSignOut={askSignOut} onBio={canBio ? () => { void tryBio(); } : undefined}
      onIn={unlock}
      onOut={(message) => {
        setLocked(false);
        if (message) Alert.alert(t.signedOut, message); else AccessibilityInfo.announceForAccessibility(t.signedOut);
        router.replace('/' as never);
      }} />
  );
}
