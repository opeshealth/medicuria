import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, Image, Pressable, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as LocalAuthentication from 'expo-local-authentication';
import { AppText, Button, Screen } from '../src/components';
import { useA11y } from '../src/a11y/A11yProvider';
import { minTarget, space } from '../src/theme';
import { useT as useG9 } from '../src/i18n/g9';
import { G9_ICONS, Keypad, StrokeIcon, useConsole } from '../src/g9/ui';
import { useT } from '../src/i18n/g1';
import { useBT } from '../src/i18n/blockers';
import { setLocked, signOut } from '../src/shell';
import { checkLockPin, getLockPin, isValidPin, setLockPin } from '../src/security/pin';

function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(t); }, []);
  return now;
}

/**
 * Staff screen saver (ScreenSaverPhone / ScreenSaverTablet designs): navy, seal, clock, unlock with device biometrics or a PIN.
 * ?setup=1&next=/... is used right after sign-in to choose the PIN (entered twice).
 * Five wrong PINs sign the user out.
 */
export default function LockScreen() {
  const router = useRouter();
  const t = useT();
  const bt = useBT();
  const params = useLocalSearchParams<{ setup?: string; next?: string }>();
  const setupMode = params.setup === '1';
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const { textScale, language, speak } = useA11y();
  const g = useG9();
  const c = useConsole();
  const { width, height } = useWindowDimensions();
  const tablet = width >= 768;
  /** Short phones (and split-screen) get a smaller seal, clock and keypad so the PIN buttons stay on screen. */
  const compact = !tablet && height < 780;
  const tiny = !tablet && height < 620;
  const [revealed, setRevealed] = useState(false);
  const now = useClock();
  const [bio, setBio] = useState(false);
  const [savedPin, setSavedPin] = useState<string | null | undefined>(undefined);
  const [pinState, setPin] = useState('');
  const pin = pinState;
  const [error, setError] = useState<string | null>(null);

  const unlock = useCallback(() => {
    setLocked(false);
    AccessibilityInfo.announceForAccessibility(t.unlocked);
    if (params.next) router.replace(params.next as never);
    else if (router.canGoBack()) router.back();
    else router.replace('/' as never);
  }, [router, t.unlocked, params.next]);

  const doSignOut = useCallback(async (message?: string) => {
    await signOut();
    setLocked(false);
    if (message) AccessibilityInfo.announceForAccessibility(message);
    router.replace('/(staff)/sign-in' as never);
  }, [router]);

  const tryBio = useCallback(async () => {
    try {
      const res = await LocalAuthentication.authenticateAsync({ promptMessage: t.bioPrompt, disableDeviceFallback: false });
      if (res.success) unlock();
    } catch { /* fall back to PIN */ }
  }, [t.bioPrompt, unlock]);

  useEffect(() => {
    setLocked(true);
    AccessibilityInfo.announceForAccessibility(t.screenLocked);
    speak(t.screenLocked);
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    getLockPin().then((p) => setSavedPin(setupMode ? null : p));
    if (setupMode) return () => back.remove();
    (async () => {
      try {
        const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
        setBio(ok);
        if (ok) void tryBio();
      } catch { setBio(false); }
    })();
    return () => back.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function fail(msg: string) {
    setPin('');
    setError(msg);
    AccessibilityInfo.announceForAccessibility(msg);
  }

  async function submitPin(value?: string) {
    const pin = value ?? pinState;
    if (!isValidPin(pin)) return;
    if (!savedPin) {
      // New PIN: enter it twice.
      if (firstPin === null) { setFirstPin(pin); setPin(''); AccessibilityInfo.announceForAccessibility(bt.pinAgain); return; }
      if (pin !== firstPin) { setFirstPin(null); fail(bt.pinMismatch); return; }
      await setLockPin(pin);
      unlock();
      return;
    }
    const res = await checkLockPin(pin);
    if (res.ok) unlock();
    else if (res.remaining <= 0) await doSignOut(bt.tooMany);
    else fail(`${t.wrongPin} ${bt.attemptsLeft(res.remaining)}`);
  }
  const pinLabel = savedPin || firstPin === null ? g.enterPin : bt.pinAgain;

  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  const time = now.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
  const date = now.toLocaleDateString(locale, tablet ? { weekday: 'long', day: 'numeric', month: 'long' } : { weekday: 'short', day: 'numeric', month: 'long' });
  // Saved PIN length is known, so the dots match it and the PIN submits itself when complete.
  const pinLen = savedPin ? savedPin.length : Math.max(4, pin.length);
  const showPad = !tablet || revealed || setupMode;
  // Setting a PIN adds a hint, a Save button and a second entry: on a phone the seal shrinks and the clock is hidden so every button fits.
  const setting = showPad && savedPin === null;
  const slim = !tablet && setting;
  const seal = tablet ? (showPad ? 220 : 360) : slim ? 48 : tiny ? 54 : compact ? 72 : 132;
  const clockSize = tablet ? 88 : tiny ? 30 : compact ? 36 : 56;
  const dateSize = tablet ? 20 : tiny ? 12 : compact ? 13 : 16;
  // Keys shrink to the height left after the fixed parts (seal, clock, PIN label, dots, buttons), never below 44 px (touch target).
  const fixed = (tablet ? 0 : (slim ? 48 + 60 : seal + clockSize + 40)) + (setting ? 190 : 120) * Math.min(textScale, 1.3) + 48;
  const fit = Math.floor((height - fixed) / (4 + 3 * 0.19));
  const keySize = tablet ? 72 : Math.max(44, Math.min(tiny ? 44 : compact ? 50 : 60, fit));

  function press(d: string) {
    setError(null);
    const next = (pin + d).slice(0, 6);
    setPin(next);
    if (savedPin && next.length === savedPin.length) void submitPin(next);
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.clinical }}>
      <Screen dark style={{ alignItems: 'center', justifyContent: 'center', gap: 0 }}>
        <Image
          source={require('../assets/medicuria-seal-white.png')}
          style={{ width: seal, height: seal, marginTop: compact ? space(1) : tablet ? 0 : space(4) }}
          resizeMode="contain"
          accessible
          accessibilityLabel="Medicuria"
        />
        {slim ? null : (
          <>
            <AppText color={c.text} center accessibilityLabel={`${time}, ${date}`}
          style={{ marginTop: compact ? 6 : 14, fontSize: clockSize * textScale, lineHeight: clockSize * 1.06 * textScale, fontWeight: '300', letterSpacing: -2 }}>{time}</AppText>
            <AppText color={c.muted} center style={{ marginTop: compact ? 2 : 4, fontSize: dateSize * textScale }}>{date}</AppText>
          </>
        )}

        {showPad && savedPin !== undefined ? (
          <View style={{ marginTop: compact ? 8 : 18, gap: compact ? 6 : 12, alignItems: 'center', width: '100%', maxWidth: 380 }}>
            <AppText weight="semibold" color={c.text} center accessibilityRole="header">{pinLabel}</AppText>
            {!savedPin ? (
              <AppText color={c.muted} center style={{ fontSize: (tiny ? 12 : 13) * Math.min(textScale, 1.2), maxWidth: 360, lineHeight: (tiny ? 16 : 18) * Math.min(textScale, 1.2) }}>{g.pinSetupHint}</AppText>
            ) : null}
            <View accessible accessibilityLabel={g.pinProgress(pin.length, pinLen)} style={{ flexDirection: 'row', gap: compact ? 8 : 14, justifyContent: 'center' }}>
              {Array.from({ length: pinLen }, (_, i) => (
                <View key={i} style={{ width: tiny ? 10 : compact ? 11 : 14, height: tiny ? 10 : compact ? 11 : 14, borderRadius: tiny ? 5 : compact ? 5.5 : 7, backgroundColor: i < pin.length ? c.text : 'transparent', borderWidth: i < pin.length ? 0 : 1.5, borderColor: c.muted }} />
              ))}
            </View>
            {error ? <AppText accessibilityRole="alert" color={c.highContrast ? '#FFFFFF' : '#FECDCA'} center>{error}</AppText> : null}
            <View style={{ marginTop: compact ? 2 : 10 }}>
              <Keypad
                onDigit={press}
                onDelete={() => { setError(null); setPin((p) => p.slice(0, -1)); }}
                onBio={bio && !setupMode ? tryBio : undefined}
                deleteLabel={g.del}
                bioLabel={t.unlockBio}
                size={keySize}
              />
            </View>
            {!savedPin ? (
              <Button label={t.savePin} disabled={!isValidPin(pin)} onPress={submitPin} style={{ alignSelf: 'stretch' }} />
            ) : null}
            <Button label={t.signOut} variant="ghost" onPress={() => doSignOut(t.signedOut)} style={{ alignSelf: 'stretch' }} />
          </View>
        ) : null}

        {!showPad ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${g.lockedProtect}, ${g.tapUnlock}`}
            onPress={() => { setRevealed(true); if (bio) void tryBio(); }}
            style={{ marginTop: space(10), minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 20, borderRadius: 999, backgroundColor: c.highContrast ? '#000000' : 'rgba(4,45,104,0.7)', borderWidth: 1, borderColor: c.imperial }}
          >
            <StrokeIcon d={G9_ICONS.lock} size={18} color={c.body} />
            <AppText variant="secondary" color={c.body} style={{ fontSize: 15 * textScale }}>{g.lockedProtect} · {g.tapUnlock}</AppText>
          </Pressable>
        ) : compact ? null : (
          <AppText variant="secondary" color={c.muted} center style={{ marginTop: space(6) }}>{g.lockedProtect}</AppText>
        )}
      </Screen>
    </View>
  );
}


