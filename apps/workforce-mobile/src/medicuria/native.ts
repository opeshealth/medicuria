/** What the sign-in needs from the phone itself: random numbers, hashing and the in-app steps. */
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { fetch as stepFetch } from 'expo/fetch';
import { within } from '../../../../packages/mobile-runtime/src/limit.ts';
import type { Step } from './signInHere';
import type { SignInDeps } from './signIn';

/** Real device primitives: system browser auth session, secure random, SHA-256. */
export const nativeSignInDeps: SignInDeps = {
  http: (url, init) => fetch(url, init),
  browser: (url, redirect) => WebBrowser.openAuthSessionAsync(url, redirect, { preferEphemeralSession: true }),
  randomBytes: (n) => Crypto.getRandomBytes(n),
  sha256: (d) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, d as Uint8Array<ArrayBuffer>),
  now: () => Date.now(),
};

/** One step of the sign-in inside the app: redirects are handed back, not followed, and the service's page cookie is kept. */
const step: Step = (url, form) => within((async () => {
  const body = form && Object.entries(form).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
  const r = await stepFetch(url, {
    method: body ? 'POST' : 'GET', redirect: 'manual', credentials: 'include',
    headers: { Accept: 'text/html', ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : null) }, ...(body ? { body } : null),
  });
  const location = r.headers.get('location');
  return { status: r.status, location, text: location ? '' : await r.text() };
})());
export const nativeHereDeps = { ...nativeSignInDeps, step };
