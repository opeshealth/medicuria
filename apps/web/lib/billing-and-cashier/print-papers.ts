/**
 * The money papers of the hospital and the languages they are printed in. A new hospital has no template for any of them: Billing setup proposes the
 * missing ones in one press and a second person approves them in one press. The list is the service's own (BillingPrintService.DOC_CODES); a test keeps
 * the two the same. Pure, unit-tested.
 */
export const PAPERS:readonly string[]=["P10","P11",...Array.from({length:28},(_,i)=>"DOC-M19-"+String(i+3).padStart(2,"0")),"DOC-M20-01","DOC-M20-02","DOC-M20-03","DOC-M20-07"];
type Template=Record<string,unknown>;
const key=(t:Template)=>String(t.docCode)+" "+String(t.locale);
/** How many papers, counted once for each language, have neither a template in use nor one that waits for approval. */
export function papersWithoutTemplate(templates:readonly Template[]):number{
 const there=new Set(templates.filter(t=>t.status!=="RETIRED").map(key));
 return PAPERS.flatMap(c=>[c+" en",c+" fr"]).filter(k=>!there.has(k)).length;
}
/** The proposals this person may approve together: not their own unless this hospital allows one person, no paper that already has a template in use, and the newest one of each paper (the list is newest first). */
export function papersToApprove(templates:readonly Template[]):string[]{
 const done=new Set(templates.filter(t=>t.status==="ACTIVE").map(key)),out:string[]=[];
 for(const t of templates){if(t.status!=="DRAFT"||t.proposedByMe===true&&t.ownDecisionAllowed!==true||done.has(key(t)))continue;done.add(key(t));out.push(String(t.templateId));}
 return out;
}
