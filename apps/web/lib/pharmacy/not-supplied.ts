/** Why a prescription was not supplied, in words: read by the pharmacy and by the doctor. */
import {stateLabel} from "../clinical/server-message";

/** The hospital's own list comes from the service; these are the words of its defaults. */
export const NOT_SUPPLIED:Record<string,[string,string]>={BOUGHT_OUTSIDE:["Bought outside","Acheté dehors"],NO_MONEY:["No money","Pas d’argent"],PATIENT_REFUSED:["The patient refused","Le patient a refusé"],OUT_OF_STOCK:["Out of stock","Rupture de stock"],NOT_COLLECTED:["Never collected","Jamais retiré"]};
/** Written by the review only, so it is not among the reasons a person can choose. */
const BY_REVIEW:Record<string,[string,string]>={PHARMACY_CANCELLED:["Cancelled by the pharmacy","Annulée par la pharmacie"]};
export const notSuppliedWords=(code:unknown,lang:"en"|"fr")=>{const w=NOT_SUPPLIED[String(code??"")]??BY_REVIEW[String(code??"")];return w?w[lang==="fr"?1:0]:stateLabel(code,lang);};
