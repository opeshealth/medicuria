/**
 * The card that shows sign-in and device state on the phone, with the next step. Used by both phone apps; the state comes from the
 * controller.
 */
import React, { useSyncExternalStore } from 'react';
import { MobileController } from '../src/controller.ts';
import { dict } from '../src/i18n.ts';
import type { Locale } from '../src/i18n.ts';
import { Btn, Card, Note, P, Row } from './kit';

export function useSnapshot(c: MobileController) { return useSyncExternalStore(cb => c.subscribe(cb), () => c.snapshot()); }

/** Sign-in and device-enrollment state. Rendered inside the locked shell until the session is READY, and at the top of the signed-in home. */
export function SessionCard({ controller, locale }: { controller: MobileController; locale: Locale }) {
 const t = dict[locale], s = useSnapshot(controller);
 const busy = s.status === 'SIGNING_IN' || s.status === 'ENROLLING';
 const signedIn = s.userId !== null;
 return <Card>
  <P>{s.error === 'offline_not_used' ? t.signedInPortal : t.status[s.status]}</P>
  {/* Only for a synthetic (or unmarked) stack: EXPO_PUBLIC_MEDICURIA_SYNTHETIC_STACK=false hides it on a live build (audit PM-02). */}
  {controller.synthetic() ? <Note>{t.syntheticOnly}</Note> : null}
  {s.error && s.error !== 'offline_not_used' ? <Note alert>{t.errors[s.error] ?? t.errorOther + ': ' + s.error}</Note> : null}
  {s.deviceId ? <Row label={t.deviceId} value={s.deviceId} /> : null}
  {s.verificationCode ? <><Row label={t.codeLabel} value={s.verificationCode} />{s.codeExpiresAt ? <Row label={t.codeExpires} value={new Date(s.codeExpiresAt).toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB')} /> : null}<Note>{t.codeHelp}</Note></> : s.status === 'AWAITING_VERIFICATION' ? <Note>{t.codeGone}</Note> : null}
  {(s.status === 'SIGNED_OUT') ? <Btn label={t.signIn} onPress={() => { void controller.signIn(); }} /> : null}
  {(s.status === 'AWAITING_VERIFICATION' || (s.status === 'NOT_ENROLLED' && s.error !== 'offline_not_entitled' && s.error !== 'offline_not_used')) ? <Btn label={t.checkActivation} disabled={busy} onPress={() => { void controller.enroll(); }} /> : null}
  {signedIn ? <Btn secondary label={t.signOut} disabled={busy} onPress={() => { void controller.signOut(); }} /> : null}
 </Card>;
}
