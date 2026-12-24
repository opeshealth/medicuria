/** The self-service page for a tablet at the entrance. It keeps nobody signed in; leaving it asks for the kiosk PIN. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, BackHandler, Image, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Card, Screen, Watermark } from '../src/components';
import { useA11y } from '../src/a11y/A11yProvider';
import { minTarget, space, type } from '../src/theme';
import { useT } from '../src/i18n/shell';
import { useT as useProfileT } from '../src/i18n/profile';
import { PROFILE_ICONS, StrokeIcon, useConsole } from '../src/profile/ui';
import { useBT } from '../src/i18n/blockers';
import { getToken } from '../src/api/client';
import { signOut } from '../src/shell';
import { VersionLabel } from '../src/release';
import { getKioskPin, isValidPin, setKioskPin } from '../src/security/pin';
import {
  getDeviceToken, getKioskConfig, kioskLookup, kioskTicket, setDeviceToken,
  type KioskConfig, type KioskLookup, type KioskTicket, type KioskVisitType,
} from '../src/kiosk/api';

type Step = 'loading' | 'setup' | 'home' | 'lookup' | 'type' | 'register' | 'ticket' | 'error';

/**
 * Self check-in kiosk on the kiosk device API (/kiosk/config, /kiosk/lookup,
 * /kiosk/tickets). No patient or staff session is ever kept here; leaving the
 * kiosk (button or Android back) needs the staff kiosk PIN.
 */
export default function Kiosk() {
  const router = useRouter();
  const t = useT();
  const bt = useBT();
  const g = useProfileT();
  const c = useConsole();
  const { palette, language, set, haptic, textScale } = useA11y();
  const wide = useWindowDimensions().width >= 768;

  const [step, setStep] = useState<Step>('loading');
  const [config, setConfig] = useState<KioskConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Flow state, reset after every ticket or when idle.
  const [found, setFound] = useState<KioskLookup | null>(null);
  const [vt, setVt] = useState<KioskVisitType | null>(null);
  const [dept, setDept] = useState<string | null>(null);
  const [identifier, setIdentifier] = useState('');
  const [birthYear, setBirthYear] = useState('');
  const [name, setName] = useState('');
  const [gender, setGender] = useState<'male' | 'female' | null>(null);
  const [age, setAge] = useState('');
  const [ticket, setTicket] = useState<KioskTicket | null>(null);
  // Setup and exit.
  const [deviceInput, setDeviceInput] = useState('');
  const [pin1, setPin1] = useState('');
  const [pin2, setPin2] = useState('');
  const [exitOpen, setExitOpen] = useState(false);
  const [exitPin, setExitPin] = useState('');
  const [exitError, setExitError] = useState<string | null>(null);
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);

  const input = [styles.input, { fontSize: type.body * textScale, borderColor: palette.slate, color: palette.nightNavy, backgroundColor: palette.white }];

  const reset = useCallback(() => {
    setFound(null); setVt(null); setDept(null); setIdentifier(''); setBirthYear('');
    setName(''); setGender(null); setAge(''); setTicket(null); setError(null);
    setStep('home');
  }, []);

  const load = useCallback(async () => {
    setStep('loading');
    try {
      if (!(await getDeviceToken()) || !(await getKioskPin())) { setStep('setup'); return; }
      setConfig(await getKioskConfig());
      reset();
    } catch {
      setError(bt.kioskUnavailable);
      setStep('error');
    }
  }, [bt.kioskUnavailable, reset]);

  useEffect(() => {
    // A kiosk never keeps anybody's session (patient or staff).
    (async () => { if (await getToken()) await signOut(); await load(); })();
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setExitOpen(true); return true; });
    return () => { back.remove(); if (idle.current) clearTimeout(idle.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Back to the start after idle_seconds in a flow, or ticket_seconds on the ticket.
  useEffect(() => {
    if (idle.current) clearTimeout(idle.current);
    if (!config || step === 'home' || step === 'setup' || step === 'loading') return;
    const secs = step === 'ticket' ? config.ticket_seconds : config.idle_seconds;
    idle.current = setTimeout(reset, Math.max(10, secs) * 1000);
  }, [step, config, identifier, birthYear, name, age, reset]);

  async function saveSetup() {
    if (!deviceInput.trim() || !isValidPin(pin1)) return;
    if (pin1 !== pin2) { setError(bt.pinMismatch); return; }
    await setDeviceToken(deviceInput.trim());
    await setKioskPin(pin1);
    setDeviceInput(''); setPin1(''); setPin2(''); setError(null);
    await load();
  }

  async function tryExit() {
    const saved = await getKioskPin();
    if (!saved) { setExitError(bt.kioskPinNotSet); return; }
    if (exitPin !== saved) { setExitPin(''); setExitError(bt.kioskPinWrong); AccessibilityInfo.announceForAccessibility(bt.kioskPinWrong); return; }
    setExitOpen(false); setExitPin(''); setExitError(null);
    router.replace('/' as never);
  }

  async function lookup() {
    setBusy(true); setError(null);
    try {
      setFound(await kioskLookup(identifier.trim(), parseInt(birthYear, 10)));
      setStep('type');
    } catch {
      setError(bt.notFound);
      AccessibilityInfo.announceForAccessibility(bt.notFound);
    } finally { setBusy(false); }
  }

  async function issue() {
    if (!vt) return;
    setBusy(true); setError(null);
    try {
      const res = await kioskTicket({
        visit_type: vt.code,
        department_id: dept ?? undefined,
        patient_ref: found?.ref,
        full_name: found ? undefined : name.trim(),
        gender: found ? undefined : gender ?? undefined,
        age: found ? undefined : parseInt(age, 10),
      });
      setTicket(res);
      setStep('ticket');
      haptic('called');
      AccessibilityInfo.announceForAccessibility(`${bt.yourTicket} ${res.ticket.split('').join(' ')}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : bt.kioskUnavailable);
    } finally { setBusy(false); }
  }

  function chooseType(v: KioskVisitType) {
    setVt(v); setDept(v.departments.length === 1 ? v.departments[0].id : null);
  }

  const tile = (key: string, label: string, hint: string, icon: string, onPress: () => void) => (
    <Pressable
      key={key}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      onPress={() => { haptic('tap'); onPress(); }}
      style={({ pressed }) => ({
        flex: wide ? 1 : undefined, minWidth: 0, minHeight: wide ? 320 : 180, borderRadius: 28, padding: 28, justifyContent: 'space-between', gap: space(5),
        backgroundColor: pressed ? palette.techBlue : c.highContrast ? '#000000' : palette.imperial, borderWidth: 1.5, borderColor: c.highContrast ? '#FFFFFF' : palette.imperial,
      })}
    >
      <View style={{ width: 84, height: 84, alignItems: 'flex-start', justifyContent: 'center' }}>
        <StrokeIcon d={icon} size={50} strokeWidth={1.8} color={c.text} />
      </View>
      <View style={{ gap: 8 }}>
        <AppText weight="bold" color={c.text} style={{ fontSize: 30 * textScale, lineHeight: 36 * textScale }}>{label}</AppText>
        <AppText color={c.body} style={{ fontSize: 18 * textScale, lineHeight: 25 * textScale }}>{hint}</AppText>
      </View>
    </Pressable>
  );

  const typeChooser = config ? (
    <Card>
      <View style={{ gap: space(2) }} accessibilityRole="radiogroup">
        {config.visit_types.map((v) => (
          <Button key={v.code} label={v.name} variant={vt?.code === v.code ? 'primary' : 'secondary'} accessibilityState={{ selected: vt?.code === v.code }} onPress={() => chooseType(v)} />
        ))}
      </View>
      {vt && vt.departments.length > 1 && (
        <View style={{ gap: space(2) }} accessibilityRole="radiogroup">
          {vt.departments.map((d) => (
            <Button key={d.id} label={d.name} variant={dept === d.id ? 'primary' : 'secondary'} accessibilityState={{ selected: dept === d.id }} onPress={() => setDept(d.id)} />
          ))}
        </View>
      )}
    </Card>
  ) : null;
  const typeReady = !!vt && (vt.departments.length <= 1 || !!dept);

  return (
    <View style={{ flex: 1 }}>
      <Screen dark avoidKeyboard style={{ gap: space(6), paddingHorizontal: wide ? 48 : space(5), paddingVertical: wide ? 40 : space(5) }}>
        <Watermark size={wide ? 560 : 280} offset={0.1} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18, flexWrap: 'wrap' }}>
          <Image source={require('../assets/medicuria-seal-white.png')} style={{ width: 72, height: 72 }} resizeMode="contain" accessible accessibilityLabel="Medicuria" />
          <View style={{ flex: 1, minWidth: 200 }}>
            <AppText weight="semibold" color={c.muted}>{config?.device.name ? `${config.device.name} · ${g.welcome}` : g.welcome}</AppText>
            <AppText accessibilityRole="header" weight="bold" color={c.text} style={{ marginTop: 4, fontSize: (wide ? 40 : 30) * textScale, lineHeight: (wide ? 46 : 36) * textScale, letterSpacing: -0.6 }}>{g.checkInHere}</AppText>
          </View>
          <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: c.night, borderWidth: c.highContrast ? 1 : 0, borderColor: '#FFFFFF' }}>
            {(['en', 'fr'] as const).map((l) => {
              const on = language === l;
              return (
                <Pressable key={l} accessibilityRole="radio" accessibilityState={{ checked: on, selected: on }} accessibilityLabel={l === 'en' ? 'English' : 'Français'}
                  onPress={() => set({ language: l })}
                  style={{ height: 52, minWidth: minTarget, paddingHorizontal: 22, borderRadius: 10, justifyContent: 'center', backgroundColor: on ? (c.highContrast ? '#FFFFFF' : palette.imperial) : 'transparent' }}>
                  <AppText weight="semibold" color={on ? (c.highContrast ? '#000000' : palette.glacier) : c.muted} style={{ fontSize: 18 * textScale }}>{l === 'en' ? 'English' : 'Français'}</AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        {step === 'loading' && <AppText center color={c.text}>…</AppText>}

        {step === 'setup' && (
          <Card>
            <AppText variant="headline" accessibilityRole="header">{bt.kioskSetup}</AppText>
            <AppText nativeID="lbl-dev">{bt.deviceToken}</AppText>
            <TextInput style={input} value={deviceInput} onChangeText={setDeviceInput} autoCapitalize="none" secureTextEntry accessibilityLabelledBy="lbl-dev" accessibilityLabel={bt.deviceTokenLabel} />
            <AppText nativeID="lbl-p1">{bt.staffPin} ({bt.pinDigits})</AppText>
            <TextInput style={input} value={pin1} onChangeText={(v) => setPin1(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" secureTextEntry accessibilityLabelledBy="lbl-p1" accessibilityLabel={bt.staffPin} />
            <AppText nativeID="lbl-p2">{bt.pinAgain}</AppText>
            <TextInput style={input} value={pin2} onChangeText={(v) => setPin2(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" secureTextEntry accessibilityLabelledBy="lbl-p2" accessibilityLabel={bt.pinAgain} />
            <Button label={bt.save} disabled={!deviceInput.trim() || !isValidPin(pin1) || pin2.length < 4} onPress={saveSetup} />
            <VersionLabel />
          </Card>
        )}

        {step === 'error' && (
          <Card>
            <AppText accessibilityRole="alert">{error}</AppText>
            <Button label={bt.checkAgain} variant="secondary" onPress={load} />
          </Card>
        )}

        {step === 'home' && (
          <View style={{ flexDirection: wide ? 'row' : 'column', gap: 20, flexGrow: 1 }}>
            {tile('visit', g.newVisitTitle, g.newVisitBody, PROFILE_ICONS.plus, () => { setFound(null); setStep('register'); })}
            {tile('appt', g.apptTitle, g.apptBody, PROFILE_ICONS.calendar, () => setStep('lookup'))}
          </View>
        )}

        {step === 'lookup' && (
          <Card>
            <AppText variant="headline" accessibilityRole="header">{t.appointment}</AppText>
            <AppText nativeID="lbl-id">{bt.phoneOrCard}</AppText>
            <TextInput style={input} value={identifier} onChangeText={setIdentifier} autoCapitalize="characters" accessibilityLabelledBy="lbl-id" accessibilityLabel={bt.phoneOrCard} />
            <AppText nativeID="lbl-yob">{bt.yearOfBirth}</AppText>
            <TextInput style={input} value={birthYear} onChangeText={(v) => setBirthYear(v.replace(/\D/g, '').slice(0, 4))} keyboardType="number-pad" accessibilityLabelledBy="lbl-yob" accessibilityLabel={bt.yearOfBirth} />
            {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
            <Button label={bt.find} loading={busy} disabled={busy || identifier.trim().length < 4 || birthYear.length !== 4} onPress={lookup} />
            <Button label={bt.cancel} variant="secondary" onPress={reset} />
          </Card>
        )}

        {step === 'type' && (
          <>
            {found && <AppText variant="headline" center color={c.text}>{found.greeting}</AppText>}
            {typeChooser}
            {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
            <Button label={bt.getTicket} loading={busy} disabled={busy || !typeReady} onPress={issue} />
            <Button label={bt.cancel} variant="secondary" onPress={reset} />
          </>
        )}

        {step === 'register' && (
          <>
            {typeChooser}
            <Card>
              <AppText nativeID="lbl-name">{bt.fullName}</AppText>
              <TextInput style={input} value={name} onChangeText={setName} accessibilityLabelledBy="lbl-name" accessibilityLabel={bt.fullName} />
              <View style={{ flexDirection: 'row', gap: space(2) }} accessibilityRole="radiogroup">
                {(['female', 'male'] as const).map((g) => (
                  <Button key={g} label={g === 'female' ? bt.female : bt.male} variant={gender === g ? 'primary' : 'secondary'} accessibilityState={{ selected: gender === g }} onPress={() => setGender(g)} />
                ))}
              </View>
              <AppText nativeID="lbl-age">{bt.ageYears}</AppText>
              <TextInput style={input} value={age} onChangeText={(v) => setAge(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" accessibilityLabelledBy="lbl-age" accessibilityLabel={bt.ageYears} />
            </Card>
            {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
            <Button label={bt.getTicket} loading={busy} disabled={busy || !typeReady || name.trim().length < 2 || !gender || age === ''} onPress={issue} />
            <Button label={bt.cancel} variant="secondary" onPress={reset} />
          </>
        )}

        {step === 'ticket' && ticket && (
          <Card accessibilityRole="summary">
            <AppText variant="headline" center>{bt.ticketCreated}</AppText>
            <AppText variant="display" center style={{ fontSize: 64 * textScale, lineHeight: 72 * textScale }} accessibilityLabel={`${bt.yourTicket} ${ticket.ticket.split('').join(' ')}`}>{ticket.ticket}</AppText>
            {ticket.department ? <AppText center>{ticket.department}</AppText> : null}
            <Button label={bt.newVisitDone} onPress={reset} />
          </Card>
        )}

        <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 18, paddingHorizontal: 22, borderRadius: 20, backgroundColor: palette.dangerBg, borderWidth: c.highContrast ? 2 : 0, borderColor: palette.danger }}>
          <StrokeIcon d={PROFILE_ICONS.pulse} size={30} color={palette.danger} />
          <AppText weight="semibold" color={palette.danger} style={{ flex: 1, fontSize: (wide ? 20 : 17) * textScale, lineHeight: (wide ? 28 : 24) * textScale }}>{g.kioskEmergency}</AppText>
        </View>

        {exitOpen ? (
          <Card>
            <AppText nativeID="lbl-exit">{bt.staffPin}</AppText>
            <TextInput style={input} value={exitPin} onChangeText={(v) => { setExitError(null); setExitPin(v.replace(/\D/g, '').slice(0, 6)); }} onSubmitEditing={tryExit} keyboardType="number-pad" secureTextEntry accessibilityLabelledBy="lbl-exit" accessibilityLabel={bt.staffPin} accessibilityHint={bt.staffPinHint} />
            {exitError ? <AppText accessibilityRole="alert" color={palette.danger}>{exitError}</AppText> : null}
            <Button label={bt.exitConfirm} variant="danger" disabled={exitPin.length < 4} onPress={tryExit} />
            <Button label={bt.cancel} variant="secondary" onPress={() => { setExitOpen(false); setExitPin(''); setExitError(null); }} />
          </Card>
        ) : step !== 'setup' ? (
          <Button label={t.exitKiosk} variant="ghost" accessibilityHint={bt.staffPinHint} onPress={() => setExitOpen(true)} />
        ) : (
          <Button label={t.exitKiosk} variant="ghost" onPress={() => router.replace('/' as never)} />
        )}
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: minTarget, borderWidth: 2, borderRadius: 8, paddingHorizontal: space(3) },
});
