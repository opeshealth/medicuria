/** The QR of a consultation point carries only an opaque point token. It identifies no patient and grants nothing.
 * To come back after sign-in, only that token is remembered (never a URL), so the cookie cannot redirect elsewhere. */
export const CHECKIN_RETURN_COOKIE="__Host-synq_checkin_return";
export function pointToken(value){
 return typeof value==="string"&&/^[A-Za-z0-9_-]{43}$/.test(value)?value:null;
}
export function checkInPath(value){
 const token=pointToken(value);
 return token?"/check-in?point="+token:null;
}
