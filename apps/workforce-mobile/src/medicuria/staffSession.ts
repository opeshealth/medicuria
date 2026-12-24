/** Opens or renews the signed-in person's session on this phone. */
import { setToken } from '../api/client';
import { setOfflineToken } from '../offline/runtime';
import { getSession, hydrateSession, setExpired, setSessionName, setStaffSession, signOut } from '../shell/session';
import { suggestDesk } from '../drawn/desks';
import { clearWrongTries, countWrongTry, saveSignInName } from '../security/pin';
import { jobOf } from './jobs';
import { readPass, writePass } from './reviewerPass';
import { endPass, keepRole } from './switchRole';
import { medicuriaSignIn, SignInError, type SignedIn } from './signIn';
import { nativeHereDeps, nativeSignInDeps } from './native';
import { changePinHere as walkChangePin, signInHere as walkSignIn, type Here, type Method, type NewSecrets, type PinChange, type SetUp } from './signInHere';
import { mx } from './gateway';

type HrProfile = { employment?: { givenName?: string | null; familyName?: string | null; positionTitle?: string | null } | null };

/** Name and job title from the person's own staff record, and the desk that fits that title (for a job the app does not know). */
export async function readMyRecord(): Promise<{ desk: string | null }> {
  const { id } = getSession();
  const e = (await mx.get<HrProfile>('hr', 'hr/me/profile').catch(() => null))?.employment;
  if (getSession().id !== id) return { desk: null };
  const name = [e?.givenName, e?.familyName].filter(Boolean).join(' ');
  if (name) setSessionName(name);
  return { desk: suggestDesk(e?.positionTitle) };
}

/**
 * Sign-in on the hospital's own page. The same person returning after their session ran out finds the page as they left it
 * ('same'); anyone else gets a clean phone first ('new'), so nothing of the earlier person is left.
 */
export async function openStaffSession(language: 'en' | 'fr'): Promise<'same' | 'new'> {
  return keepSession(await medicuriaSignIn(nativeSignInDeps, { language }));
}

type Keep = (s: SignedIn, clean?: boolean) => Promise<'same' | 'new'>;
/** The person of this phone: a reviewer is the same person whichever job is open. */
const isSame = (s: SignedIn) => { const b = getSession(); return b.kind === 'staff' && b.id != null && (b.owner?.id ?? String(b.id)) === s.sub; };
const ownerOf = (s: SignedIn) => (s.pass && s.job ? { id: s.sub, job: s.job } : null);

const keepSession: Keep = async (s, clean) => {
  await hydrateSession();
  if (!clean && isSame(s)) return renew(s);
  // `clean`: the same person's new sign-in goes on, with the pass it has by now; only the open job is left.
  const pass = clean ? await readPass() : s.pass;
  await signOut(clean ? { switching: true } : undefined);
  await setToken(s.token);
  await setOfflineToken(s.offlineToken);
  await writePass(pass);
  setStaffSession(jobOf(s.job)?.desk ?? null, null, s.sub, s.job, ownerOf(s));
  return 'new';
};
/** The same person again: a fresh session, and the job as the hospital says it now. The page, the name and a chosen desk stay. */
const renew: Keep = async (s) => {
  const before = getSession(), left = await readPass();
  await writePass(s.pass);
  // The sign-in before this one is over.
  if (left !== s.pass) void endPass(left);
  // The reviewer's own PIN, with another job open: that job goes on. When the hospital does not open it again, they are back in their own account.
  if (before.owner && String(before.id) !== s.sub) {
    if (s.pass && await keepRole()) {
      await clearWrongTries();
      setStaffSession(before.desk, before.name, before.id, before.job, before.owner);
      return 'same';
    }
    return keepSession(s, true);
  }
  await setToken(s.token);
  await setOfflineToken(s.offlineToken);
  await clearWrongTries();
  setStaffSession(s.job && s.job !== before.job ? jobOf(s.job)?.desk ?? null : before.desk, before.name, before.id, s.job, ownerOf(s));
  setExpired(false);
  return 'same';
};
/** Unlocking: only the person the phone is locked for. Somebody else's sign-in is dropped and changes nothing. */
const keepSame: Keep = async (s) => {
  if (getSession().kind !== 'staff') throw new SignInError('cancelled');
  if (!isSame(s)) throw new SignInError('other_person');
  return renew(s);
};

export type { SetUp } from './signInHere';
export type HereResult = { step: 'done'; who: 'same' | 'new' } | SetUp;
/** The first sign-in that waits for a new password and PIN. Memory only: it ends with the app, and with the next attempt. */
let waiting: { next: (v: NewSecrets) => Promise<Here>; keep: Keep } | null = null;
async function settle(h: Here, keep: Keep): Promise<HereResult> {
  if (h.step === 'signedIn') { waiting = null; return { step: 'done', who: await keep(h.value) }; }
  waiting = { next: h.next, keep };
  return { step: h.step, pinLength: h.pinLength, errors: h.errors };
}
type Typed = { staffId: string; secret: string; method: Method; language: 'en' | 'fr' };
/** Keeps the staff ID or e-mail for the lock page once the hospital has accepted it; never the PIN or the password. */
const withName = (keep: Keep, typed: string): Keep => async (s) => { const who = await keep(s); await saveSignInName(s.sub, typed); return who; };

/** Sign-in with the form in the app: staff ID or e-mail, with PIN or password. */
export async function signInHere(i: Typed): Promise<HereResult> {
  waiting = null;
  return settle(await walkSignIn(nativeHereDeps, i), withName(keepSession, i.staffId));
}
/** The new password and PIN of a first sign-in, or the new PIN after a reset. */
export async function continueSetUp(v: NewSecrets): Promise<HereResult> {
  if (!waiting) throw new SignInError('expired');
  const { next, keep } = waiting;
  return settle(await next(v), keep);
}
/** The lock page: the same sign-in, accepted only for the person already on this phone. */
export async function unlockHere(i: Typed): Promise<HereResult> {
  waiting = null;
  return settle(await walkSignIn(nativeHereDeps, i), withName(keepSame, i.staffId));
}
/** The same on the hospital's web page, for somebody who forgot the PIN. */
export async function unlockOnWebPage(language: 'en' | 'fr'): Promise<HereResult> {
  waiting = null;
  return { step: 'done', who: await keepSame(await medicuriaSignIn(nativeSignInDeps, { language })) };
}

export type Unlocked = { kind: 'in' } | { kind: 'setUp'; setUp: SetUp } | { kind: 'wrong'; left: number } | { kind: 'out' } | { kind: 'failed'; error: unknown };
/** One try at the lock page. Only a refusal by the hospital counts as a wrong try; too many of them sign the person out. */
export async function tryUnlock(work: () => Promise<HereResult>): Promise<Unlocked> {
  try {
    const r = await work();
    return r.step === 'done' ? { kind: 'in' } : { kind: 'setUp', setUp: r };
  } catch (error) {
    if (!(error instanceof SignInError) || error.code !== 'signin_refused') return { kind: 'failed', error };
    const left = await countWrongTry();
    if (left > 0) return { kind: 'wrong', left };
    await signOut();
    return { kind: 'out' };
  }
}
/** Said at the lock page: without the hospital a PIN cannot be checked, and that is not a wrong PIN. */
export function unlockWords(e: unknown, fr: boolean): string | null {
  const code = e instanceof SignInError ? e.code : 'failed';
  if (code === 'issuer_unavailable' || code === 'token_unavailable') return fr ? 'Pas de réseau : votre code ne peut pas être vérifié maintenant. Réessayez, ou déconnectez-vous.' : 'No network: your PIN cannot be checked now. Try again, or sign out.';
  if (code === 'other_person') return fr ? 'Ce compte est celui d’une autre personne. Déconnectez-vous d’abord.' : 'That account belongs to another person. Sign out first.';
  return signInWords(e, fr);
}

/** A new account PIN, checked by the hospital with the person's password. Nothing typed is kept. */
export const changeMyPin = (i: PinChange) => walkChangePin(nativeHereDeps, i);

/** The hospital was not reached or asks to wait: what was typed can be sent again as it is. */
export const canResend = (e: unknown) => e instanceof SignInError && (e.code === 'issuer_unavailable' || e.code === 'too_many');

/** What to say when sign-in did not work; null when the person closed the page themselves. */
export function signInWords(e: unknown, fr: boolean): string | null {
  const code = e instanceof SignInError ? e.code : 'failed';
  if (code === 'cancelled') return null;
  if (code === 'no_mobile_access') return fr ? 'Ce compte n’a pas accès à l’application mobile. Demandez à l’administrateur.' : 'This account has no access to the mobile app. Ask the administrator.';
  if (code === 'issuer_unavailable' || code === 'token_unavailable') return fr ? 'L’hôpital est injoignable. Vérifiez le réseau, puis réessayez.' : 'The hospital cannot be reached. Check the network, then try again.';
  if (code === 'too_many') return fr ? 'Trop d’essais. Attendez une minute, puis réessayez.' : 'Too many tries. Wait a minute, then try again.';
  if (code === 'expired') return fr ? 'La connexion a pris trop de temps. Recommencez.' : 'Signing in took too long. Start again.';
  if (code === 'no_access') return fr ? 'Votre compte n’a pas encore accès à Medicuria. Demandez à l’administrateur informatique.' : 'Your account has no access to Medicuria yet. Ask the IT administrator.';
  if (code === 'form_unavailable') return fr ? 'Cet hôpital se connecte par sa page web. Utilisez la page web.' : 'This hospital signs in on its web page. Use the web page.';
  if (code === 'signin_refused') return fr ? 'La connexion a été refusée. Vérifiez votre matricule et votre code PIN ou mot de passe. Code oublié : utilisez la page web.' : 'Sign-in was refused. Check your ID and your PIN or password. Forgot it? Use the web page.';
  if (code === 'not_configured' || code === 'issuer_mismatch' || code === 'issuer_not_secure') return fr ? 'L’application n’est pas réglée pour cet établissement. Prévenez l’informatique.' : 'This app is not set up for this hospital. Tell the IT team.';
  return fr ? 'La connexion n’a pas abouti. Réessayez.' : 'Sign-in did not finish. Try again.';
}
