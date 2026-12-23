/**
 * Medicuria staff sign-in: authorization code + PKCE in the system browser (Medicuria's own sign-in page: staff ID with password or PIN),
 * then RFC 8693 exchange of the session for a token whose only audience is the mobile gateway. Uses the shared packages/mobile-runtime OIDC code.
 * The app keeps only the gateway token; it holds no clinical service token. The form in the app is signInHere.ts.
 * When the M38 offline service is configured, the same session is also exchanged for the offline audience (the offline service accepts
 * nothing else). A persona without offline entitlement simply gets no offline token; sign-in still succeeds.
 */
import { authorizeUrl, createPkce, discover, exchangeFor, parseCallback, readClaims, redeemCode, type Endpoints, type HttpLike, type OidcConfig } from '../../../../packages/mobile-runtime/src/oidc.ts';
import { jobInToken } from './jobs';
import { configError, MEDICURIA, OFFLINE, REDIRECT_URI, type MedicuriaConfig } from './config';

export type Browser = (url: string, redirect: string) => Promise<{ type: string; url?: string }>;
export type SignInDeps = { http: HttpLike; browser: Browser; randomBytes(n: number): Uint8Array; sha256(d: Uint8Array): Promise<ArrayBuffer | Uint8Array>; now(): number };
export type SignedIn = { token: string; sub: string; expiresAt: number; offlineToken: string | null; /** The hospital's key of the person's job (medicuria/jobs.ts). */ job: string | null };
export class SignInError extends Error { code: string; constructor(code: string) { super(code); this.name = 'SignInError'; this.code = code; } }

/** `language` opens the sign-in page in the language the person chose on the phone. */
export async function medicuriaSignIn(deps: SignInDeps, opts: { language?: 'en' | 'fr' } = {}, c: MedicuriaConfig = MEDICURIA): Promise<SignedIn> {
  const bad = configError(c);
  if (bad) throw new SignInError('not_configured');
  const oidc = { issuer: c.issuer, clientId: c.clientId, redirectUri: REDIRECT_URI };
  const found = await discover(deps.http, c.issuer, [...c.aliases]);
  if (!found.ok) throw new SignInError(found.code);
  const pkce = await createPkce({ randomBytes: deps.randomBytes, sha256: deps.sha256 });
  let url = authorizeUrl(oidc, found.value, pkce);
  if (opts.language) url += '&ui_locales=' + opts.language;
  const back = await deps.browser(url, REDIRECT_URI);
  if (back.type !== 'success' || !back.url) throw new SignInError('cancelled');
  const code = parseCallback(back.url, REDIRECT_URI, pkce.state);
  if (!code.ok) throw new SignInError(code.code);
  return completeSignIn(deps, found.value, oidc, c, code.value, pkce.verifier);
}

/** The one-time code becomes the session: the same last step for the browser sign-in and the form in the app (signInHere). */
export async function completeSignIn(deps: Pick<SignInDeps, 'http' | 'now'>, ends: Endpoints, oidc: OidcConfig, c: MedicuriaConfig, code: string, verifier: string): Promise<SignedIn> {
  const issuer = ends.issuer ?? c.issuer;
  const session = await redeemCode(deps.http, ends, oidc, code, verifier);
  if (!session.ok) throw new SignInError(session.code);
  const gateway = await exchangeFor(deps.http, ends, oidc, session.value, c.gatewayAudience);
  if (!gateway.ok) throw new SignInError(gateway.code === 'invalid_target' ? 'no_mobile_access' : gateway.code);
  const claims = readClaims(gateway.value, issuer, c.gatewayAudience, deps.now());
  if (!claims.ok) throw new SignInError(claims.code);
  let offlineToken: string | null = null;
  if (OFFLINE) {
    const off = await exchangeFor(deps.http, ends, oidc, session.value, OFFLINE.audience);
    const offClaims = off.ok ? readClaims(off.value, issuer, OFFLINE.audience, deps.now()) : null;
    // Same person only: an offline token for another subject is never kept.
    if (off.ok && offClaims?.ok && offClaims.value.sub === claims.value.sub) offlineToken = off.value;
  }
  return { token: gateway.value, sub: claims.value.sub, expiresAt: claims.value.exp, offlineToken, job: jobInToken(session.value) };
}
