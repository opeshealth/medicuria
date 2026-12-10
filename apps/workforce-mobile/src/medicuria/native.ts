import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import type { SignInDeps } from './signIn';

/** Real device primitives: system browser auth session, secure random, SHA-256. */
export const nativeSignInDeps: SignInDeps = {
  http: (url, init) => fetch(url, init),
  browser: (url, redirect) => WebBrowser.openAuthSessionAsync(url, redirect, { preferEphemeralSession: true }),
  randomBytes: (n) => Crypto.getRandomBytes(n),
  sha256: (d) => Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, d as Uint8Array<ArrayBuffer>),
  now: () => Date.now(),
};
