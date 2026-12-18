/** A drawn document (print preview first, then the phone view), opened from a drawn page's button. */
import React from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { useSession } from '../../../src/shell';
import { SPEC, deskFor, screenOf, tr } from '../../../src/drawn/spec';
import { DocumentViewer } from '../../../src/drawn/DocumentViewer';
import { NotConnected, PageBar, PageHead } from '../../../src/drawn/ui';

export default function DrawnDocPage() {
  const p = useLocalSearchParams<{ screen: string; b: string; row?: string }>();
  const { language } = useA11y();
  const router = useRouter();
  const { role } = useSession();
  const desk = deskFor(role);
  const s = desk ? screenOf(desk, String(p.screen)) : null;
  const btn = s ? (p.row === '1' ? s.rowButtons : s.buttons)[Number(p.b)] : null;
  const doc = btn?.doc ? SPEC.docs[btn.doc] ?? null : null;
  const title = tr(doc?.title ?? btn?.docTitle ?? btn?.label, language);
  const home = () => router.dismissTo('/(staff)/desk' as never);
  const back = () => (router.canGoBack() ? router.back() : home());
  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <PageBar onBack={back} onHome={home} />
      {btn ? (
        <>
          <PageHead icon="records" title={title} sub={tr(s?.title, language)} />
          <DocumentViewer doc={doc} title={title} />
        </>
      ) : <NotConnected reason={language === 'fr' ? 'ce document n’appartient pas à votre poste' : 'this document is not part of your desk'} />}
    </Screen>
  );
}
