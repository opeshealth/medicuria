/** What the pages of drawing 18 derive from the records they read: the patient on a wristband, the story of a clinic episode, what stops its closing. */
const UUID_ANY=/[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}/gi;
/** The patient a scan names: the code on the wristband carries a label before the reference. Several references or none are never guessed. */
export function wristbandPatient(scan:string|undefined):string|null{
 const found=[...new Set(((scan??"").match(UUID_ANY)??[]).map(x=>x.toLowerCase()))];
 return found.length===1?found[0]:null;
}

type Visit={id:string;due_on:string;purpose_code:string;status:string;resolved_at:string|null};
export type Episode={status:string;assessments?:{id:string;kind_code:string;content:string;recorded_by:string;recorded_at:string}[];followups?:Visit[]};
const both=(en:string,fr:string)=>en+"\u001f"+fr;
const words=(v:unknown)=>{const s=typeof v==="object"?JSON.stringify(v):String(v??"");return /^[A-Z][A-Z0-9_]+$/.test(s)?s.charAt(0)+s.slice(1).replace(/_/g," ").toLowerCase():s;};
const label=(k:string)=>{const s=k.replace(/_/g," ").replace(/([a-z])([A-Z])/g,"$1 $2").toLowerCase();return s.charAt(0).toUpperCase()+s.slice(1);};
const dmy=(d:string)=>d.slice(8,10)+"/"+d.slice(5,7)+"/"+d.slice(0,4);
function written(content:string):string{
 try{
  const c=JSON.parse(content) as Record<string,unknown>;
  const more=Object.entries(c).filter(([k,v])=>k!=="text"&&v!==null&&v!=="").map(([k,v])=>label(k)+": "+words(v)).join(", ");
  return [typeof c.text==="string"?c.text:"",more].filter(Boolean).join(" · ");
 }catch{return content;}
}
const KIND:Record<string,string>={ASSESSMENT:both("Assessment","Évaluation"),TREATMENT:both("Treatment","Traitement")};
/** What was found, done and planned in an episode, oldest first, so the next clinician reads it. */
export function episodeLines(e:Episode,nameOf:(person:string)=>string):{at:string;by:string;what:string;note?:string}[]{
 return [
  ...(e.assessments??[]).map(a=>({at:a.recorded_at,by:nameOf(a.recorded_by),what:KIND[a.kind_code]??words(a.kind_code),note:written(a.content)})),
  ...(e.followups??[]).filter(v=>v.resolved_at).map(v=>({at:v.resolved_at as string,by:"",
   what:v.status==="MISSED"?both("Visit missed","Visite manquée"):both("Visit done","Visite faite"),note:dmy(v.due_on)+" · "+words(v.purpose_code)})),
 ].sort((a,b)=>a.at.localeCompare(b.at));
}
export const plannedVisits=(e:Episode)=>(e.followups??[]).filter(v=>v.status==="SCHEDULED");
export const visitLabel=(v:Visit)=>dmy(v.due_on)+" · "+words(v.purpose_code);
/** Why an episode cannot be closed or transferred yet, in words; null when it can. The service refuses the same cases. */
export function closingStop(e:Episode,lang:"en"|"fr"):string|null{
 const fr=lang==="fr",open=plannedVisits(e);
 if(e.status!=="TREATMENT_FOLLOWUP")return fr?"Notez d'abord le traitement ou un suivi.":"Record the treatment or a follow-up first.";
 if(open.length)return (fr?"Une visite est encore prévue. Indiquez d'abord si elle a eu lieu : ":"A visit is still planned. First say if it was done or missed: ")+open.map(visitLabel).join(", ");
 return null;
}
/** Work starts only on a machine that nobody uses: one still in service is taken out first. */
export const offlineFirst=(assetStatus:string)=>assetStatus==="ACTIVE"||assetStatus==="SERVICEABLE";
