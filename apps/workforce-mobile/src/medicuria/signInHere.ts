/**
 * Sign-in inside the app. The person types the staff ID and the PIN or password in the app's own form; the app then walks the hospital's
 * ordinary sign-in (authorization code + PKCE) itself, step by step, and posts the fields to the hospital's staff sign-in service exactly as
 * its web page does. Every check stays there: the limit of tries, a blocked account or phone, the record of each sign-in. The app gets
 * nothing but the same one-time code, and what was typed is never kept or written anywhere.
 * The secret is only ever sent over https to an address of this hospital (its own address or a configured older name).
 */
import { authorizeUrl, createPkce, discover, parseCallback, type Endpoints } from '../../../../packages/mobile-runtime/src/oidc.ts';
import { configError, MEDICURIA, REDIRECT_URI, type MedicuriaConfig } from './config';
import { completeSignIn, SignInError, type SignedIn, type SignInDeps } from './signIn';

export type Method = 'PIN' | 'PASSWORD';
/** One request that never follows a redirect by itself and keeps the sign-in page's cookie. */
export type Step = (url: string, form?: Record<string, string>) => Promise<{ status: number; location: string | null; text: string }>;
export type HereDeps = Omit<SignInDeps, 'browser'> & { step: Step };
/** A first sign-in, or a new PIN after a reset: the service asks for more before it lets the person in. */
export type SetUp = { step: 'first' | 'pin'; pinLength: number; errors: Readonly<Record<string, string>> };
export type NewSecrets = { newPassword?: string; newPassword2?: string; newPin: string; newPin2: string };
export type Here = { step: 'signedIn'; value: SignedIn } | (SetUp & { next(v: NewSecrets): Promise<Here> });

const MOVED = new Set([301, 302, 303, 307, 308]);
const plain = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&#39;|&#x27;|&apos;/g, '’').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
const attribute = (tag: string, name: string) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

/** What the service's page holds: where its form goes, its one-time form code, the PIN length and the message under each field. */
export function readPage(html: string): { action: string; csrf: string; pinLength: number; errors: Record<string, string> } | null {
  const form = /<form[^>]*method="post"[^>]*>/.exec(html)?.[0];
  const hidden = (html.match(/<input[^>]*>/g) ?? []).find((i) => attribute(i, 'name') === 'csrf');
  const action = form ? attribute(form, 'action') : null, csrf = hidden ? attribute(hidden, 'value') : null;
  if (!action || !csrf) return null;
  const pin = (html.match(/<input[^>]*>/g) ?? []).find((i) => attribute(i, 'name') === 'new_pin');
  const errors: Record<string, string> = {};
  for (const m of html.matchAll(/<span class="error" id="(\w+)_err">([\s\S]*?)<\/span>/g)) errors[m[1]!] = plain(m[2]!);
  return { action, csrf, pinLength: Number(pin ? attribute(pin, 'maxlength') : 0) || 6, errors };
}

type Found = { ends: Endpoints; oidc: { issuer: string; clientId: string; redirectUri: string }; pkce: Awaited<ReturnType<typeof createPkce>> };
type Walk = (from: string, form?: Record<string, string>) => Promise<{ code: string } | { url: string; status: number; text: string }>;

/** Finds the hospital's sign-in and gives the walk that goes from one of its answers to the next. */
async function open(deps: HereDeps, c: MedicuriaConfig): Promise<Found & { walk: Walk }> {
  if (configError(c)) throw new SignInError('not_configured');
  const oidc = { issuer: c.issuer, clientId: c.clientId, redirectUri: REDIRECT_URI };
  const found = await discover(deps.http, c.issuer, [...c.aliases]);
  if (!found.ok) throw new SignInError(found.code);
  const ends: Endpoints = found.value;
  const pkce = await createPkce({ randomBytes: deps.randomBytes, sha256: deps.sha256 });
  const hospital = new Set([c.issuer, ...c.aliases].map((x) => new URL(x).origin));

  /** Goes on from one answer to the next until a page is shown or the hospital hands over the code. */
  const walk: Walk = async (from, form) => {
    let url = from, body = form;
    for (let hop = 0; hop < 8; hop++) {
      if (!hospital.has(new URL(url).origin)) throw new SignInError('issuer_mismatch');
      let r;
      try { r = await deps.step(url, body); } catch { throw new SignInError('issuer_unavailable'); }
      if (!MOVED.has(r.status)) return { url, status: r.status, text: r.text };
      if (!r.location) throw new SignInError('form_unavailable');
      if (r.location.startsWith(REDIRECT_URI)) {
        const code = parseCallback(r.location, REDIRECT_URI, pkce.state);
        if (!code.ok) throw new SignInError(code.code);
        return { code: code.value };
      }
      // 307 and 308 would send what was typed on to another address: this service never does that.
      if (body && (r.status === 307 || r.status === 308)) throw new SignInError('issuer_mismatch');
      url = new URL(r.location, url).href; body = undefined;
    }
    throw new SignInError('form_unavailable');
  };
  return { ends, oidc, pkce, walk };
}

/** Signs in inside the app: the same steps as the hospital's sign-in page, without opening it. */
export async function signInHere(deps: HereDeps, i: { staffId: string; secret: string; method: Method; language: 'en' | 'fr'; job?: string }, c: MedicuriaConfig = MEDICURIA): Promise<Here> {
  const { ends, oidc, pkce, walk } = await open(deps, c);

  const done = async (code: string): Promise<Here> => ({ step: 'signedIn', value: await completeSignIn(deps, ends, oidc, c, code, pkce.verifier) });

  const send = async (at: string, page: { action: string; csrf: string }, fields: Record<string, string>): Promise<Here> => {
    const r = await walk(new URL(page.action, at).href, { csrf: page.csrf, lang: i.language, ...fields });
    if ('code' in r) return done(r.code);
    if (r.status === 429) throw new SignInError('too_many');
    if (r.status >= 500) throw new SignInError('issuer_unavailable');
    const path = new URL(r.url).pathname;
    // After the hand-over the issuer itself answers: this account has no access yet, or the page was open too long.
    if (!path.endsWith('/signin') && !path.includes('/signin/')) throw new SignInError(r.status === 403 ? 'no_access' : 'expired');
    if (r.status === 403) throw new SignInError('expired');
    if (r.status === 401) throw new SignInError('signin_refused');
    const next = readPage(r.text);
    const step = next?.action.endsWith('/signin/first') ? 'first' as const : next?.action.endsWith('/signin/pin') ? 'pin' as const : null;
    if (!next || !step) throw new SignInError('form_unavailable');
    return {
      step, pinLength: next.pinLength, errors: next.errors,
      next: (v) => send(r.url, next, {
        current: i.secret, new_pin: v.newPin, new_pin2: v.newPin2,
        ...(step === 'first' ? { new_password: v.newPassword ?? '', new_password2: v.newPassword2 ?? '' } : null),
      }),
    };
  };

  const job = i.job && c.demo ? `&login_hint=${encodeURIComponent(i.job)}` : '';
  const start = await walk(`${authorizeUrl(oidc, ends, pkce)}&ui_locales=${i.language}${job}`);
  if ('code' in start) return done(start.code);
  // A job from the list opens at once or not at all: the hospital decides, and nothing is typed or sent for it.
  if (i.job) throw new SignInError(start.status >= 500 ? 'issuer_unavailable' : 'signin_refused');
  const page = start.status === 200 ? readPage(start.text) : null;
  // A hospital that signs in another way has no such form: the caller offers the web page.
  if (!page || !page.action.endsWith('/signin')) throw new SignInError(start.status >= 500 ? 'issuer_unavailable' : 'form_unavailable');
  return send(start.url, page, { staff_id: i.staffId, method: i.method, secret: i.secret });
}

export type PinChange = { staffId: string; password: string; newPin: string; newPin2: string; language: 'en' | 'fr' };
/**
 * A new account PIN on the sign-in service's own "Change my PIN" page (/change-pin beside its sign-in page): staff ID and password, then the
 * new PIN twice. It signs nobody in. Answers the service's message under each field, or none when the PIN is changed.
 */
export async function changePinHere(deps: HereDeps, i: PinChange, c: MedicuriaConfig = MEDICURIA): Promise<Record<string, string> | null> {
  const { ends, oidc, pkce, walk } = await open(deps, c);
  // The hospital's sign-in itself says where that service is.
  const start = await walk(`${authorizeUrl(oidc, ends, pkce)}&ui_locales=${i.language}`);
  if ('code' in start) throw new SignInError('form_unavailable');
  if (start.status >= 500) throw new SignInError('issuer_unavailable');
  if (!readPage(start.text)?.action.endsWith('/signin')) throw new SignInError('form_unavailable');
  const at = await walk(new URL(`change-pin?lang=${i.language}`, start.url).href);
  if ('code' in at) throw new SignInError('form_unavailable');
  if (at.status >= 500) throw new SignInError('issuer_unavailable');
  const page = at.status === 200 ? readPage(at.text) : null;
  if (!page?.action.endsWith('/change-pin')) throw new SignInError('form_unavailable');
  const r = await walk(new URL(page.action, at.url).href, { csrf: page.csrf, lang: i.language, staff_id: i.staffId, current: i.password, new_pin: i.newPin, new_pin2: i.newPin2 });
  if ('code' in r) throw new SignInError('form_unavailable');
  if (r.status === 429) throw new SignInError('too_many');
  if (r.status === 403) throw new SignInError('expired');
  if (r.status >= 500) throw new SignInError('issuer_unavailable');
  const again = readPage(r.text);
  // Changed only when the service says so: its closing page has no form any more.
  if (r.status === 200 && !again) return null;
  if (!again || !Object.keys(again.errors).length) throw new SignInError('failed');
  return again.errors;
}

/** A job from the job list, without a password, where the hospital's server allows it (setting MEDICURIA_DEMO_LOGIN_FOR on the server). */
export async function jobSignIn(deps: HereDeps, job: string, language: 'en' | 'fr', c: MedicuriaConfig = MEDICURIA): Promise<SignedIn> {
  const r = await signInHere(deps, { staffId: '', secret: '', method: 'PIN', language, job }, c);
  if (r.step !== 'signedIn') throw new SignInError('signin_refused');
  return r.value;
}
