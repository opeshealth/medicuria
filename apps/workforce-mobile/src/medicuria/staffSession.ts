/** Opens or renews the signed-in person's session on this phone. */
import { setToken } from '../api/client';
import { setOfflineToken } from '../offline/runtime';
import { getSession, hydrateSession, setDesk, setExpired, setSessionName, setStaffSession, signOut } from '../shell/session';
import { asDesk, suggestDesk } from '../drawn/desks';
import { readKey, writeKey } from '../shell/storage';
import { medicuriaSignIn, SignInError } from './signIn';
import { nativeSignInDeps } from './native';
import { mx } from './gateway';

const LAST_DESK = 'medicuria.lastDesk';
type HrProfile = { employment?: { givenName?: string | null; familyName?: string | null; positionTitle?: string | null } | null };

/** Name and job title from the person's own staff record; the desk they used last, or the one that fits their job, is offered first. */
export async function readMyRecord(): Promise<{ desk: string | null }> {
  const { id } = getSession();
  const e = (await mx.get<HrProfile>('hr', 'hr/me/profile').catch(() => null))?.employment;
  if (getSession().id !== id) return { desk: null };
  const name = [e?.givenName, e?.familyName].filter(Boolean).join(' ');
  if (name) setSessionName(name);
  const [who, last] = ((await readKey(LAST_DESK)) ?? '').split('|');
  return { desk: (who === String(id) ? asDesk(last) : null) ?? suggestDesk(e?.positionTitle) };
}
export function chooseDesk(desk: string) {
  setDesk(desk);
  void writeKey(LAST_DESK, `${getSession().id}|${desk}`);
}

/**
 * Sign-in on the hospital's own page. The same person returning after their session ran out finds the page as they left it
 * ('same'); anyone else gets a clean phone first ('new'), so nothing of the earlier person is left.
 */
export async function openStaffSession(language: 'en' | 'fr'): Promise<'same' | 'new'> {
  const s = await medicuriaSignIn(nativeSignInDeps, { language });
  await hydrateSession();
  const before = getSession();
  const same = before.kind === 'staff' && before.id === s.sub;
  if (!same) await signOut();
  await setToken(s.token);
  await setOfflineToken(s.offlineToken);
  if (same) setExpired(false); else setStaffSession(null, null, s.sub);
  return same ? 'same' : 'new';
}

/** What to say when sign-in did not work; null when the person closed the page themselves. */
export function signInWords(e: unknown, fr: boolean): string | null {
  const code = e instanceof SignInError ? e.code : 'failed';
  if (code === 'cancelled') return null;
  if (code === 'no_mobile_access') return fr ? 'Ce compte n’a pas accès à l’application mobile. Demandez à l’administrateur.' : 'This account has no access to the mobile app. Ask the administrator.';
  if (code === 'issuer_unavailable' || code === 'token_unavailable') return fr ? 'L’hôpital est injoignable. Vérifiez le réseau, puis réessayez.' : 'The hospital cannot be reached. Check the network, then try again.';
  if (code === 'signin_refused') return fr ? 'La connexion a été refusée. Vérifiez votre ID et votre mot de passe ou code PIN.' : 'Sign-in was refused. Check your ID and your password or PIN.';
  if (code === 'not_configured' || code === 'issuer_mismatch' || code === 'issuer_not_secure') return fr ? 'L’application n’est pas réglée pour cet établissement. Prévenez l’informatique.' : 'This app is not set up for this hospital. Tell the IT team.';
  return fr ? 'La connexion n’a pas abouti. Réessayez.' : 'Sign-in did not finish. Try again.';
}
