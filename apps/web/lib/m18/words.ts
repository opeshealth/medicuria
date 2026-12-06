/** Readable words for the codes of the patient portal and proxy screens. Display and typing help only: the server still validates every code. */
type Lang="en"|"fr";
const STATUS:Record<string,[string,string]>={
 REQUESTED:["Requested","Demandé"],CONFIRMED:["Confirmed","Confirmé"],DECLINED:["Declined","Refusé"],CANCELLED:["Cancelled","Annulé"],CHECKED_IN:["Checked in","Enregistré"],
 OPEN:["Open","Ouvert"],CLOSED:["Closed","Fermé"],ACCEPTED:["Accepted","Acceptée"],REJECTED:["Rejected","Rejetée"],
 PATIENT:["You","Vous"],STAFF:["Care team","Équipe soignante"],
 DRAFT:["Draft","Brouillon"],VERIFIED:["Verified","Vérifié"],ACTIVE:["Active","Actif"],REVOKED:["Revoked","Révoqué"],INVITED:["Invited","Invité"],SUSPENDED:["Suspended","Suspendu"]
};
/** "GENERAL_MEDICINE" -> "General medicine". Configured codes carry no separate label. */
export function humanize(value:unknown):string{
 const words=String(value??"").replaceAll("_"," ").trim().toLowerCase();
 return words?words.charAt(0).toUpperCase()+words.slice(1):"—";
}
export function statusWord(value:unknown,lang:Lang):string{
 const known=STATUS[String(value??"")];
 return known?known[lang==="fr"?1:0]:humanize(value);
}
/** Lets a person type words where the service stores a code: "changed plans" -> "CHANGED_PLANS". */
export function toCode(value:string):string{
 return value.normalize("NFD").replace(/[̀-ͯ]/g,"").trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");
}
