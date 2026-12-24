/**
 * Words for the code of a hospital service, clinic room or department ("GENERAL_CLINIC"), used where the hospital has not typed a name for it
 * yet. Staff never read a code. The name typed by the hospital always comes first (serviceName in lib/scheduling/client.ts).
 */
import {stateLabel} from "./clinical/server-message.ts";
import {WORDS,knownService,serviceKey as key} from "./service-names.ts";
export {knownService};
/** The code in words: "SYNTHETIC_GENERAL_CLINIC" reads "General clinic", in French "Consultation générale". Text that is not a code is returned as it is. */
export function serviceWords(code:unknown,lang:"en"|"fr"):string{
 if(typeof code!=="string"||!code.trim())return "";
 if(knownService(code))return WORDS[key(code)][lang==="fr"?1:0];
 if(!/^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(code.trim()))return code; // a short reference such as "OPD2" or a typed name
 return stateLabel(key(code),lang);
}
