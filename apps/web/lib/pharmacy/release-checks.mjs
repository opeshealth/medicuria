/**
 * What the person who gives a medicine must answer before the release is requested: an allergy record that could not be read, and the check of
 * a medicine given instead of the prescribed one. The pharmacy service decides and refuses by itself; this only lets the drawer ask in time.
 */

/** True when the record itself could not be read. "Not assessed" is a record that was read, and "reading" is not an answer yet. */
export const allergyNotRead=state=>state?.status==="unknown"&&["unread","denied","incomplete"].includes(state.why);

/**
 * Why a changed medicine cannot be given yet: "unread", "blocked", "acknowledge", "pharmacist", "reason", or "" when nothing is left.
 * `digest` is the result the person ticked: a tick for an earlier result does not count.
 */
export function substituteProblem(check,{digest,reason,technician}){
 if(!check||typeof check!=="object"||typeof check.digest!=="string")return "unread";
 if(check.blocked)return "blocked";
 if(check.overrideRequired&&technician)return "pharmacist";
 if(check.overrideRequired&&!reason)return "reason";
 return check.acknowledgementRequired&&digest!==check.digest?"acknowledge":"";
}

/** The body of the release request: only what the person answered. */
export function releaseBody({allergyRead,allergyReason,substitute,digest,reason}){
 const why=(allergyReason??"").trim();
 return {...(why?{allergyReason:why}:{}),...(allergyRead?{allergyUnreadAcknowledged:true}:{}),...(digest?{substituteCheckDigest:digest}:{}),...(digest&&substitute?.overrideRequired&&reason?{substituteOverrideReasonCode:reason}:{})};
}
