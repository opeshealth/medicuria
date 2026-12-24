// Which modules may ask for the fingerprint of an evidence document, and with which right.
// Types only: the code and the reasons are in digest.mjs; a change there is made here too.
export type DigestService="referrals"|"operations"|"privacy";
export type DigestModule={module:"M16"|"M27"|"M32"|"M21"|"M22"|"M23"|"M25"|"M29"|"M31";service:DigestService;permission:string};
export declare const DIGEST_MAX_BYTES:number;
export declare function digestModule(value:unknown):DigestModule|null;
export declare function mayDigest(claims:unknown,spec:DigestModule|null):boolean;
