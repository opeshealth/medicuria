/**
 * One drawn page of the staff phone drawing: page controls, head, steps, filters, the page's list (from its service,
 * or "Not connected"), its buttons two per row, the buttons a record offers, and a link to the app's connected screen
 * for the same job when one exists.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AppText, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { useSession } from '../../../src/shell';
import { space } from '../../../src/theme';
import { SPEC, DrawnButton, deskFor, screenOf, tr } from '../../../src/drawn/spec';
import { iconFor } from '../../../src/drawn/icons';
import { ButtonGrid, NotConnected, PageBar, PageHead, Steps, VbProps } from '../../../src/drawn/ui';
import { WORK, useAllowedRoutes } from '../../../src/drawn/links';
import { useOpenDrawn } from '../../../src/drawn/useOpenDrawn';
import { CustomPage, hasCustom } from '../../../src/drawn/custom';
import { Register20Page, isRegister20, reg20Title } from '../../../src/drawn/register20';

export default function DrawnScreenPage() {
  const { screen } = useLocalSearchParams<{ screen: string }>();
  const { language, palette } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const { role } = useSession();
  const desk = deskFor(role);
  const open = useOpenDrawn(desk);
  const allowed = useAllowedRoutes();
  const [tab, setTab] = useState(0);
  const s = desk ? screenOf(desk, String(screen)) : null;
  const home = () => router.dismissTo('/(staff)/desk' as never);
  const back = () => (router.canGoBack() ? router.back() : home());

  if (desk && isRegister20(String(screen))) {
    return (
      <Screen avoidKeyboard>
        <Stack.Screen options={{ title: reg20Title(String(screen), fr ? 'fr' : 'en') }} />
        <PageBar onBack={back} onHome={home} />
        <Register20Page id={String(screen)} />
      </Screen>
    );
  }
  if (!desk || !s) {
    return (
      <Screen>
        <PageBar onBack={back} onHome={home} />
        <NotConnected reason={fr ? 'cette page n’appartient pas à votre poste' : 'this page is not part of your desk'} />
      </Screen>
    );
  }
  const title = tr(s.title, language);
  const toItem = (b: DrawnButton, i: number, row: boolean): VbProps => ({
    label: tr(b.label, language),
    icon: b.form ? iconFor(b.form.title) : b.doc || b.docTitle ? 'records' : iconFor(b.label),
    go: !!b.main, danger: !!b.danger,
    onPress: () => {
      if (b.form) router.push({ pathname: '/(staff)/desk/form', params: { screen: String(screen), b: String(i), row: row ? '1' : '0' } } as never);
      else if (b.doc || b.docTitle) router.push({ pathname: '/(staff)/desk/doc', params: { screen: String(screen), b: String(i), row: row ? '1' : '0' } } as never);
      else if (b.screen && screenOf(desk, b.screen)) open(b.screen);
    },
  });
  const top = s.buttons.map((b, i) => [b, i] as const).filter(([b]) => b.form || b.doc || b.docTitle || (b.screen && screenOf(desk, b.screen)));
  const rowB = s.rowButtons.map((b, i) => [b, i] as const).filter(([b]) => b.form || b.doc || b.docTitle);
  const work = WORK[String(screen)];

  return (
    <Screen avoidKeyboard>
      <Stack.Screen options={{ title }} />
      <PageBar onBack={back} onHome={home} />
      {hasCustom(String(screen)) ? <CustomPage id={String(screen)} title={title} open={open} go={(h) => router.push(h as never)} /> : null}
      {hasCustom(String(screen)) ? null : <PageHead icon={iconFor(s.title)} title={title} sub={tr(s.sub, language) || tr(SPEC.desks[desk].name, language)} />}
      <Steps steps={s.steps.map((x) => tr(x, language))} />
      {s.tabs.length ? (
        <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {s.tabs.map((x, i) => (
            <Pressable key={i} accessibilityRole="tab" accessibilityState={{ selected: tab === i }} onPress={() => setTab(i)}
              style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(4), borderRadius: 999, borderWidth: 1, borderColor: tab === i ? palette.clinicalNavy : palette.silverMist, backgroundColor: tab === i ? palette.clinicalNavy : palette.white }}>
              <AppText weight="semibold" style={{ fontSize: 14 }} color={tab === i ? palette.white : palette.clinicalNavy}>{tr(x, language)}</AppText>
            </Pressable>
          ))}
        </View>
      ) : null}
      {s.listed ? <NotConnected reason={fr ? `la liste « ${title} » n’a pas encore de service` : `the "${title}" list has no service yet`} /> : null}
      {work && allowed(work) ? (
        <ButtonGrid items={[{ label: fr ? 'Ouvrir l’écran de travail' : 'Open the working screen', icon: 'arrowRight', go: true, onPress: () => router.push(work as never) }]} />
      ) : null}
      <ButtonGrid items={top.map(([b, i]) => toItem(b, i, false))} />
      {rowB.length ? (
        <View style={{ gap: space(2) }}>
          <AppText accessibilityRole="header" weight="bold" color={palette.slate} style={{ fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' }}>{fr ? 'Pour un dossier de la liste' : 'For a record in the list'}</AppText>
          <ButtonGrid items={rowB.map(([b, i]) => toItem(b, i, true))} />
        </View>
      ) : null}
    </Screen>
  );
}
