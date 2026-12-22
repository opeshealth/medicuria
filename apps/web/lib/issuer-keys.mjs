/**
 * The sign-in service's public signing keys, kept for five minutes for the whole web server, and the check of a session token against them.
 * Reading them costs two HTTPS calls (discovery, then the keys); a route that only has to know who is asking should not pay them on every call.
 * The keys are public and the same for everybody. Nothing about the person is kept: the token's signature, audience and expiry are checked each time.
 * A token that fails against kept keys is checked once more against fresh ones, so a changed key works at once (the same rule as proxy.ts).
 */
import {fetchIssuerJwks} from "./verified-oidc-session.mjs";
import {verifiedClaims} from "./app-shell/verified-claims.mjs";

const KEEP_MS=300_000,SHARED=Symbol.for("medicuria.issuerKeys");
async function keysOf(issuer,fresh,read,now){
 const kept=globalThis[SHARED]??=new Map(),hit=kept.get(issuer);
 if(!fresh&&hit&&hit.until>now())return {jwks:await hit.value,kept:true};
 const entry={until:now()+KEEP_MS,value:read(issuer)};
 kept.set(issuer,entry);
 try{return {jwks:await entry.value,kept:false};}
 catch(e){if(kept.get(issuer)===entry)kept.delete(issuer);throw e;}
}
/** The verified claims of this token, or null. Throws when the issuer's keys cannot be read, as before. */
export async function claimsWithKeptKeys(token,{issuer,audience,read=fetchIssuerJwks,now=Date.now}){
 const check=jwks=>{try{return verifiedClaims(token,{issuer,audience,jwks});}catch{return null;}};
 const first=await keysOf(issuer,false,read,now),claims=check(first.jwks);
 if(claims||!first.kept)return claims;
 return check((await keysOf(issuer,true,read,now)).jwks);
}
