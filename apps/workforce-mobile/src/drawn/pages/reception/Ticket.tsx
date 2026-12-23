/** The kiosk's own page (drawing 22, kiosk "Get my ticket"): big worded choices for the public, one thing at a time. No list and no name is shown. */
import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../../components';
import { useA11y } from '../../../a11y/A11yProvider';
import { space } from '../../../theme';
import { useLayout } from '../../layout';
import { Note } from '../../parts';
import { ButtonGrid, Card, PageHead, Steps, Vb } from '../../ui';
import type { Ctx } from '../../wire/types';

export function Ticket({ ctx, title }: { ctx: Ctx; title: string }) {
  const { palette, set } = useA11y();
  const { wide } = useLayout();
  const router = useRouter();
  const fr = ctx.lang === 'fr';
  // Each choice is a form of this page (wire/reception/kiosk.ts), found by its drawn English label.
  const form = (a: string) => () => router.push({ pathname: '/(staff)/desk/form', params: { screen: 'ticket', a, of: 'page' } } as never);
  const choices = (
    <Card style={wide ? { flex: 1 } : undefined}>
      <AppText weight="bold" color={palette.nightNavy} style={{ fontSize: 18 }}>{fr ? 'Que voulez-vous faire ?' : 'What would you like to do?'}</AppText>
      <Vb go icon="calendar" label={fr ? 'J’ai un rendez-vous' : 'I have an appointment'} onPress={form('I have an appointment')} />
      <Vb go icon="checkIn" label={fr ? 'Prendre mon ticket' : 'Get my ticket'} onPress={form('Get my ticket')} />
      <ButtonGrid items={[
        { label: fr ? 'Je suis nouveau' : 'I am new', icon: 'plus', onPress: form('I am new') },
        { label: fr ? 'Où en est mon tour ?' : 'Where am I in the line?', icon: 'users', onPress: form('Where am I in the line?') },
      ]} />
    </Card>
  );
  const help = (
    <View style={{ gap: space(4), ...(wide ? { flex: 1 } : {}) }}>
      <Note tone="bad" text={fr ? 'Urgence ? Prévenez l’agent le plus proche, ou allez directement aux Urgences. Cette tablette ne peut pas appeler à l’aide.' : 'Urgent? Tell the nearest member of staff, or go straight to Emergency. This tablet cannot call for help.'} />
      <Vb icon="language" label={fr ? 'English' : 'Français'} onPress={() => set({ language: fr ? 'en' : 'fr' })} />
      <Note tone="info" text={fr ? 'Pour payer, allez à la caisse avec votre ticket.' : 'To pay, go to the cashier with your ticket.'} />
    </View>
  );
  return (
    <>
      <PageHead icon="card" title={title} sub={fr ? 'Bienvenue' : 'Welcome'} />
      <Steps steps={fr ? ['1. Identifier', '2. Service', '3. Ticket'] : ['1. Identify', '2. Service', '3. Ticket']} />
      {wide ? <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-start' }}>{choices}{help}</View> : <>{choices}{help}</>}
    </>
  );
}
