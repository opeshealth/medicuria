/** Reads who signed in from the sign-in token. */
import { readClaims } from '../../../../packages/mobile-runtime/src/oidc.ts';
import { MEDICURIA } from './config';

/** Reads a token issued by this hospital's sign-in service, under its own name or a configured older one. Services verify the token themselves. */
export function hospitalClaims(token: string, audience: string, now = Date.now()) {
  let r = readClaims(token, MEDICURIA.issuer, audience, now);
  for (const alias of MEDICURIA.aliases) { if (r.ok) break; const a = readClaims(token, alias, audience, now); if (a.ok || a.code === 'token_expired') r = a; }
  return r;
}
