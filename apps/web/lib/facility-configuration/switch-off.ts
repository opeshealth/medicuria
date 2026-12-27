/** Rules that ask for a second person and are being switched off: one person asked, another decides. Each service that keeps such rules has one reader
 * here; the list "Waiting for approval" (AwaitingApproval.tsx) shows them all. A new service adds its reader here and its address there. */
export type SwitchOff={id:string;name:[string,string];reason:string;by:string;at:string;/** On, off, or a plain value. */now:unknown;asked:unknown;/** Several values changed together, each with its own name; shown in place of `now` and `asked`. */changes?:{name:[string,string];now:unknown;asked:unknown}[];/** Asked by the reader: another person decides. */mine:boolean|null;/** The service reads the identity of the command from the header only. */headerOnly?:boolean;
 /** Said in place of Approve: the change holds more than this list can show, so it is read and approved on its own page. */elsewhere?:[string,string];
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
/** The ward settings that one form changes together, in the words of the register (registers/facility-settings.d/ward-observation.json). */
export const WARD_VALUES:Record<string,[string,string]>={
 roundHours:["Hours between nursing rounds","Heures entre les tournées"],
 taskLateMinutes:["A nursing task is late after (minutes)","Une tâche est en retard après (minutes)"],
 feverTenthsC:["Fever from (tenths of °C, 380 = 38.0 °C)","Fièvre à partir de (dixièmes de °C)"],
 lowSpo2:["Low oxygen below (%)","Oxygène bas sous (%)"],
 slowPulse:["Slow pulse below (/min)","Pouls lent sous (/min)"],
 fastPulse:["Fast pulse above (/min)","Pouls rapide au-dessus de (/min)"],
 fastBreathing:["Fast breathing above (/min)","Respiration rapide au-dessus de (/min)"],
 cleanBeforeReuse:["A bed is cleaned before it is used again","Un lit est nettoyé avant d’être réutilisé"],
 isolationWarning:["Warn when an infectious patient gets an ordinary bed","Alerter quand un patient contagieux reçoit un lit ordinaire"]};
/** GET /api/v1/clinical/adt/ward-observation-settings (V821): the one open proposal, with the values that would change. The person who asked decides
 * too only where the service says that the hospital allows it (secondPerson false). */
export function wardWaiting(data:unknown):SwitchOff[]{
 const view=data&&typeof data==="object"?data as Row:{},q=view.pending as Row|null|undefined;
 const version=q&&typeof q==="object"?Number(q.version):0;
 if(!q||!Number.isInteger(version)||version<1)return [];
 const now=(view.values??{}) as Row,asked=(q.values??{}) as Row,path="/api/beds/proxy/ward-observation-settings/"+version+"/decision";
 return [{id:"m04.wards:"+version,name:["Ward settings","Paramètres des services"],reason:"",by:word(q.proposedBy),at:word(q.proposedAt),now:null,asked:null,
  changes:Object.entries(WARD_VALUES).filter(([k])=>asked[k]!==undefined&&asked[k]!==now[k]).map(([k,name])=>({name,now:now[k],asked:asked[k]})),
  mine:view.secondPerson===false?false:null,
  approve:{path,body:{decision:"APPROVE",reasonCode:"SECOND_PERSON_APPROVED"}},refuse:{path,body:{decision:"DECLINE",reasonCode:"SECOND_PERSON_DECLINED"}}}];
}
/** GET /api/v1/clinical/observation-device-verification (V1062): the open change of "Device readings must be verified". Its proposer never decides. */
export function deviceWaiting(base:string,data:unknown):SwitchOff[]{
 const s=(data&&typeof data==="object"?(data as Row).setting:null) as Row|null|undefined,q=s?.pending as Row|null|undefined,id=word(q?.proposalId);
 if(!s||!q||!UUID.test(id))return [];
 const path=base+"/proposals/"+id.toLowerCase();
 return [{id,name:["Device readings must be verified","Vérifier les mesures des appareils"],reason:word(q.reason),by:word(q.proposedBy),at:word(q.proposedAt),now:s.required,asked:q.required,mine:null,headerOnly:true,
  approve:{path:path+"/approve",body:{}},refuse:{path:path+"/reject",body:{}}}];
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
type Names=(key:string)=>[string,string];
const refusal="Refused in the list of changes waiting for approval";
/** The settings of the referral or the insurance register (GET {base}/register-settings): the open proposals among the last twenty. The proposer decides
 * too only where the service says that one person is enough (changesNeedSecond false); the insurance service never does. */
export function registerWaiting(module:"M16"|"M20",data:unknown,names:Names):SwitchOff[]{
 const view=data&&typeof data==="object"?data as Row:{};
 if(view.canEdit!==true)return [];
 const now=list(view,"settings"),base=module==="M16"?"/api/referrals/proxy":"/api/insurance/proxy";
 return list(view,"proposals").flatMap(r=>{
  const id=word(r.proposalId),key=word(r.key);
  if(r.status!=="PROPOSED"||!UUID.test(id)||!key)return [];
  const path=base+"/register-setting-decision/"+id.toLowerCase();
  return [{id,name:names(module+":"+key),reason:word(r.reason),by:word(r.proposedBy),at:word(r.proposedAt),now:now.find(s=>s.key===key)?.value,asked:r.value??r.number??r.choice,mine:view.changesNeedSecond===false?false:null,headerOnly:true,
   approve:{path,body:{approve:true}},refuse:{path,body:{approve:false,note:refusal}}}];
 });
}
/** GET /api/v1/portal/admin/settings: each setting of the patient portal carries its open request. */
export function portalWaiting(data:unknown,names:Names):SwitchOff[]{
 return (Array.isArray(data)?data as Row[]:[]).flatMap(r=>{
  const q=r?.pending as Row|null|undefined,id=word(q?.id);
  if(!q||!UUID.test(id)||typeof q.version!=="number")return [];
  const change=id.toLowerCase();
  return [{id,name:names(word(r.key)),reason:word(q.reason),by:word(q.requestedBy),at:word(q.requestedAt),now:r.value,asked:q.value,mine:q.mine===true&&r.secondPerson!==false,headerOnly:true,
   approve:{path:"/api/patient-portal/proxy/admin/settings/changes/"+change+"/approve",body:{expectedVersion:q.version}},refuse:{path:"/api/patient-portal/proxy/admin/settings/changes/"+change+"/reject",body:{expectedVersion:q.version,reason:refusal}}}];
 });
}
/** GET {base} of the evidence settings (mortuary, referrals, privacy): one open proposal for each setting; its proposer never decides. */
export function evidenceWaiting(module:"m16"|"m27"|"m32",base:string,data:unknown,names:Names):SwitchOff[]{
 if((data as Row|null)?.canPropose!==true)return [];
 return list(data,"settings").flatMap(r=>{
  const q=r.proposal as Row|null|undefined,key=word(r.key),version=Number(q?.version);
  if(!q||!["issuers","max_validity_days"].includes(key)||!Number.isInteger(version)||version<1)return [];
  const path=base+"/"+key+"/"+version+"/decision";
  return [{id:module+"."+key+":"+version,name:names(module+(key==="issuers"?".evidence.issuers":".evidence.maxValidityDays")),reason:word(q.reason),by:word(q.proposed_by),at:word(q.proposed_at),
   now:(r.approved as Row|null)?.value,asked:q.value,mine:null,approve:{path,body:{decision:"APPROVE"}},refuse:{path,body:{decision:"REJECT"}}}];
 });
}
/** GET /api/v1/operations/M21/procurement/policy: the newest version, while nobody has put it in force. The service knows no refusal: the policy in force simply stays. */
export function buyingWaiting(data:unknown,names:Names):SwitchOff[]{
 const view=data&&typeof data==="object"?data as Row:{},q=list(view,"versions")[0],version=Number(q?.version);
 if(!q||q.activated===true||!Number.isInteger(version)||version<1)return [];
 return [{id:"m21.procurementPolicy:"+version,name:names("m21.procurementPolicy"),reason:word(q.reason),by:word(q.proposed_by),at:word(q.proposed_at),now:view.minQuotes,asked:q.min_quotes,mine:view.ownDecisionAllowed===true?false:null,
  approve:{path:"/api/operations/proxy/M21/procurement/policy/"+version+"/activate",body:{reason:"Agreed in the list of changes waiting for approval"}}}];
}
/** GET /api/v1/operations/M31/signing-settings: one open proposal of the whole form; only the values that would change are shown. A change of who signs what, or of the reasons, is
 * longer than one line here: it is never approved unseen, but on the page that shows it whole. */
export function signingWaiting(data:unknown,names:Names):SwitchOff[]{
 const view=data&&typeof data==="object"?data as Row:{},q=view.pending as Row|null|undefined,version=Number(q?.version);
 if(view.canEdit!==true||!q||!Number.isInteger(version)||version<1)return [];
 const now=(view.settings??{}) as Row,asked=(q.settings??{}) as Row,path="/api/operations/proxy/M31/signing-settings/"+version+"/decision",shown=["nativeProvider","externalProvider","keyDaysMax"];
 // Compared as text: the service writes both from the same record, so the order of the fields is the same; a doubt only sends the person to the page.
 const hidden=[...new Set([...Object.keys(now),...Object.keys(asked)])].some(k=>!shown.includes(k)&&JSON.stringify(now[k]??null)!==JSON.stringify(asked[k]??null));
 return [{id:"m31.signing:"+version,name:["Settings of electronic signatures","Paramètres des signatures électroniques"],reason:"",by:word(q.proposedBy),at:word(q.proposedAt),now:null,asked:null,mine:q.mine===true,
  changes:shown.filter(k=>asked[k]!==now[k]).map(k=>({name:names("m31."+k),now:now[k],asked:asked[k]})),
  elsewhere:hidden?["Who signs which document, or the reasons, also change: read and approve it under “Who signs and countersigns which document”.","Les signataires des documents ou les motifs changent aussi : à lire et à approuver sous « Qui signe et contresigne quel document »."]:undefined,
  approve:hidden?undefined:{path,body:{approve:true}},refuse:{path,body:{approve:false}}}];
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
