// Display only: names staff can read instead of record identifiers, and plain EN/FR sentences for M35 refusals.
import {serverMessage} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import type {Row} from "../../lib/integrations/client";

export const productName=(x:Row)=>x.api_code+" "+x.api_version;
export const messageName=(x:Row)=>x.event_type+" · "+showTime(x.created_at,{seconds:true});

const REFUSALS:Record<string,[string,string]>={
 independent_checker_required:["A different authorized person must do this step.","Une autre personne autorisée doit effectuer cette étape."],
 proof_unavailable:["No valid external proof matches. Nothing was changed.","Aucune preuve externe valide ne correspond. Rien n’a été modifié."],
 partner_not_enabled:["The partner is not enabled.","Le partenaire n’est pas activé."],
 api_not_published:["The API product is not published.","Le produit API n’est pas publié."],
 invalid_partner_type:["This partner type is no longer in the hospital list.","Ce type de partenaire n’est plus dans la liste de l’hôpital."],
 invalid_transition:["The record is not in a state that allows this action.","L’état de l’enregistrement ne permet pas cette action."],
 message_not_quarantined:["The message is no longer in quarantine.","Le message n’est plus en quarantaine."],
 event_type_not_registered:["No active event type is registered for this message.","Aucun type d’événement actif n’est enregistré pour ce message."],
 mapping_not_approved:["The mapping is not approved.","La correspondance n’est pas approuvée."],
 delivery_not_allowed:["This replay may not be delivered.","Cette reprise ne peut pas être livrée."]
};
export function refusal(code:string,lang:"en"|"fr"):string{
 return REFUSALS[code]?.[lang==="fr"?1:0]??serverMessage(code,lang);
}
