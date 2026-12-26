/** Readable words for the codes of the patient portal and proxy screens. Display and typing help only: the server still validates every code. */
import {stateLabel} from "../clinical/server-message.ts";
type Lang="en"|"fr";
const STATUS:Record<string,[string,string]>={
 REQUESTED:["Requested","Demandé"],CONFIRMED:["Confirmed","Confirmé"],DECLINED:["Declined","Refusé"],CANCELLED:["Cancelled","Annulé"],CHECKED_IN:["Checked in","Enregistré"],
 OPEN:["Open","Ouvert"],CLOSED:["Closed","Fermé"],ACCEPTED:["Accepted","Acceptée"],REJECTED:["Rejected","Rejetée"],
 PATIENT:["You","Vous"],STAFF:["Care team","Équipe soignante"],
 DRAFT:["Draft","Brouillon"],VERIFIED:["Verified","Vérifié"],ACTIVE:["Active","Actif"],REVOKED:["Revoked","Révoqué"],INVITED:["Invited","Invité"],SUSPENDED:["Suspended","Suspendu"]
};
/** The rights a relative can hold, by the exact codes the portal service checks (PatientStore SCOPE_*). Any other code gives no right. */
export const PORTAL_RIGHTS:Record<string,[string,string]>={
 VIEW_RECORD:["See the released record","Voir le dossier publié"],MANAGE_APPOINTMENTS:["Ask for and manage appointments","Demander et gérer les rendez-vous"],
 SEND_MESSAGES:["Read and send messages","Lire et envoyer des messages"],VIEW_BILLING:["See the bills","Voir les factures"],
 MANAGE_PREFERENCES:["Change the contact preferences","Modifier les préférences de contact"],REQUEST_CORRECTION:["Ask for a correction of the record","Demander une correction du dossier"]
};
export const isPortalRight=(code:unknown):boolean=>typeof code==="string"&&Object.hasOwn(PORTAL_RIGHTS,code);
/** The right in words. A saved code the service does not know keeps its own words and says that it gives no right. */
export function rightWord(code:string,lang:Lang):string{
 return isPortalRight(code)?PORTAL_RIGHTS[code][lang==="fr"?1:0]:stateLabel(code,lang)+(lang==="fr"?" (ne donne aucun droit)":" (gives no right)");
}
/** "GENERAL_MEDICINE" -> "General medicine". Configured codes carry no separate label. */
export function humanize(value:unknown):string{
 // A released document arrives as "m31-document:<number>"; the number means nothing to a patient, and the word is the same in both languages.
 if(/^m31-document:/.test(String(value??"")))return "Document";
 const words=String(value??"").replaceAll("_"," ").trim().toLowerCase();
 return words?words.charAt(0).toUpperCase()+words.slice(1):"—";
}
export function statusWord(value:unknown,lang:Lang):string{
 const known=STATUS[String(value??"")];
 return known?known[lang==="fr"?1:0]:stateLabel(value,lang);
}
/** Lets a person type words where the service stores a code: "changed plans" -> "CHANGED_PLANS". */
export function toCode(value:string):string{
 return value.normalize("NFD").replace(/[̀-ͯ]/g,"").trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
}
/** An amount as the patient reads it (audit I18N-10): digit grouping in the screen language. The currency name is the
 * hospital's M19 setting "currency_display_names" ({code,en,fr}[]) when the portal receives it; otherwise the ISO code.
 * No currency name is fixed in code. The amount is never rounded or recalculated; text that is not a plain number is shown unchanged. */
export type CurrencyName={code:string;en?:string;fr?:string};
export function portalMoney(amount:string|undefined,currency:string|undefined,lang:Lang,names?:readonly CurrencyName[]):string{
 const label=currency&&Array.isArray(names)?names.find(n=>n?.code===currency)?.[lang]:undefined;
 const named=typeof label==="string"&&label.trim().length<=80?label.trim():"";
 const unit=named||(currency??"");
 if(amount===undefined||amount==="")return "";
 const plain=/^-?\d+(\.\d+)?$/.test(amount.trim());
 let shown=amount;
 if(plain){
  const [whole,frac]=amount.trim().split(".");
  const grouped=new Intl.NumberFormat(lang==="fr"?"fr-FR":"en-GB",{maximumFractionDigits:0}).format(BigInt(whole));
  shown=frac?grouped+(lang==="fr"?",":".")+frac:grouped;
 }
 return unit?shown+" "+unit:shown;
}
