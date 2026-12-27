/** Rules that ask for a second person and are being switched off: one person asked, another decides. Each service that keeps such rules has one reader
 * here; the list "Waiting for approval" (AwaitingApproval.tsx) shows them all. A new service adds its reader here and its address there. */
export type SwitchOff={id:string;name:[string,string];reason:string;by:string;at:string;/** On, off, or a plain value. */now:unknown;asked:unknown;/** Asked by the reader: another person decides. */mine:boolean|null;/** The service reads the identity of the command from the header only. */headerOnly?:boolean;
 /** Absent where the second person makes the same change on the page of the setting; the list then says so. */approve?:{path:string;body:Record<string,unknown>};/** Absent where the service has no refusal: the rule then simply stays on. */refuse?:{path:string;body:Record<string,unknown>}};
type Row=Record<string,unknown>;
const list=(data:unknown,name:string):Row[]=>{const x=data&&typeof data==="object"?(data as Row)[name]:null;return Array.isArray(x)?x.filter((r):r is Row=>!!r&&typeof r==="object"):[];};
const word=(v:unknown)=>typeof v==="string"?v:"";
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
/** Blood bank and cashier settings are decided through the proxies of their own module. */
const decisionPath=(module:string,id:string)=>module==="M15"?"/api/blood-bank/proxy/setting-decision/"+id:
 (module==="M19"?"/api/billing-and-cashier/proxy/settings":"/api/operations/proxy/"+module+"/facility-settings")+"/proposals/"+id+"/decision";
/** GET /api/v1/operations/facility-settings/proposals (V1666): every setting of the operations service that waits, whatever its kind. */
export function operationsWaiting(data:unknown):SwitchOff[]{
 return list(data,"items").flatMap(r=>{
  const id=word(r.proposalId),module=word(r.module);
  if(!UUID.test(id)||!/^M\d{2}$/.test(module))return [];
  const path=decisionPath(module,id.toLowerCase());
  return [{id,name:[word(r.labelEn)||word(r.key),word(r.labelFr)||word(r.key)] as [string,string],reason:word(r.reason),by:word(r.proposedBy),at:word(r.proposedAt),now:r.value,asked:r.proposed,mine:r.mine===true,
   approve:{path,body:{approve:true}},refuse:{path,body:{approve:false,note:"Refused in the list of changes waiting for approval"}}}];
 });
}
/** GET {base} of Human Resources and of the kitchen: each governed setting carries its open proposal, decided by another holder of the same right. */
export function governedWaiting(base:string,data:unknown):SwitchOff[]{
 return list(data,"settings").flatMap(s=>{
  const q=s.proposal as Row|null|undefined,key=word(s.key),id=word(q?.proposalId);
  if(!q||!/^[a-z][a-z0-9_]{2,59}$/.test(key)||!UUID.test(id))return [];
  const path=base+"/"+key+"/decision";
  return [{id,name:[word(s.labelEn)||key,word(s.labelFr)||key] as [string,string],reason:word(q.reason),by:word(q.proposedBy),at:word(q.proposedAt),now:s.value,asked:q.value,mine:q.canDecide!==true,headerOnly:true,
   approve:{path,body:{proposalId:id,decision:"APPROVE"}},refuse:{path,body:{proposalId:id,decision:"REJECT",note:"Refused in the list of changes waiting for approval"}}}];
 });
}
/** GET /api/v1/programmes/facility-settings/proposals (V110): the money check of the health programmes. The refusal names its reason, as that service asks. */
export function programmesWaiting(data:unknown):SwitchOff[]{
 return list(data,"items").flatMap(r=>{
  const id=word(r.proposalId);
  if(!UUID.test(id))return [];
  const path="/api/programmes/proxy/facility-settings/proposals/"+id.toLowerCase()+"/decision";
  return [{id,name:[word(r.labelEn)||word(r.key),word(r.labelFr)||word(r.key)] as [string,string],reason:word(r.reason),by:word(r.proposedBy),at:word(r.proposedAt),now:r.value,asked:r.proposed,mine:r.mine===true,
   approve:{path,body:{approve:true}},refuse:{path,body:{approve:false,note:"Refused in the list of changes waiting for approval"}}}];
 });
}
/** GET /api/v1/clinical/lab/lab-settings (V1590): a check of the laboratory that somebody asked to take away. Another person makes the same change on the
 * version in force; the two values that every change carries go along unchanged. `names`: the labels of the register. */
export function labWaiting(data:unknown,names:(key:string)=>[string,string]):SwitchOff[]{
 const now=data&&typeof data==="object"?data as Row:{};
 return list(data,"choicesAsked").flatMap(r=>{
  const key=word(r.key),field=word(r.field);
  if(!key||!/^[a-z][A-Za-z]{2,59}$/.test(field)||typeof r.asked!=="boolean"||typeof now.version!=="number")return [];
  return [{id:key+":"+now.version,name:names(key),reason:"",by:word(r.by),at:word(r.at),now:!r.asked,asked:r.asked,mine:null,
   approve:{path:"/api/lab/proxy/lab-settings",body:{statTurnaroundMinutes:now.statTurnaroundMinutes,qcStopOnFail:now.qcStopOnFail,[field]:r.asked,reasonCode:word(r.reasonCode),expectedVersion:now.version}}}];
 });
}
/** GET /api/v1/clinical/workflow-rules (V1590): the second person makes the same change, and that finishes it. `looseValue`: what weakens the rule, off for most.
 * `choicesAsked`: the same wish on a choice of a department, finished on the page of that setting; the laboratory lists its own. `names`: the labels of the register. */
export function clinicalWaiting(data:unknown,names:(key:string)=>[string,string]):SwitchOff[]{
 const rules=list(data,"rules").flatMap(r=>{
  const key=word(r.key),loose=r.looseValue===true,asked=r.offAsked as Row|null|undefined;
  if(!key||!asked||typeof asked!=="object")return [];
  return [{id:key+":"+String(r.version),name:names(key),reason:"",by:word(asked.by),at:word(asked.at),now:!loose,asked:loose,mine:null,
   approve:{path:"/api/hospital-settings/proxy/workflow-rules",body:{key,enabled:loose,version:r.version,reasonCode:word(asked.reasonCode)}}}];
 });
 return [...rules,...list(data,"choicesAsked").flatMap(r=>{
  const key=word(r.key);
  return key&&!key.startsWith("lab.")&&key!=="m08.manager.mayValidate"?[{id:key,name:names(key),reason:"",by:word(r.by),at:word(r.at),now:r.asked!==true,asked:r.asked===true,mine:null}]:[];
 })];
}
