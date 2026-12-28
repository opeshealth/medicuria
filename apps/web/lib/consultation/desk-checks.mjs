/**
 * Checks of the reception desk that need no service (launch test of 28 December 2026: R1, R3, R4). Words only: nothing here refuses care.
 */
/** A phone number as the desk may write it: digits, with spaces, dots, dashes or brackets between them and "+" in front; 6 to 15 digits (E.164 allows 15).
 *  One box may hold two or three numbers, separated by "/", "," or ";" (the record keeps them as written). */
export const PHONE_DIGITS_MIN=6,PHONE_DIGITS_MAX=15,PHONES_MAX=3;
/** "" when the number can be kept (an empty box is no number, so it is fine); "chars" for a letter or another sign, "length" for too few or too many digits. */
export function phoneProblem(raw){
 const p=String(raw??"").trim();
 if(!p)return "";
 const parts=p.split(/[/,;]/).map(x=>x.trim());
 if(parts.length>PHONES_MAX)return "length";
 for(const one of parts){
  if(!/^\+?\(?\d[\d\s().-]*$/.test(one))return "chars";
  const digits=one.replace(/\D/g,"").length;
  if(digits<PHONE_DIGITS_MIN||digits>PHONE_DIGITS_MAX)return "length";
 }
 return "";
}
/** Services that see women only, by the words of their name in English or French (antenatal, maternity, obstetrics, gynaecology, midwife). */
const WOMEN_ONLY=/ante[- ]?natal|pre[- ]?natal|pr[eé]natal|post[- ]?natal|maternit|obst[eé]tri|gyn[aeé]+co|midwi|sage[- ]?femme|\bcpn\b|\banc\b/i;
/** Services that see men only (andrology). Urology sees women too, so it is not here. */
const MEN_ONLY=/androlog/i;
/** True when the service named so is for the other sex than the patient. An unrecorded sex or an ordinary service is never a mismatch. */
export function serviceSexMismatch(sex,...names){
 const s=String(sex??"").toLowerCase(),words=names.filter(Boolean).join(" ");
 if(!words||(s!=="male"&&s!=="female"))return false;
 return s==="male"?WOMEN_ONLY.test(words):MEN_ONLY.test(words);
}
/** How long the desk waits for billing to say whether a patient it just sent on owes the fee, before it shows what the list says. */
export const PAY_SETTLE_MS=30000;
/**
 * True while nobody knows yet whether this arrival is at the cashier: the desk sent it there a moment ago (askedAt, in ms), it is identified and not in
 * a queue, and the read carries no payment answer yet (billing opens the account a few seconds after the visit is sent). After PAY_SETTLE_MS the
 * list is believed as it is: a hospital that charges at triage never gets an answer here, and its patients must not stay "being checked".
 */
export function payAwaited(a,askedAt,now=Date.now()){
 if(!a||typeof askedAt!=="number"||now-askedAt>=PAY_SETTLE_MS||now<askedAt)return false;
 return a.state==="REGISTERED"&&!!a.patientId&&!a.queueState&&!a.paymentState&&a.paymentDeferred!==true&&a.admission!=="AWAITING_PAYMENT";
}
