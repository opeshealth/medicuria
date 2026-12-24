/**
 * Checks a session token against the sign-in service's public keys, which are kept for a few minutes.
 * Types only: the code and the reasons are in issuer-keys.mjs; a change there is made here too.
 */
import type {VerifiedClaims} from "./app-shell/verified-claims.mjs";
export declare function claimsWithKeptKeys(token:string,options:{issuer:string;audience:string;read?:(issuer:string)=>Promise<unknown>;now?:()=>number}):Promise<VerifiedClaims|null>;
