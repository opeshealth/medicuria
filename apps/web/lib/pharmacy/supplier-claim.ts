/** Where a return to a supplier or a claim stands, in words. The date is added by the page. Pure: tested without a browser. */
type Row=Record<string,unknown>;
const s=(v:unknown)=>v==null?"":String(v);
export function followUpWords(r:Row,claim:boolean,lang:"en"|"fr"):string{
 const say=(en:string,fr:string)=>lang==="fr"?fr:en,note=s(r.creditNoteRef);
 if(s(r.status)==="PROPOSED")return say("Waiting for approval","En attente d’approbation");
 if(s(r.status)==="REJECTED")return say("Not approved","Non approuvé");
 if(s(r.outcome)==="RECEIVED")return say("Credit note received","Avoir reçu")+(note?" "+note:"");
 if(s(r.outcome)==="REPLACED")return say("Replaced by the supplier","Remplacé par le fournisseur")+(note?" "+note:"");
 if(s(r.outcome)==="WAIVED")return say("Given up","Abandonné");
 return claim?say("Approved, waiting for the supplier","Approuvé, en attente du fournisseur"):say("Returned, waiting for the supplier","Retourné, en attente du fournisseur");
}
/** The day that belongs to those words: the supplier's answer, then the decision, then the day it was written. */
export const followUpDay=(r:Row)=>s(r.answeredAt)||s(r.decidedAt)||s(r.proposedAt);
