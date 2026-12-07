// Display only: names staff can read instead of record identifiers, and plain EN/FR sentences for M35 refusals.
import {serverMessage} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import type {Row} from "../../lib/integrations/client";
import type {Tone} from "../dashboards/kit";
import type {StaffList} from "../notes/use-staff-names";
import {stateWord} from "../reliability/state-words";

export const productName=(x:Row)=>x.api_code+" "+x.api_version;
export const messageName=(x:Row)=>x.event_type+" · "+showTime(x.created_at,{seconds:true});

// Status and type words of the partner and device screens that the shared list does not hold.
const WORDS:Record<string,[string,string]>={
 QUARANTINED:["Held for review","Retenu pour revue"],ENABLED:["Switched on","Activé"],VALIDATED:["Checked","Contrôlé"],PUBLISHED:["Published","Publié"],
 DISCARDED:["Set aside","Écarté"],REPLAY_RECOMMENDED:["Sending again advised","Renvoi conseillé"],APPROVED_PENDING_DELIVERY:["Approved, waiting to be sent","Approuvé, en attente d’envoi"],
 DENIED:["Refused","Refusé"],ENROLLED:["Enrolled","Enrôlé"],MAPPED:["Fields matched","Champs mis en correspondance"],ACCEPTED:["Accepted","Accepté"],RELEASED:["Released to the chart","Transmis au dossier"],
 ENDED:["Ended","Terminé"],PENDING_VERIFICATION:["Waiting for the second check","En attente du second contrôle"],ONLINE:["Connected","Connecté"],OFFLINE:["Not connected","Non connecté"],
 NO_ASSOCIATION:["No patient linked at that time","Aucun patient associé à ce moment"],CLOCK_POLICY_MISSING:["No clock rule approved","Aucune règle d’horloge approuvée"],
 CLOCK_SKEW_EXCEEDED:["Device clock too far off","Horloge de l’appareil trop décalée"],UNIT_MISMATCH:["Unit differs from the approved match","Unité différente de la correspondance approuvée"],
 NO_MAPPING:["No approved field match","Aucune correspondance approuvée"],DEVICE_NOT_ACTIVE:["Device not active","Appareil non actif"],
 HOSPITAL:["Hospital","Hôpital"],LABORATORY:["Laboratory","Laboratoire"],PAYER:["Insurer","Assureur"],GOVERNMENT:["Public authority","Autorité publique"],VENDOR:["Supplier","Fournisseur"],
 TRANSIENT_FAILURE:["Temporary failure","Échec temporaire"],TIMED_OUT:["Timed out","Délai dépassé"],PICKED_UP:["Picked up","Pris en charge"],OBSERVED:["Result received","Résultat reçu"]
};
/** A status, type or reason code as a word in the chosen language. */
export function word(lang:"en"|"fr",code:unknown):string{
 const hit=typeof code==="string"?WORDS[code.toUpperCase()]:undefined;
 return hit?hit[lang==="fr"?1:0]:stateWord(lang,code);
}

const GOOD=["ACTIVE","APPROVED","ENABLED","PUBLISHED","VERIFIED","VALIDATED","DELIVERED","SUCCEEDED","ACCEPTED","RELEASED","OBSERVED","ONLINE","OK","PROCESSED","COMPLETED"];
const WAITING=["PENDING","REQUESTED","DRAFT","ENROLLED","MAPPED","SCHEDULED","PICKED_UP","RECEIVED","QUEUED","OPEN","PENDING_VERIFICATION","APPROVED_PENDING_DELIVERY","REPLAY_RECOMMENDED"];
const HELD=["QUARANTINED","SUSPENDED","STALE","RETRY","DEGRADED","TIMED_OUT","UNKNOWN"];
const BAD=["FAILED","REJECTED","DENIED","DEAD_LETTER","OFFLINE","DOWN","ERROR","DISCARDED"];
/** Colour of a status badge; the word beside it carries the meaning. Ended states (retired, closed) stay neutral. */
export function statusTone(code:unknown):Tone|undefined{
 const c=typeof code==="string"?code.toUpperCase():"";
 return GOOD.includes(c)?"good":WAITING.includes(c)?"info":HELD.includes(c)?"warning":BAD.includes(c)?"urgent":undefined;
}

/** The registered name of a member of staff. An identifier is never shown in its place. */
export function personName(list:StaffList,id:unknown,lang:"en"|"fr"):string{
 const found=typeof id==="string"?list.people.find(p=>p.practitionerId.toLowerCase()===id.toLowerCase()):undefined;
 return found?.displayName??(lang==="fr"?"Nom non disponible":"Name not available");
}

const REFUSALS:Record<string,[string,string]>={
 independent_checker_required:["A different authorized person must do this step.","Une autre personne autorisée doit effectuer cette étape."],
 proof_unavailable:["No valid external proof matches. Nothing was changed.","Aucune preuve externe valide ne correspond. Rien n’a été modifié."],
 partner_not_enabled:["The partner is not switched on.","Le partenaire n’est pas activé."],
 api_not_published:["The data service is not published.","Le service de données n’est pas publié."],
 invalid_partner_type:["This partner type is no longer in the hospital list.","Ce type de partenaire n’est plus dans la liste de l’hôpital."],
 invalid_transition:["The record is not in a state that allows this action.","L’état de l’enregistrement ne permet pas cette action."],
 message_not_quarantined:["The message is no longer held for review.","Le message n’est plus retenu pour revue."],
 event_type_not_registered:["No active message type is registered for this message.","Aucun type de message actif n’est enregistré pour ce message."],
 mapping_not_approved:["The mapping is not approved.","La correspondance n’est pas approuvée."],
 delivery_not_allowed:["This message may not be sent again.","Ce message ne peut pas être renvoyé."]
};
export function refusal(code:string,lang:"en"|"fr"):string{
 return REFUSALS[code]?.[lang==="fr"?1:0]??serverMessage(code,lang);
}
