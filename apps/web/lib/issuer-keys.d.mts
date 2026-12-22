import type {VerifiedClaims} from "./app-shell/verified-claims.mjs";
export declare function claimsWithKeptKeys(token:string,options:{issuer:string;audience:string;read?:(issuer:string)=>Promise<unknown>;now?:()=>number}):Promise<VerifiedClaims|null>;
