/**
 * Registers of the reliability service: health (Service health), incidents (IT incidents), backups (Backups), recovery (Recovery) and interruptions
 * (Service interruptions).
 */
import {call as reliability} from "../../../reliability/client";
import type {Bi} from "../spec-types.ts";
import {SPEC} from "../spec.ts";
import {partWord,stateWord as word} from "../../../../components/reliability/state-words";
import {s,pageList,versions,row,stateOf,when,fromKind,pick,type Binding,type ActResult,type Wire} from "./shared";

const todayAt=(hhmm:unknown)=>{const m=/^(\d{2}):(\d{2})$/.exec(s(hhmm));if(!m)return null;const d=new Date();d.setHours(Number(m[1]),Number(m[2]),0,0);
 return d.toISOString();};
const INTERRUPTION_STATE:Record<string,string>={OPEN:"OPEN",RESTORED:"CHECKED",CLOSED:"CLOSED"};

export const INTERRUPTIONS:Binding={
 read:()=>pageList(reliability("GET","interruptions",{query:{page:0,size:100}})),
 map:(r,ctx)=>{versions.set("i:"+s(r.id),Number(r.version));
  return row(s(r.id),INTERRUPTION_STATE[s(r.status)]??stateOf(r.status),
   {what:s(r.affected),local:s(r.stillWorks),paper:s(r.downtimeProcedure),since:when(r.startedAt,ctx.lang)},
   {title:s(r.affected),at:s(r.startedAt),by:ctx.who(r.declaredBy),urgent:s(r.status)==="OPEN",
    log:[...(r.restoredAt?[{at:when(r.restoredAt,ctx.lang),by:ctx.who(r.restoredBy),what:ctx.lang==="fr"?"Service rétabli":"Service restored"}]:[]),
     ...(r.closedAt?[{at:when(r.closedAt,ctx.lang),by:ctx.who(r.closedBy),what:ctx.lang==="fr"?"Saisies papier reprises":"Paper entries caught up"}]:[])]});},
 why:["Declaring, restoring and closing an interruption are recorded by the reliability service; each step is audited.",
  "Déclarer, rétablir et clore une interruption sont enregistrés par le service de fiabilité ; chaque étape est auditée."],
 create:{check:v=>todayAt(v.since)?null:"since",
  run:async v=>{const r=await reliability<unknown>("POST","interruptions",
    {body:{affected:s(v.what).trim(),stillWorks:s(v.local).trim(),downtimeProcedure:s(v.paper).trim(),startedAt:todayAt(v.since)}});
   return r.ok?{ok:true}:{ok:false,code:r.code};}},
 acts:{
  back:{noReason:true,check:v=>todayAt(v.at)?null:"at",
   run:async (row,v)=>{const r=await reliability<unknown>("POST","interruptions/"+row.key+"/restoration",
     {body:{expectedVersion:versions.get("i:"+row.key)??0,restoredAt:todayAt(v.at)}});return r.ok?{ok:true}:{ok:false,code:r.code};}},
  close:{noReason:true,run:async row=>{const r=await reliability<unknown>("POST","interruptions/"+row.key+"/closure",
     {body:{expectedVersion:versions.get("i:"+row.key)??0}});return r.ok?{ok:true}:{ok:false,code:r.code};}}
 }
};
const REL_WHY:Bi=["Reliability steps are made on the reliability screens with the service's own versions and checks; the drawn forms are not sent from here yet.",
 "Les étapes de fiabilité se font sur les écrans de fiabilité avec les versions et contrôles du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];

/** The key the service knows a service by, per row of the list. */
const serviceKeys=new Map<string,string>();

export const HEALTH:Binding={
 /* Open an incident: declared in the incident register for this service, with the reason as its impact. */
 acts:{inc:{add:SPEC.screens.incidents.f.filter(f=>f.k==="sev"),check:v=>SEV[s(v.sev)]?s(v.why).trim()?null:"reason":"sev",
  run:async (row,v)=>relPost("incidents",{title:s(row.title).slice(0,200),severity:SEV[s(v.sev)],serviceKey:serviceKeys.get(row.key)||null,impact:s(v.why).trim().slice(0,500)})}},
 read:async()=>{const r=await reliability<{services:unknown[]}>("GET","health-board");return r.ok?{ok:true,items:r.data.services}:fromKind(r);},
 map:r=>{const sig=(r.signals as Record<string,unknown>)||{};
  serviceKeys.set(s(r.id??r.serviceKey),s(r.serviceKey));
  return row(s(r.id??r.serviceKey),r.health==="UNHEALTHY"?"FAILED":stateOf(r.health),
   {svc:s(r.name),resp:s(sig.responseMs??sig.response_ms??""),back:s(sig.backlog??""),cap:s(sig.capacityPct??sig.capacity_pct??"")},{title:s(r.name)});},
 /* An empty list would read as "all is well". */
 none:["No service reports its health to this list yet, so an empty list does not mean that everything works. The state of the server and of the links between services is under Other forms.",
  "Aucun service n’envoie encore son état à cette liste : une liste vide ne veut pas dire que tout fonctionne. L’état du serveur et des liens entre les services est sous Autres formulaires."],
 why:REL_WHY
};
const incStatus=new Map<string,string>();
const relPost=async(path:string,body:unknown):Promise<ActResult>=>{
 const r=await reliability<unknown>("POST",path,{body});return r.ok?{ok:true}:{ok:false,code:r.code};};
const SEV:Record<string,string>={Low:"SEV3",High:"SEV2",Critical:"SEV1"};

export const INCIDENTS:Binding={
 read:async()=>pageList(reliability("GET","incidents",{query:{page:0,size:100}})),
 /* The list has no timeline: the incident itself gives it, oldest first. */
 history:async(key,ctx)=>{const r=await reliability<{timeline?:Record<string,unknown>[]}>("GET","incidents/"+key);if(!r.ok)return [];
  return (r.data.timeline??[]).map(l=>({at:when(l.at,ctx.lang),by:ctx.who(l.actorId),
   what:s(l.kind)==="NOTE"?(ctx.lang==="fr"?"Ajout à la chronologie":"Added to the timeline"):word(ctx.lang,l.kind),note:s(l.text)||undefined})).reverse();},
 create:{check:v=>SEV[s(v.sev)]&&s(v.title).trim()&&s(v.impact).trim()?null:"sev",
  run:async v=>relPost("incidents",{title:s(v.title).trim().slice(0,200),severity:SEV[s(v.sev)],serviceKey:null,impact:s(v.impact).trim().slice(0,500)})},
 acts:{
  /* Add to the timeline: a note kept in the incident timeline (added to, never edited). */
  log:{noReason:true,check:v=>{const x=s(v.note).trim();return x&&x.length<=500?null:"note";},
   run:async (row,v)=>relPost("incidents/"+row.key+"/notes",{kind:"NOTE",text:s(v.note).trim()})},
  /* Service recovered: acknowledged first when still open, then marked mitigated with the reason as the status text. */
  rec:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{
   if(incStatus.get(row.key)==="OPEN"){const a=await relPost("incidents/"+row.key+"/acknowledgement",{expectedVersion:versions.get("inc:"+row.key)??0});
    if(!a.ok)return a;versions.set("inc:"+row.key,(versions.get("inc:"+row.key)??0)+1);}
   return relPost("incidents/"+row.key+"/status",{expectedVersion:versions.get("inc:"+row.key)??0,to:"MITIGATED",text:s(v.why).trim().slice(0,500)});}},
  /* Close with lessons: resolved by someone other than the owner or declarer (the service checks), with the lesson as verification evidence. */
  close:{noReason:true,check:v=>{const x=s(v.lesson).trim();return x.length>=5&&x.length<=300?null:"lesson";},
   run:async (row,v)=>relPost("incidents/"+row.key+"/resolution",{expectedVersion:versions.get("inc:"+row.key)??0,verificationEvidence:s(v.lesson).trim()})}},
 map:(r,ctx)=>{versions.set("inc:"+s(r.id),Number(r.version));incStatus.set(s(r.id),s(r.status));
  return row(s(r.id),stateOf(r.status),{title:s(r.title),impact:s(r.impact),owner:ctx.who(r.ownerId),sev:word(ctx.lang,r.severity)},
   {title:s(r.title),at:s(r.declaredAt),urgent:Boolean(r.ackOverdue)});},
 why:REL_WHY
};

/** A small backup is told in kB: "0 MB" would look like an empty one. */
const sizeWord=(n:number)=>n<1048576?Math.ceil(n/1024)+" kB":Math.round(n/1048576)+" MB";

/** A backup is tested once: the service refuses a second test, so a tested one reads Checked. */
const BACKUP_STATE:Record<string,string>={RECORDED:"DONE",SUCCEEDED:"DONE",COMPLETED:"DONE",VERIFIED:"CHECKED",VERIFICATION_FAILED:"FAILED"};

export const BACKUPS:Binding={
 /* Record a restore test: the service's artifact verification, with the drawn result as the restore-readiness evidence. */
 acts:{verify:{noReason:true,check:v=>{const x=s(v.res).trim();return x&&x.length<=500?null:"res";},
  run:async (row,v)=>relPost("backups/"+row.key+"/artifact-verification",{restoreReadinessEvidence:s(v.res).trim()})}},
 read:()=>pageList(reliability("GET","backups",{query:{page:0,size:50}})),
 /* Back up now: one encrypted full backup of every configured database (the service's own targets), with the key the automatic backups use.
    The server takes them in the background; one that is already running is no refusal. */
 tools:{now:async()=>{
  const sc=await reliability<{targets?:string[];keyRef?:string|null}>("GET","backup-schedule");if(!sc.ok)return {ok:false,code:sc.code};
  const keyRef=s(sc.data.keyRef);if(!keyRef)return {ok:false,code:"backup_key_unavailable"};
  const targets=sc.data.targets??[];if(!targets.length)return {ok:false,code:"backup_target_unknown"};
  for(const target of targets){const r=await reliability<unknown>("POST","backup-runs",{body:{target,keyRef,background:true}});if(!r.ok&&r.code!=="backup_already_running")return {ok:false,code:r.code};}
  return {ok:true,text:"started"};}},
 map:(r,ctx)=>row(s(r.id),BACKUP_STATE[s(r.status)]??stateOf(r.status),
  {at:when(r.finishedAt,ctx.lang),what:[r.snapshotId?partWord(ctx.lang,r.snapshotId):"",word(ctx.lang,r.kind)].filter(Boolean).join(" · "),size:r.sizeBytes!=null?sizeWord(Number(r.sizeBytes)):"",
   keys:r.keyRef?(ctx.lang==="fr"?"Oui":"Yes"):"",restore:""},{title:when(r.finishedAt,ctx.lang),at:s(r.finishedAt)}),
 why:REL_WHY
};
const recVer=new Map<string,number>();
const STEP_OPTS="Fence|Isolement;Restore db|Restaurer la base;Reconcile objects|Rapprocher les objets;Recover audit|Récupérer l’audit;Reconcile effects|Rapprocher les effets;Begin validation|Commencer la validation";
const ITEM_OPTS="Smoke tests|Tests de base;Identity continuity|Continuité des identités;Clinical reconciliation|Rapprochement clinique;Financial reconciliation|Rapprochement financier;Audit continuity|Continuité de l’audit;Egress state|État des sorties";
const RECOVERY_ACTS:Record<string,Wire>={
 /* Approve: the service's authorization of the recovery plan (a second person, checked by the service). */
 ok:{noReason:true,run:async row=>relPost("recoveries/"+row.key+"/authorization",{expectedVersion:recVer.get(row.key)??0})},
 /* Refuse: the plan is aborted with the reason. */
 no:{check:v=>s(v.why).trim().length>=5?null:"reason",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/abort",{expectedVersion:recVer.get(row.key)??0,reason:s(v.why).trim().slice(0,300)})},
 /* Run the recovery: one recorded step of the service's runbook, with its evidence reference. */
 run:{noReason:true,add:[{k:"step",en:"Runbook step",fr:"Étape du protocole",type:"select",opts:STEP_OPTS,req:true},
   {k:"evidence",en:"Evidence reference",fr:"Référence de la preuve",type:"text",opts:"",req:true},
   {k:"fenced",en:"Outside sending and writers are stopped (fence step)",fr:"Envois sortants et écritures arrêtés (étape d’isolement)",type:"check",opts:"",
    req:false}],
  check:v=>pick(v.step,STEP_OPTS)&&s(v.evidence).trim()?null:"step",
  run:async (row,v)=>{const step=pick(v.step,STEP_OPTS);const f=step==="FENCE"&&v.fenced===true;
   return relPost("recoveries/"+row.key+"/steps",{expectedVersion:recVer.get(row.key)??0,step,evidenceRef:s(v.evidence).trim().slice(0,160),
     egressDisabled:f?true:null,writersStopped:f?true:null,
    restoredLsn:null,objectsMissing:null,auditChainDigest:null,effectsPending:null,lastRecoveredTransactionAt:null});}},
 /* Validate: one validation item with its result; the drawn record and residual risk are the evidence and risk. */
 valid:{noReason:true,add:[{k:"item",en:"Validation item",fr:"Point de validation",type:"select",opts:ITEM_OPTS,req:true},
   {k:"result",en:"Result",fr:"Résultat",type:"select",opts:"Pass|Réussi;Fail|Échec",req:true}],
  check:v=>pick(v.item,ITEM_OPTS)&&pick(v.result,"Pass|Réussi;Fail|Échec")&&s(v.rec).trim()?null:"item",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/validation",
   {itemKey:pick(v.item,ITEM_OPTS),result:pick(v.result,"Pass|Réussi;Fail|Échec"),evidenceRef:s(v.rec).trim().slice(0,160),
    residualRisk:s(v.risk).trim().slice(0,300)||null})},
 /* Reopen: the services named go back into use, approved independently by the service. */
 open:{noReason:true,add:[{k:"scope",en:"Services reopened (keys, comma separated)",fr:"Services rouverts (clés, séparées par des virgules)",type:"text",
    opts:"",req:true}],
  check:v=>s(v.scope).split(",").map(x=>x.trim()).filter(Boolean).length?null:"scope",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/reopening",
   {expectedVersion:recVer.get(row.key)??0,scope:s(v.scope).split(",").map(x=>x.trim()).filter(Boolean).slice(0,50)})}
};

/** The steps of a recovery in the service, in the drawing's states. While it is being checked, the checks are recorded and it may then be reopened. */
const RECOVERY_STATE:Record<string,string>={PLANNED:"SUBMITTED",AUTHORIZED:"CHECKED",FENCED:"CHECKED",DB_RESTORED:"CHECKED",OBJECTS_RECONCILED:"CHECKED",AUDIT_RECOVERED:"CHECKED",
 EFFECTS_RECONCILED:"CHECKED",VALIDATING:"OPEN",REOPENED:"CLOSED",ABORTED:"REJECTED"};

export const RECOVERY:Binding={working:["create"],
 acts:RECOVERY_ACTS,
 read:()=>pageList(reliability("GET","recoveries",{query:{page:0,size:50}})),
 map:(r,ctx)=>(recVer.set(s(r.id),Number(r.version??0)),
  row(s(r.id),RECOVERY_STATE[s(r.state)]??stateOf(r.state),{point:s(r.targetTime)?when(r.targetTime,ctx.lang):r.baseSnapshot?partWord(ctx.lang,r.baseSnapshot):"",
    why:r.exercise?(ctx.lang==="fr"?"Exercice":"Exercise"):word(ctx.lang,r.scenario),scope:word(ctx.lang,r.scenario)},
   {title:when(r.outageStartedAt,ctx.lang),at:s(r.outageStartedAt),...(r.state==="VALIDATING"?{also:["valid"]}:{})})),
 why:REL_WHY
};
