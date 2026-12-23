/**
 * Keeps a tablet at the kiosk page. Staff choose a kiosk PIN before the public can use it; without that PIN nobody leaves the page
 * (Android back included). The page itself shows no list and no name.
 */
import React, { useEffect, useState } from 'react';
import { BackHandler, TextInput, View } from 'react-native';
import { useIsFocused, useRouter } from 'expo-router';
import { AppText, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { getKioskPin, isValidPin, setKioskPin } from '../security/pin';
import { getSession, setDesk } from '../shell/session';
import { jobOf } from '../medicuria/jobs';
import { minTarget } from '../theme';
import { Note } from './parts';
import { ButtonGrid, Card, R } from './ui';

const MAX_TRIES = 5, WAIT_MS = 60_000;

export function KioskGuard({ children }: { children: React.ReactNode }) {
  const { language, palette, textScale } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const focused = useIsFocused();
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [pin, setPin] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [until, setUntil] = useState(0);
  useEffect(() => { void getKioskPin().then(setSaved); }, []);
  useEffect(() => {
    if (!focused) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => { setOpen(true); return true; });
    return () => back.remove();
  }, [focused]);

  const leave = () => { setDesk(jobOf(getSession().job)?.desk ?? null); router.replace('/(staff)/desk' as never); };
  const tryLeave = () => {
    if (Date.now() < until) { setErr(fr ? 'Trop d’essais. Attendez une minute.' : 'Too many tries. Wait one minute.'); return; }
    if (pin === saved) { leave(); return; }
    setPin(''); setErr(fr ? 'Ce code n’est pas le bon.' : 'That PIN is not right.');
    if (tries + 1 >= MAX_TRIES) { setTries(0); setUntil(Date.now() + WAIT_MS); } else setTries(tries + 1);
  };
  const start = () => {
    if (!isValidPin(pin)) { setErr(fr ? 'Le code doit avoir 4 à 6 chiffres.' : 'The PIN must have 4 to 6 digits.'); return; }
    if (pin !== again) { setErr(fr ? 'Les deux codes sont différents.' : 'The two PINs are different.'); return; }
    void setKioskPin(pin).then(() => { setSaved(pin); setPin(''); setAgain(''); setErr(null); });
  };
  const box = (label: string, v: string, on: (v: string) => void) => (
    <View style={{ gap: 4 }}>
      <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{label}</AppText>
      <TextInput accessibilityLabel={label} value={v} onChangeText={(x) => { setErr(null); on(x.replace(/\D/g, '').slice(0, 6)); }} keyboardType="number-pad" secureTextEntry autoComplete="off"
        style={{ minHeight: minTarget, paddingHorizontal: 10, fontSize: 16 * textScale, color: palette.nightNavy, backgroundColor: palette.white, borderWidth: 1, borderRadius: R.field, borderColor: palette.silverMist }} />
    </View>
  );

  if (saved === undefined) return <StateView kind="loading" />;
  if (!saved) return (
    <Card>
      <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 20 }} color={palette.nightNavy}>{fr ? 'Mettre cette tablette à disposition du public' : 'Put this tablet out for the public'}</AppText>
      <AppText color={palette.slate}>{fr ? 'Choisissez un code. Il sera demandé pour quitter la borne.' : 'Choose a PIN. It is asked for to leave the kiosk.'}</AppText>
      {box(fr ? 'Code de la borne' : 'Kiosk PIN', pin, setPin)}
      {box(fr ? 'Code de la borne, encore' : 'Kiosk PIN again', again, setAgain)}
      {err ? <Note tone="bad" text={err} /> : null}
      <ButtonGrid items={[{ label: fr ? 'Ouvrir la borne' : 'Open the kiosk', icon: 'tick', go: true, onPress: start }, { label: fr ? 'Retour' : 'Back', icon: 'back', onPress: leave }]} />
    </Card>
  );
  return (
    <>
      {children}
      {open ? (
        <Card>
          <AppText weight="bold" color={palette.nightNavy}>{fr ? 'Quitter la borne' : 'Leave the kiosk'}</AppText>
          {box(fr ? 'Code de la borne' : 'Kiosk PIN', pin, setPin)}
          {err ? <Note tone="bad" text={err} /> : null}
          <ButtonGrid items={[{ label: fr ? 'Quitter' : 'Leave', icon: 'logout', go: true, onPress: tryLeave }, { label: fr ? 'Annuler' : 'Cancel', icon: 'close', onPress: () => { setOpen(false); setPin(''); setErr(null); } }]} />
        </Card>
      ) : <ButtonGrid items={[{ label: fr ? 'Personnel' : 'Staff', icon: 'lock', onPress: () => setOpen(true) }]} />}
    </>
  );
}
