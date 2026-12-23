/**
 * My check-in code (drawing 22, "w-gate-code"). The hospital works the other way round: the gate shows a code that changes, and the
 * signed-in phone scans it. So no code is drawn here: a code on the phone would have to carry something that can be copied.
 */
import React from 'react';
import { useRouter } from 'expo-router';
import { AppText } from '../../../components';
import { useA11y } from '../../../a11y/A11yProvider';
import { Facts, Note } from '../../parts';
import { Card, PageHead, Vb } from '../../ui';
import { useLoad } from '../../useLoad';
import { workday } from '../../wire/shared/work';
import type { Ctx } from '../../wire/types';
import { showDateTime } from '../../wire/util';

export function GateCode({ ctx, title }: { ctx: Ctx; title: string }) {
  const { palette } = useA11y();
  const router = useRouter();
  const fr = ctx.lang === 'fr';
  const day = useLoad(`gate-code:${ctx.lang}`, workday, fr);
  const gate = day.data?.lastGate;
  return (
    <>
      <PageHead icon="qr" title={title} sub={fr ? 'Scannez le code affiché à l’entrée' : 'Scan the code shown at the gate'} />
      <Card>
        <AppText weight="bold" color={palette.nightNavy}>{fr ? 'Pour pointer' : 'To check in or out'}</AppText>
        <AppText color={palette.slate}>{fr ? 'L’entrée affiche un code qui change souvent. Scannez-le avec ce téléphone : votre connexion dit qui vous êtes. Aucun code personnel n’est affiché ici, car une photo pourrait être copiée.' : 'The gate shows a code that changes often. Scan it with this phone: your sign-in says who you are. No personal code is shown here, because a picture of it could be copied.'}</AppText>
        <Vb go icon="qr" label={fr ? 'Scanner le code de l’entrée' : 'Scan the gate code'} onPress={() => router.push('/(staff)/gate-attendance' as never)} />
      </Card>
      {day.error ? <Note tone="bad" text={day.error}><Vb icon="refresh" label={fr ? 'Réessayer' : 'Try again'} onPress={day.reload} /></Note> : null}
      {day.data ? (
        <Card>
          <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy}>{fr ? 'Dernier passage' : 'Last time at the gate'}</AppText>
          {gate ? <Facts facts={[['Came in|Entrée', showDateTime(gate.enteredAt, ctx.lang)], ['Went out|Sortie', showDateTime(gate.exitedAt, ctx.lang)]]} /> : <AppText color={palette.slate}>{fr ? 'Aucun passage enregistré.' : 'No passage recorded.'}</AppText>}
        </Card>
      ) : null}
    </>
  );
}
