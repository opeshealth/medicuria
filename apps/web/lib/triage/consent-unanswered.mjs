// Patients missing from a list because the consent check gave no answer (member consentUnanswered of the M03 lists). The service sends a number only and
// never says who they are; the screens say the number, so that an outage never looks like "nobody is waiting".
/** The number in an answer, or on rows kept by withConsentUnanswered; 0 when every check was answered or the service is an older one. */
export const consentUnanswered=v=>Number.isSafeInteger(v?.consentUnanswered)&&v.consentUnanswered>0?v.consentUnanswered:0;
/** Keeps the number of an answer on the rows read from it, for a reader that passes on rows only. */
export const withConsentUnanswered=(rows,body)=>rows&&consentUnanswered(body)?Object.assign(rows,{consentUnanswered:consentUnanswered(body)}):rows;
export const consentWords=(n,lang)=>lang==="fr"
 ?(n===1?"1 patient ne peut pas être affiché":n+" patients ne peuvent pas être affichés")+"\u00a0: la vérification du consentement ne répond pas. Cette liste peut être incomplète."
 :(n===1?"1 patient cannot be shown":n+" patients cannot be shown")+": the consent check does not answer. This list may be incomplete.";
