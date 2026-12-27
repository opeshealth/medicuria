/**
 * One drawn page of the staff phone drawing: page controls, head, steps, then the page's own layout (custom or wired)
 * or its list, record and buttons (ScreenBody). Lists and sends go to the hospital's services through src/drawn/wire.
 */
import React, { useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../../../src/components';
import { screenOf, tr } from '../../../src/drawn/spec';
import { Credit, NotConnected, NotYourJob, PageBar } from '../../../src/drawn/ui';
import { WORK, useAllowedRoutes } from '../../../src/drawn/links';
import { useOpenDrawn } from '../../../src/drawn/useOpenDrawn';
import { Register20Page, isRegister20, reg20Title } from '../../../src/drawn/register20';
import { ScreenBody } from '../../../src/drawn/ScreenBody';
import { KioskGuard } from '../../../src/drawn/KioskGuard';
import { pageAllowed, switchedOff, useWho } from '../../../src/drawn/access';
import { useCtx } from '../../../src/drawn/useCtx';
import { wireOf } from '../../../src/drawn/wire';
import { useA11y } from '../../../src/a11y/A11yProvider';

export default function DrawnScreenPage() {
  const id = String(useLocalSearchParams<{ screen: string }>().screen);
  const fr = useA11y().language === 'fr';
  const router = useRouter();
  // The drawing's top bar stays empty until the page's own title has gone under it.
  const [under, setUnder] = useState(false);
  const ctx = useCtx();
  const open = useOpenDrawn(ctx?.desk ?? null);
  const allowed = useAllowedRoutes();
  const { held } = useWho();
  const s = ctx ? screenOf(ctx.desk, id) : null;
  const home = () => router.dismissTo('/(staff)/desk' as never);
  const back = () => (router.canGoBack() ? router.back() : home());
  const bar = <PageBar onBack={back} onHome={home} />;

  if (ctx && !pageAllowed(ctx.desk, id, held)) return <Screen><Stack.Screen options={{ title: '' }} />{bar}<NotYourJob off={switchedOff(ctx.desk, id)} /></Screen>;
  if (ctx && isRegister20(id)) {
    return <Screen avoidKeyboard><Stack.Screen options={{ title: reg20Title(id, ctx.lang) }} />{bar}<Register20Page id={id} /></Screen>;
  }
  if (!ctx || !s) return <Screen>{bar}<NotConnected reason={fr ? 'cette page n’appartient pas à votre poste' : 'this page is not part of your desk'} /></Screen>;

  const title = tr(s.title, ctx.lang);
  const wire = wireOf(ctx.desk, id);
  const work = WORK[id] && allowed(WORK[id])
    ? { label: fr ? 'Page complète' : 'Full page', say: fr ? 'Ouvrir l’écran de travail' : 'Open the working screen', icon: 'arrowRight' as const, onPress: () => router.push(WORK[id] as never) } : null;
  const Page = wire?.page;
  // The public stands in front of this one: no header, no way back without the kiosk PIN.
  if (Page && ctx.desk === 'kiosk') return <Screen avoidKeyboard><Stack.Screen options={{ title, headerShown: false }} /><KioskGuard><Page ctx={ctx} title={title} /></KioskGuard></Screen>;
  return (
    <Screen avoidKeyboard onScrollY={Page ? undefined : (y) => setUnder(y > 90)}>
      <Stack.Screen options={{ title: Page || under ? title : '' }} />
      {bar}
      {Page ? <Page ctx={ctx} title={title} /> : (
        <>
          <ScreenBody key={`${ctx.desk}:${id}`} ctx={ctx} screen={id} spec={s} title={title} openPage={open} work={work} />
          <Credit />
        </>
      )}
    </Screen>
  );
}
