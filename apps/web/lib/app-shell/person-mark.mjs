import {createHmac} from "node:crypto";
/** Says whether two sign-ins are of the same person, without saying who: keyed with the web server's own secret. Null without either. */
export function personMark(secret,subject){
 return secret&&typeof subject==="string"&&subject?createHmac("sha256",secret).update("medicuria-last-person-v1\0").update(subject).digest("base64url"):null;
}
