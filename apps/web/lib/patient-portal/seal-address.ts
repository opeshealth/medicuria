/**
 * The hospital's own seal as a picture with an address of its own, for the sign-in page. Written into the page it was sent four times at every opening
 * (two pictures, and both again in the data Next adds), up to 64 KB each. Server only.
 */
import {createHash} from "node:crypto";
import type {PublicIdentity} from "./public-identity";

type SealOf=Pick<PublicIdentity,"sealMediaType"|"sealBase64">;
/** Names this very picture: a new seal has another mark, so a browser may keep the old address for good. Null without a seal. */
export function sealMark({sealMediaType,sealBase64}:SealOf):string|null{
 return sealMediaType==="image/png"&&sealBase64?createHash("sha256").update(sealBase64).digest("hex").slice(0,16):null;
}
export function sealAddress(identity:SealOf):string|null{
 const mark=sealMark(identity);
 return mark&&"/api/public/hospital-seal?v="+mark;
}
