/**
 * A drawn form (staff phone drawing): fields, choices and required marks as drawn; Pause and Close in the page
 * controls; leaving with typed values asks keep / pause / discard (also for the device back button). Sending needs
 * the job's service: until it exists the form says "Not connected" and keeps what was typed. Nothing is ever shown
 * as saved when it was not.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AppText, Icon, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { useSession } from '../../../src/shell';
import { space } from '../../../src/theme';
import { DrawnField, deskFor, screenOf, tr } from '../../../src/drawn/spec';
import { fieldIconFor, iconFor } from '../../../src/drawn/icons';
import { Card, NotConnected, PageBar, PageHead, R, Vb } from '../../../src/drawn/ui';
import { useLeaveGuard } from '../../../src/drawn/LeaveGuard';
import { pauseForm, takeResumeValues } from '../../../src/drawn/paused';

const KEYBOARD: Record<string, 'default' | 'numeric' | 'phone-pad' | 'email-address'> = { number: 'numeric', tel: 'phone-pad', email: 'email-address' };
const HINT: Record<string, [string, string]> = { date: ['DD/MM/YYYY', 'JJ/MM/AAAA'], time: ['HH:MM', 'HH:MM'], month: ['MM/YYYY', 'MM/AAAA'] };

export default function DrawnFormPage() {
  const p = useLocalSearchParams<{ screen: string; b: string; row?: string }>();
  const { language, palette, highContrast } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const session = useSession();
  const desk = deskFor(session.role);
  const s = desk ? screenOf(desk, String(p.screen)) : null;
  const btn = s ? (p.row === '1' ? s.rowButtons : s.buttons)[Number(p.b)] : null;
  const form = btn?.form ?? null;
  const href = `/(staff)/desk/form?screen=${encodeURIComponent(String(p.screen))}&b=${encodeURIComponent(String(p.b))}&row=${p.row === '1' ? '1' : '0'}`;
  const [values, setValues] = useState<Record<string, string>>(() => takeResumeValues(href) ?? {});
  const [missing, setMissing] = useState<string[]>([]);
  const [sent, setSent] = useState(false);
  const dirty = useMemo(() => Object.values(values).some((v) => v.trim() !== ''), [values]);
  const title = form ? tr(form.title || btn?.label, language) : '';
  const doPause = async () => { await pauseForm(session.id, { href, title: form?.title || btn?.label || '', values }); };
  const home = () => router.dismissTo('/(staff)/desk' as never);
  const back = () => (router.canGoBack() ? router.back() : home());
  const guard = useLeaveGuard(dirty, doPause);

  if (!form || !s) {
    return (
      <Screen>
        <PageBar onBack={back} onHome={home} />
        <NotConnected reason={fr ? 'ce formulaire n’appartient pas à votre poste' : 'this form is not part of your desk'} />
      </Screen>
    );
  }
  const set = (i: number, v: string) => { setValues((o) => ({ ...o, [i]: v })); setSent(false); };
  const submit = () => {
    const miss = form.fields.map((f, i) => (f.req && f.ty !== 'file' && !(values[i] ?? '').trim() ? tr(f.l, language) : null)).filter((x): x is string => !!x);
    setMissing(miss);
    setSent(miss.length === 0);
  };
  const field = (f: DrawnField, i: number) => {
    const label = tr(f.l, language) + (f.req ? ' *' : '');
    const id = `f${i}`;
    const box = { minHeight: 48, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, borderRadius: R.button, backgroundColor: palette.white, paddingHorizontal: 10, color: palette.nightNavy, fontSize: 16 } as const;
    return (
      <View key={i} style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Icon name={fieldIconFor(f.l)} size={16} color={palette.clinicalNavy} />
          <AppText nativeID={id} weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{label}</AppText>
        </View>
        {f.ty === 'select' && f.o ? (
          <View accessibilityRole="radiogroup" accessibilityLabelledBy={id} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {f.o.map((o, k) => {
              const v = tr(o, 'en'); const on = values[i] === v;
              return (
                <Pressable key={k} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={tr(o, language)} onPress={() => set(i, on ? '' : v)}
                  style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: R.button, borderWidth: 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white }}>
                  <AppText weight={on ? 'semibold' : 'regular'} style={{ fontSize: 15 }} color={on ? palette.techBlue : palette.nightNavy}>{tr(o, language)}</AppText>
                </Pressable>
              );
            })}
          </View>
        ) : f.ty === 'file' ? (
          <NotConnected reason={fr ? 'la photo ou le fichier s’envoie au service du dossier, qui n’existe pas encore' : 'photos and files go to the record service, which does not exist yet'} />
        ) : f.ty === 'checkbox' ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: values[i] === 'yes' }} accessibilityLabel={tr(f.l, language)} onPress={() => set(i, values[i] === 'yes' ? '' : 'yes')}
            style={{ minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: space(2) }}>
            <Icon name={values[i] === 'yes' ? 'checkIn' : 'grid'} size={22} color={palette.techBlue} />
            <AppText color={palette.nightNavy}>{tr(f.l, language)}</AppText>
          </Pressable>
        ) : (
          <TextInput
            accessibilityLabelledBy={id} accessibilityLabel={label}
            value={values[i] ?? ''} onChangeText={(v) => set(i, v)}
            multiline={f.ty === 'textarea'} keyboardType={KEYBOARD[f.ty] ?? 'default'} autoComplete="off"
            placeholder={HINT[f.ty] ? HINT[f.ty][fr ? 1 : 0] : undefined} placeholderTextColor={palette.slate}
            style={[box, f.ty === 'textarea' ? { minHeight: 96, paddingTop: 10, textAlignVertical: 'top' } : null]}
          />
        )}
      </View>
    );
  };

  return (
    <Screen avoidKeyboard>
      <Stack.Screen options={{ title }} />
      {guard.dialog}
      <PageBar onBack={() => guard.ask(back)} onHome={() => guard.ask(home)}
        onPause={async () => { await doPause(); guard.release(); home(); }}
        onClose={() => guard.ask(back)} />
      <PageHead icon={iconFor(s.title)} title={title} sub={tr(s.title, language)} />
      <Card>
        {form.fields.map(field)}
        {missing.length ? (
          <View accessibilityRole="alert" style={{ backgroundColor: palette.dangerBg, borderColor: palette.danger, borderWidth: 1, borderRadius: R.button, padding: space(3) }}>
            <AppText weight="semibold" color={palette.danger}>{(fr ? 'Renseignez : ' : 'Fill in: ') + missing.join(', ')}</AppText>
          </View>
        ) : null}
        {sent ? <NotConnected reason={fr ? 'le service de ce formulaire n’existe pas encore : rien n’a été envoyé, vos saisies sont gardées' : 'this form has no service yet: nothing was sent, what you typed is kept'} /> : null}
        <Vb go label={tr(form.submit || btn?.label, language) || (fr ? 'Envoyer' : 'Send')} icon="tick" onPress={submit} />
      </Card>
    </Screen>
  );
}
