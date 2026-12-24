/**
 * "Switch role": a reviewer opens the pages of another job on this phone, and goes back to their own account, without typing the PIN again.
 * Every job is an account of its own at the hospital, with its own rights, and each opening is written in the hospital's sign-in log. For the phone
 * it is another person: nothing of the job left behind stays, exactly as after a sign-out.
 */
import { discover, type Endpoints, type OidcConfig } from '../../../../packages/mobile-runtime/src/oidc.ts';
import { getToken, setToken } from '../api/client';
import { setOfflineToken } from '../offline/runtime';
import { readSignInName, saveSignInName } from '../security/pin';
import { asStaffRole, getSession, mayLeaveForms, setExpired, setStaffSession, signOut, type Owner } from '../shell/session';
import { DEMO_JOBS } from './demoAccounts';
import { configError, MEDICURIA, REDIRECT_URI, type MedicuriaConfig } from './config';
import { jobOf } from './jobs';
import { nativeSignInDeps } from './native';
import { readPass, writePass } from './reviewerPass';
import { askJobSession, endJobSession, finishSession, SignInError, type SignedIn, type SignInDeps } from './signIn';

/** What a reviewer may open: the hospital's sign-in opens job accounts only, no older account. */
export const SWITCH_JOBS = DEMO_JOBS.filter((j) => /^job[a-z0-9]+$/.test(j.account));

type Deps = Pick<SignInDeps, 'http' | 'now'>;

let last: Promise<unknown> = Promise.resolve();
/** A session of this account for the pass kept on the phone. One at a time: a pass works once, and two questions together would lose it. */
function openWithPass(deps: Deps, account: string, c: MedicuriaConfig): Promise<SignedIn> {
  const mine = last.then(() => ask(deps, account, c));
  last = mine.catch(() => undefined);
  return mine;
}
async function ask(deps: Deps, account: string, c: MedicuriaConfig): Promise<SignedIn> {
  if (configError(c)) throw new SignInError('not_configured');
  const pass = await readPass(), person = getSession().owner?.id;
  if (!pass) throw new SignInError('expired');
  const oidc: OidcConfig = { issuer: c.issuer, clientId: c.clientId, redirectUri: REDIRECT_URI };
  const found = await discover(deps.http, c.issuer, [...c.aliases]);
  if (!found.ok) throw new SignInError(found.code);
  const ends: Endpoints = found.value;
  const got = await askJobSession(deps.http, ends, oidc, pass, account);
  // Kept at once, whatever becomes of the rest: the old one is used up. Not when the person signed out while the hospital was asked.
  if (person && getSession().owner?.id === person && await readPass() === pass) await writePass(got.pass);
  return { ...await finishSession(deps, ends, oidc, c, got.token), pass: got.pass };
}

/** Ends a pass at the hospital when its person leaves or signs in anew. Without a network nothing happens here: the sign-out itself never waits for it. */
export async function endPass(pass: string | null, deps: Deps = nativeSignInDeps, c: MedicuriaConfig = MEDICURIA): Promise<void> {
  if (!pass || configError(c)) return;
  try {
    const found = await discover(deps.http, c.issuer, [...c.aliases]);
    if (found.ok) await endJobSession(deps.http, found.value, { issuer: c.issuer, clientId: c.clientId, redirectUri: REDIRECT_URI }, pass);
  } catch { /* the pass ends by itself */ }
}

async function become(s: SignedIn, owner: Owner, desk: string | null): Promise<void> {
  const typed = await readSignInName(owner.id);
  await signOut({ told: true, switching: true });
  await setToken(s.token);
  await setOfflineToken(s.offlineToken);
  await writePass(s.pass);
  // The lock page asks for the reviewer's own PIN, whichever job is open.
  if (typed) await saveSignInName(owner.id, typed);
  setStaffSession(desk, null, s.sub, s.job, owner);
}

/** Opens the job (a `role` of demoAccounts.ts), or the reviewer's own account with null. False when the person stays because of forms not sent. */
export async function switchRole(role: string | null, deps: Deps = nativeSignInDeps, c: MedicuriaConfig = MEDICURIA): Promise<boolean> {
  const { owner } = getSession();
  const job = role ? SWITCH_JOBS.find((j) => j.role === role) : null;
  if (!owner || (role && !job)) throw new SignInError('no_access');
  // Asked first: the hospital writes down every job it opens, so none is opened that the person then leaves. Nothing is deleted yet.
  if (!(await mayLeaveForms())) return false;
  // Then the hospital's answer, then this phone: a refusal leaves everything as it was.
  const s = await openWithPass(deps, job?.account ?? owner.job, c);
  await become(s, owner, (role && asStaffRole(role)) || (jobOf(s.job)?.desk ?? null));
  return true;
}

let running: Promise<boolean> | null = null;
/**
 * The short session of the open job is over, or soon will be: the next one, for the same job, without a word. The page stays as it is. False when
 * the hospital does not give one (the pass has ended, the account is blocked, no network); the person's PIN is then asked as usual.
 */
export function keepRole(deps: Deps = nativeSignInDeps, c: MedicuriaConfig = MEDICURIA): Promise<boolean> {
  running ??= (async () => {
    const before = getSession();
    if (before.kind !== 'staff' || !before.owner || !before.job) return false;
    try {
      const s = await openWithPass(deps, before.job, c);
      const now = getSession();
      // The person left, or switched, while the hospital was asked: that answer belongs to nobody here.
      if (now.kind !== 'staff' || now.id !== before.id || s.sub !== String(before.id)) return !!(await getToken());
      await setToken(s.token);
      await setOfflineToken(s.offlineToken);
      setExpired(false);
      return true;
    } catch { return false; }
  })().finally(() => { running = null; });
  return running;
}
