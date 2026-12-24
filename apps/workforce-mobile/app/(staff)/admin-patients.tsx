/** AdminPatients: request a merge of two records of the same person. Both are looked up in the registry and chosen; no code is typed.
 *  Medicuria records the request only; a different person (the identity verifier) approves or rejects it. */
import React, { useEffect, useState } from 'react';
import { useRouter } from 'expo-router';
import { Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { DrawnForm } from '../../src/drawn/DrawnForm';
import { mayUse, useWho } from '../../src/drawn/access';
import { hydratePausedForm, keptForm } from '../../src/drawn/paused';
import { NotYourJob, PageBar } from '../../src/drawn/ui';
import { mergeByChoice } from '../../src/drawn/wire/reception/records';
import { useSession } from '../../src/shell/session';

const HREF = '/(staff)/admin-patients';

export default function AdminPatients() {
  const { language } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const session = useSession();
  const { held } = useWho();
  const userId = session.id == null ? '' : String(session.id);
  const [ready, setReady] = useState(false);
  useEffect(() => { let live = true; void hydratePausedForm(userId || null).finally(() => { if (live) setReady(true); }); return () => { live = false; }; }, [userId]);
  const home = () => router.dismissTo('/(staff)/desk' as never);
  const back = () => (router.canGoBack() ? router.back() : home());

  if (!mayUse(mergeByChoice.needs, held)) return <Screen><PageBar onBack={back} onHome={home} /><NotYourJob /></Screen>;
  if (!ready) return <Screen><StateView kind="loading" /></Screen>;
  return (
    <Screen avoidKeyboard>
      <DrawnForm key={userId} wire={mergeByChoice} fields={mergeByChoice.fields!} title="Request a merge|Demander une fusion" submitLabel="Request a merge|Demander une fusion" sub={fr ? 'Dossiers' : 'Records'}
        ctx={{ desk: session.desk ?? 'admin', userId, lang: fr ? 'fr' : 'en' }} row={null} href={HREF} kept={keptForm(HREF)} onBack={back} onHome={home} />
    </Screen>
  );
}
